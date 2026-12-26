"""Refresh only reviewed price identities for deployment; never discover routes."""
from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
from decimal import Decimal
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import runpy
import tempfile

import httpx

from .aihubmix_prices import refresh_gateway
from .catalog_prices import refresh_listings
from .collectors import HISTORICAL_IDS, SOURCES, collect_openrouter_endpoints, response_payload
from .freshness import check_published_prices, load_deployed_prices
from .schema import Dataset
from .usage import refresh_usage

ROOT = Path(__file__).resolve().parents[1]
ALIBABA_ROUTE = 'alibaba:qwen3.8-max:singapore:international'
ALIBABA_URL = 'https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max'


def reviewed_ids(dataset: dict) -> list[str]:
    return sorted({r['upstream_model_id'] for r in dataset['routes']
                   if r['id'].startswith('openrouter:') and r.get('upstream_model_id')})


class TextParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data):
        if data.strip():
            self.parts.append(' '.join(data.split()))


def alibaba_prices(html: str) -> dict[str, str]:
    """Fail closed on changed model, section, currency, units or table shape."""
    parser = TextParser()
    parser.feed(html)
    text = '\n'.join(parser.parts).split('Snapshot Versions')[0].split('\nSnapshot\n')[0]
    # The Dec 9 publication changed the section, scope, and billing labels.
    # Normalize only that reviewed layout before applying the original checks.
    if '\nModel Price\n' in text:
        if 'parameter value):\nqwen3.8-max\nModel Capabilities' not in text or '\nPricing\n' in text:
            raise ValueError('Unexpected Alibaba model identity or price section')
        _, section = text.split('\nModel Price\n')
        section, _ = section.split('\nRate limiting\n')
        _, international = section.split('\nSingapore\nDeployment scope: International\n')
        table, _ = international.split('\nGermany (Frankfurt)\n')
        cells = table.splitlines()
        if (cells[:3] != ['Billing item', 'Price (USD)', 'Unit'] or len(cells) != 18 or
                cells[3::3] != ['Input', 'Output', 'Input (cache hit)', 'Explicit cache creation', 'Explicit cache hit']
                or cells[5::3] != ['Per million tokens'] * 5):
            raise ValueError('Unexpected Alibaba pricing table')
        return checked_prices(cells[4::3])

    if 'parameter):\nqwen3.8-max\nModel Capabilities' not in text:
        raise ValueError('Unexpected Alibaba model identity')
    sections = text.split('\nPricing\n')
    if len(sections) != 2:
        raise ValueError('Ambiguous Alibaba pricing section')
    section = sections[1].split('\nRate Limits\n')[0]
    tables = section.split('\nSingapore\nScope: International\n')
    if len(tables) != 2:
        raise ValueError('Missing Singapore International pricing')
    table = tables[1].split('\nGermany (Frankfurt)\n')[0].splitlines()
    expected = ['Input', 'Output', 'Input(Implicit Cache)', 'Explicit Cache Creation', 'Explicit Cache Read']
    if table[:3] != ['Billing Item', 'Price (USD)', 'Unit'] or len(table) != 18:
        raise ValueError('Unexpected Alibaba pricing table')
    for index, label in enumerate(expected):
        name, value, unit = table[3 + index * 3:6 + index * 3]
        if name != label or unit != 'Per 1M tokens':
            raise ValueError('Unexpected Alibaba pricing unit or billing item')
    return checked_prices(table[4::3])


def checked_prices(raw: list[str]) -> dict[str, str]:
    values = []
    for value in raw:
        amount = Decimal(value)
        if not amount.is_finite() or amount < 0:
            raise ValueError('Invalid Alibaba price')
        values.append(str(amount))
    return dict(zip(('input_price', 'output_price', 'cache_read_price'), values[:3], strict=True))


def apply_alibaba(dataset: dict, evidence: dict) -> None:
    route = next((r for r in dataset['routes'] if r['id'] == ALIBABA_ROUTE), None)
    if not route or route['upstream_model_id'] != 'qwen3.8-max' or route['model_id'] != 'qwen38_max':
        raise ValueError('Alibaba route is not reviewed')
    quote = next(p for p in dataset['prices'] if p.get('route_id') == ALIBABA_ROUTE)
    source = next(s for s in dataset['sources'] if s['id'] == quote['source_id'])
    if source['url'] != ALIBABA_URL or evidence['url'] != ALIBABA_URL:
        raise ValueError('Unexpected Alibaba source')
    values = alibaba_prices(evidence['html'])
    observed = evidence['retrieved_at']
    if datetime.fromisoformat(observed) < datetime.fromisoformat(quote['observed_at']):
        return
    quote.update(values, observed_at=observed)
    source.update(retrieved_at=observed, content_sha256=hashlib.sha256(evidence['html'].encode()).hexdigest())


def retain_published_quotes(dataset: dict, previous: dict) -> int:
    """Recover newer last-known evidence by exact existing quote and source identity."""
    published = {row['id']: row for row in previous['prices'] + previous['last_known_prices']}
    published_sources = {row['id']: row for row in previous['sources']}
    sources = {row['id']: row for row in dataset['sources']}
    retained = 0
    for i, current in enumerate(dataset['prices']):
        old = published.get(current['id'])
        if old is None or any(old[key] != current[key] for key in ('route_id', 'quote_scope', 'currency', 'price_unit')):
            continue
        # Earlier builds applied promotions a second time. Only raw captures
        # can recover those rates, so never restore a legacy discounted quote.
        if (Decimal(str(old.get('discount_fraction') or 0)) > 0
                and 'Displayed prices include the endpoint discount applied to listed charges.' in old.get('restrictions', [])):
            continue
        observed = datetime.fromisoformat(old['observed_at'])
        if observed <= datetime.fromisoformat(current['observed_at']):
            continue
        source = published_sources.get(old['source_id'])
        if source is None or source['url'] != sources[current['source_id']]['url']:
            continue
        source = dict(source)
        if (captured_at := source.get('retrieved_at')) is None or datetime.fromisoformat(captured_at) != observed:
            # Older deployments shared a feed-wide source record across capture dates.
            # Its URL still identifies the listing, but its hash cannot authenticate this quote.
            source.update(retrieved_at=None, content_sha256=None)
        source_id = source['id']
        if source_id in sources and sources[source_id] != source:
            key = hashlib.sha256(json.dumps(source, sort_keys=True).encode()).hexdigest()[:16]
            source_id = f"{source_id}_retained_{key}"
        if source_id not in sources:
            sources[source_id] = {**source, 'id': source_id}
            dataset['sources'].append(sources[source_id])
        dataset['prices'][i] = {**old, 'source_id': source_id}
        retained += 1
    return retained


def confirm_unlisted(result: dict, client: httpx.Client | None) -> None:
    """Distinguish missing historical listings from request failures. Keep probing both."""
    missing = [a for a in result["attempts"] if a["model_id"] in HISTORICAL_IDS
               and result["endpoints"][a["model_id"]].get("http_status") in (404, 410)]
    if not missing:
        return
    url = SOURCES["openrouter"][0]
    try:
        response = client.get(url) if client else httpx.get(url, timeout=30, follow_redirects=True)
        body, _ = response_payload(response, url)
    except (httpx.HTTPError, ValueError):
        return
    listed = {row["id"] for row in body["data"]}
    active = {a["model_id"] for a in result["attempts"] if a["status"] == "ok"}
    if not active or not active <= listed:
        return
    for attempt in missing:
        mid = attempt["model_id"]
        if mid not in listed:
            result["endpoints"][mid]["status"] = attempt["status"] = "unlisted"
    if all(a["status"] in ("ok", "unlisted") for a in result["attempts"]):
        result["status"] = "ok"


def refresh(dataset_path: Path, staging: Path, client: httpx.Client | None = None,
            *, previous_publication: dict | None = None) -> dict:
    """Replay last accepted evidence, fetch again, and publish validated data."""
    original = json.loads(dataset_path.read_text())
    Dataset.model_validate(original)
    staging.mkdir(parents=True, exist_ok=True)
    importer = runpy.run_path(str(ROOT / 'scripts/import-route-metrics.py'))['import_route_metrics']
    endpoint_path = staging / 'openrouter-endpoints.json'
    alibaba_path = staging / 'alibaba-prices.json'
    if not endpoint_path.exists():
        # Cold runners still need the reviewed baseline for collapse protection.
        seeded = {}
        for name in ('openrouter-endpoints-current-2026-10-24.json',
                     'openrouter-price-coverage-endpoints-2026-10-24.json'):
            seeded.update(json.loads((ROOT / 'data/expansion' / name).read_text())['endpoints'])
        endpoint_path.write_text(json.dumps({'endpoints': seeded}))
    # Warm caches created before an expansion also need the new collapse baselines.
    cached = json.loads(endpoint_path.read_text())
    for review in ('2026-12-26', '2026-12-26-followup', '2026-12-26-discovery', '2026-12-26-usage', '2026-12-26-decisions'):
        path = ROOT / 'data/expansion/source-snapshots' / review / 'openrouter-endpoints.json'
        for model, record in json.loads(path.read_text())['endpoints'].items():
            cached['endpoints'].setdefault(model, record)
    endpoint_path.write_text(json.dumps(cached))
    with tempfile.TemporaryDirectory() as temporary:
        working = Path(temporary) / 'dataset.json'
        working.write_text(json.dumps(original))
        # Retained payloads retain their original observation dates. Cache cannot
        # add routes or override newer curated quotes.
        if endpoint_path.exists():
            old = json.loads(endpoint_path.read_text())
            replay = deepcopy(old)
            for envelope in replay.get('endpoints', {}).values():
                if envelope.get('data') and envelope.get('retrieved_at'):
                    envelope['status'] = 'ok'
            replay_path = Path(temporary) / 'replay.json'
            replay_path.write_text(json.dumps(replay))
            importer(working, replay_path, pin_sources=True)
            if old.get('partial_endpoints'):
                replay_path.write_text(json.dumps({'endpoints': old['partial_endpoints']}))
                importer(working, replay_path, pin_sources=True)
        result = collect_openrouter_endpoints(reviewed_ids(original), staging, client, retain_partial=True)
        confirm_unlisted(result, client)
        endpoint_path.write_text(json.dumps(result))
        importer(working, endpoint_path, pin_sources=True)
        if result.get('partial_endpoints'):
            partial_path = Path(temporary) / 'partial.json'
            partial_path.write_text(json.dumps({'endpoints': result['partial_endpoints']}))
            importer(working, partial_path, pin_sources=True)
        updated = json.loads(working.read_text())
        gateway = refresh_gateway(updated, staging, client)
        listings = refresh_listings(updated, staging, client)
        baseline_quote = next(p for p in original['prices'] if p.get('route_id') == ALIBABA_ROUTE)
        previous = json.loads(alibaba_path.read_text()) if alibaba_path.exists() else {
            'url': ALIBABA_URL, 'retrieved_at': baseline_quote['observed_at']}
        if previous.get('html'):
            apply_alibaba(updated, previous)
        attempted = datetime.now(timezone.utc).isoformat()
        try:
            if client is None:
                with httpx.Client(timeout=30, follow_redirects=True) as http:
                    response = http.get(ALIBABA_URL)
            else:
                response = client.get(ALIBABA_URL)
            response.raise_for_status()
            evidence = {'url': ALIBABA_URL, 'html': response.text, 'retrieved_at': attempted,
                        'attempted_at': attempted, 'status': 'ok', 'record_count': 1}
            apply_alibaba(updated, evidence)
        except (httpx.HTTPError, ValueError, ArithmeticError):
            evidence = {**previous, 'url': ALIBABA_URL, 'attempted_at': attempted,
                        'status': 'stale' if previous.get('retrieved_at') else 'error'}
        alibaba_path.write_text(json.dumps(evidence))
        (staging / 'alibaba.json').write_text(json.dumps({'feeds': [
            {k: v for k, v in evidence.items() if k != 'html'}]}))
        # Restore newer curated observations if a cache payload predates them.
        originals = {p['id']: p for p in original['prices']}
        for i, price in enumerate(updated['prices']):
            prior = originals.get(price['id'])
            if prior and datetime.fromisoformat(prior['observed_at']) > datetime.fromisoformat(price['observed_at']):
                updated['prices'][i] = prior
        retained = retain_published_quotes(updated, previous_publication) if previous_publication else 0
        Dataset.model_validate(updated)
        dataset_path.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + '\n')
    report = {'reviewed_openrouter_ids': reviewed_ids(original), 'attempts': result['attempts'],
              'aihubmix': gateway, 'models_dev': listings, 'alibaba': evidence['status'], 'recovered_published_quotes': retained}
    (staging / 'price-refresh-report.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dataset', type=Path, default=Path('data/curated/dataset.json'))
    parser.add_argument('--staging', type=Path, default=Path('data/cache/price-refresh'))
    parser.add_argument('--output', type=Path, help='Build deployment data with refreshed feed health')
    parser.add_argument('--previous-data-url', help='Recover last-known quotes from the previous deployed market snapshot')
    args = parser.parse_args()
    previous = None
    if args.previous_data_url:
        with httpx.Client(timeout=30, follow_redirects=True) as client:
            previous, _ = load_deployed_prices(client, args.previous_data_url)
    report = refresh(args.dataset, args.staging, previous_publication=previous)
    if args.output:
        from .build import build, load_dataset
        from .feed_health import feed_health
        manifest = json.loads((args.output / 'manifest.json').read_text())
        price_feeds = ('openrouter-endpoints', 'alibaba', 'models-dev-prices', 'aihubmix')
        updated = json.loads(args.dataset.read_text())
        usage = refresh_usage(updated, args.staging)
        report['usage'] = usage
        args.dataset.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + '\n')
        feeds = [f for f in manifest['feeds'] if f['source_id'] not in price_feeds and f.get('url') != usage['url']]
        feeds.append(usage)
        feeds += [f for f in feed_health(args.staging) if f['source_id'] in price_feeds]
        as_of = datetime.now(timezone.utc)
        build(load_dataset(args.dataset), args.output, feeds, price_as_of=as_of)
        current = json.loads((args.output / 'market.json').read_text())
        sources = json.loads((args.output / 'details.json').read_text())['sources']
        freshness = check_published_prices(current, sources, as_of)
        report['publication_prices'] = {
            'current': len(freshness['mutable_data']['prices']),
            'last_known': len(freshness['last_known_prices']),
        }
        (args.staging / 'price-refresh-report.json').write_text(json.dumps(report, indent=2) + '\n')
        if freshness['issues'] or freshness['missing_provenance_count']:
            raise ValueError(f"Invalid price publication: {freshness['issues']} {freshness['missing_provenance']}")
    print(json.dumps(report))


if __name__ == '__main__':
    main()
