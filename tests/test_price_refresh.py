import json
from decimal import Decimal
from pathlib import Path

import httpx
import pytest

from pipeline.aihubmix_prices import CATALOG
from pipeline.catalog_prices import MAPPINGS, URL, listing
from pipeline.collectors import REVIEWED_CHANGES, validate_payload, FeedCollapse
from pipeline.price_refresh import confirm_unlisted, ALIBABA_URL, alibaba_prices, refresh, retain_published_quotes, reviewed_ids
from pipeline.reconcile import candidate_openrouter_ids
from pipeline.feed_health import feed_health

ROOT = Path(__file__).parents[1]
HTML = (ROOT / 'tests/fixtures/alibaba-qwen38-pricing.html').read_text()


REVIEW = ROOT / 'data/expansion/source-snapshots/2026-12-26-review'


def test_every_reviewed_id_is_collected_without_discovery_catalogs(tmp_path):
    path = ROOT / 'data/curated/dataset.json'
    dataset = json.loads(path.read_text())
    ids = reviewed_ids(dataset)
    decisions = json.loads((ROOT / 'data/expansion/price-coverage-reviewed-mappings-2026-10-24.json').read_text())
    december = json.loads((ROOT / 'data/expansion/source-snapshots/2026-12-26/route-mappings.json').read_text())
    assert len(december) == 16 and set(december.values()) <= set(ids)
    followup = json.loads((ROOT / 'data/expansion/source-snapshots/2026-12-26-followup/routes.json').read_text())
    new_ids = {route['id'] for route in followup.values()}
    assert len(new_ids) == 23 and new_ids <= set(ids)
    active = json.loads((REVIEW.parent / '2026-12-26-discovery/route-decisions.json').read_text())['active']
    assert set(active.values()) <= set(ids)
    usage = json.loads((REVIEW.parent / '2026-12-26-usage/routes.json').read_text())
    assert len(usage) == 23 and set(usage) <= set(ids)
    expansion = json.loads((REVIEW.parent / '2026-12-26-decisions/routes.json').read_text())
    assert len(expansion) == 35 and set(expansion) <= set(ids)
    assert len(ids) == 25 + len(december) + len(new_ids) + 4 + len(usage) + len(expansion)
    for mid, record in followup.items():
        assert {r['model_id'] for r in dataset['routes'] if r.get('upstream_model_id') == record['id']} == {mid}
    assert set(ids) <= set(candidate_openrouter_ids(path, tmp_path))
    # Specifically cover dated GPT-4o and all newly reviewed model identities.
    assert 'openai/gpt-4o-2024-05-13' in ids
    assert 'deepseek/deepseek-v4.1-flash' in ids
    assert {d['external_id'] for d in decisions} <= set(ids)


def test_alibaba_exact_region_and_units():
    assert alibaba_prices(HTML) == {'input_price': '2', 'output_price': '6', 'cache_read_price': '0.25'}
    assert alibaba_prices(HTML.replace('<p>2</p>', '<p>3</p>'))['input_price'] == '3'


@pytest.mark.parametrize('old,new', [
    ('<p>qwen3.8-max</p>', '<p>qwen3.8-max-0902</p>'),
    ('Scope: International', 'Scope: Global'),
    ('Price (USD)', 'Price (CNY)'),
    ('Per 1M tokens', 'Per 1K tokens'),
    ('<p>2</p>', '<p>NaN</p>'),
    ('Input(Implicit Cache)', 'Input(Explicit Cache)'),
])
def test_changed_alibaba_identity_or_schema_is_rejected(old, new):
    with pytest.raises((ValueError, ArithmeticError)):
        alibaba_prices(HTML.replace(old, new))


def test_refresh_replays_last_good_without_redating_or_discovering_routes(tmp_path):
    original = json.loads((ROOT / 'data/curated/dataset.json').read_text())
    path = tmp_path / 'dataset.json'
    path.write_text(json.dumps(original))
    seen = []
    def handler(request):
        seen.append(str(request.url))
        if str(request.url) == CATALOG:
            return httpx.Response(503)
        if str(request.url) == URL:
            return httpx.Response(200, json=json.loads((REVIEW / 'models-dev-prices.json').read_text())['data'])
        if str(request.url) == ALIBABA_URL:
            return httpx.Response(200, text=HTML)
        model = str(request.url).split('/models/')[1].removesuffix('/endpoints')
        endpoints = []
        for route in original['routes']:
            if route['id'].startswith('openrouter:') and route.get('upstream_model_id') == model:
                endpoints.append({'model_id': model, 'provider_name': route['provider'],
                                  'tag': route['id'].split(':')[-2], 'status': 0,
                                  'pricing': {'prompt': '0.000003', 'completion': '0.000004'}})
        return httpx.Response(200, json={'data': {'id': model, 'endpoints': endpoints}})
    staging = tmp_path / 'cache'
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        report = refresh(path, staging, client)
    assert report['alibaba'] == 'ok'
    assert report['models_dev']['status'] == 'ok'
    assert len(seen) == len(reviewed_ids(original)) + 3
    assert set(seen) == {ALIBABA_URL, URL, CATALOG} | {
        f'https://openrouter.ai/api/v1/models/{mid}/endpoints' for mid in reviewed_ids(original)
    }
    fresh = json.loads(path.read_text())
    assert fresh['routes'] == original['routes']
    assert fresh['observations'] == original['observations']
    assert any(p['observed_at'] > '2026-10-24T17:35:16' for p in fresh['prices'])
    # New runner starts from committed data; replay cached evidence then fail all requests.
    path.write_text(json.dumps(original))
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503))) as client:
        report = refresh(path, staging, client)
    retained = json.loads(path.read_text())
    assert retained['prices'] == fresh['prices']
    assert report['models_dev']['status'] == 'stale'
    assert report['alibaba'] == 'stale'
    assert all(row['status'] == 'stale' for row in report['attempts'])
    assert all(f['status'] == 'stale' for f in feed_health(staging) if f['source_id'] in ('alibaba', 'openrouter-endpoints'))
    # Changed table or empty endpoints also cannot advance observation dates.
    def rejected(request):
        if str(request.url) == CATALOG:
            return httpx.Response(503)
        if str(request.url) == URL:
            return httpx.Response(200, json={'error': 'unavailable'})
        if str(request.url) == ALIBABA_URL:
            return httpx.Response(200, text=HTML.replace('Price (USD)', 'Price (CNY)'))
        model = str(request.url).split('/models/')[1].removesuffix('/endpoints')
        return httpx.Response(200, json={'data': {'id': model, 'endpoints': []}})
    with httpx.Client(transport=httpx.MockTransport(rejected)) as client:
        refresh(path, staging, client)
    assert json.loads(path.read_text())['prices'] == fresh['prices']


def test_daily_publication_is_wired_after_deterministic_checks():
    workflow = (ROOT / '.github/workflows/pages.yml').read_text()
    assert "cron: '47 6 * * *'" in workflow
    assert 'python -m pipeline.price_refresh --output web/public/data' in workflow
    assert workflow.index('pnpm test:layout') < workflow.index('python -m pipeline.price_refresh')
    assert workflow.index('python -m pipeline.price_refresh') < workflow.index('name: Build refreshed application')
    assert workflow.index('name: Smoke test refreshed publication') < workflow.index('uses: actions/upload-pages-artifact')


def test_cold_cache_failures_preserve_curated_prices_and_observation_dates(tmp_path):
    original = json.loads((ROOT / 'data/curated/dataset.json').read_text())
    path = tmp_path / 'dataset.json'
    path.write_text(json.dumps(original))
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503))) as client:
        report = refresh(path, tmp_path / 'cache', client)
    result = json.loads(path.read_text())
    assert {p['id']: p for p in result['prices']} == {p['id']: p for p in original['prices']}
    assert report['alibaba'] == 'stale'


def test_partial_feed_refreshes_only_positive_route_evidence_and_preserves_its_original_capture(tmp_path):
    original = json.loads((ROOT / 'data/curated/dataset.json').read_text())
    path = tmp_path / 'dataset.json'
    path.write_text(json.dumps(original))
    model = 'google/gemini-4-argon'
    route_id = f'openrouter:{model}:Google:google-vertex/global:default'

    def collapsed(request):
        if request.url.path.endswith(f'/models/{model}/endpoints'):
            return httpx.Response(200, json={'data': {'id': model, 'endpoints': [{
                'model_id': model, 'provider_name': 'Google', 'tag': 'google-vertex/global', 'status': 0,
                'pricing': {'prompt': '0.0000007', 'completion': '0.0000021'},
            }]}})
        return httpx.Response(503)

    staging = tmp_path / 'cache'
    with httpx.Client(transport=httpx.MockTransport(collapsed)) as client:
        report = refresh(path, staging, client)
    assert {'model_id': model, 'status': 'partial'} in report['attempts']
    captured = json.loads((staging / 'openrouter-endpoints.json').read_text())
    old_baseline = captured['endpoints'][model]
    partial = captured['partial_endpoints'][model]
    assert len(old_baseline['data']['data']['endpoints']) == 6
    assert partial['record_count'] == 1
    published = json.loads(path.read_text())
    before = {p['route_id']: p for p in original['prices']}
    after = {p['route_id']: p for p in published['prices']}
    assert after.keys() == before.keys()
    assert {k: v for k, v in after.items() if k != route_id} == {
        k: v for k, v in before.items() if k != route_id
    }
    quote = after[route_id]
    assert Decimal(quote['input_price']) == Decimal('0.7')
    assert Decimal(quote['output_price']) == Decimal('2.1')
    assert quote['observed_at'] == partial['retrieved_at']
    sources = {s['id']: s for s in published['sources']}
    historical_source = next(s for s in original['sources'] if s['id'] == before[route_id]['source_id'])
    assert sources[historical_source['id']] == historical_source
    assert quote['source_id'] != historical_source['id']
    assert sources[quote['source_id']]['content_sha256'] == partial['sha256']
    feed = next(f for f in feed_health(staging) if f.get('url') == partial['url'])
    assert feed['status'] == 'partial' and feed['as_of'] == quote['observed_at']

    # A later outage starts from the committed catalog and reuses the captured date.
    path.write_text(json.dumps(original))
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        report = refresh(path, staging, client)
    replay = json.loads(path.read_text())
    assert replay['prices'] == published['prices']
    assert {'model_id': model, 'status': 'stale'} in report['attempts']


def test_recover_previous_published_quotes_only_for_exact_identity_without_false_capture_hash():

    base_source = {'id': 'original', 'url': 'https://example.test/prices', 'retrieved_at': '2026-10-01T00:00:00Z'}
    feed = base_source | {'retrieved_at': '2026-12-04T12:00:00Z', 'content_sha256': 'unrelated-newer-capture'}
    price = {'id': 'quote', 'route_id': 'old-route', 'source_id': base_source['id'],
             'observed_at': '2026-10-01T00:00:00Z', 'currency': 'USD', 'price_unit': 'USD per 1M tokens',
             'quote_scope': 'provider quote', 'input_price': '1'}
    newer = price | {'observed_at': '2026-12-03T12:00:00Z', 'input_price': '2'}
    stale = price | {'observed_at': '2026-09-01T00:00:00Z'}
    separate_route = price | {'id': 'other', 'route_id': 'different'}
    current = {'prices': [price, separate_route], 'sources': [base_source]}
    restored = {'prices': [stale], 'last_known_prices': [newer, newer | {'id': 'other', 'route_id': 'unreviewed'}],
                'sources': [feed]}
    legacy = newer | {'discount_fraction': '0.7',
                      'restrictions': ['Displayed prices include the endpoint discount applied to listed charges.']}
    assert retain_published_quotes(current, {'prices': [legacy], 'last_known_prices': [], 'sources': [feed]}) == 0
    assert retain_published_quotes(current, restored) == 1
    kept, untouched = current['prices']
    assert untouched == separate_route
    assert kept['observed_at'] == newer['observed_at'] and kept['input_price'] == '2'
    sources = {source['id']: source for source in current['sources']}
    assert sources['original'] == base_source
    assert sources[kept['source_id']]['url'] == base_source['url']
    assert sources[kept['source_id']]['content_sha256'] is None


def test_december_alibaba_scope_and_snapshot_boundary():
    rows = ['parameter value):', 'qwen3.8-max', 'Model Capabilities', 'Model Price',
            'China (Beijing)', 'Singapore', 'Deployment scope: International',
            'Billing item', 'Price (USD)', 'Unit']
    for label, value in [('Input', '2'), ('Output', '6'), ('Input (cache hit)', '0.25'),
                         ('Explicit cache creation', '2.5'), ('Explicit cache hit', '0.17')]:
        rows.extend([label, value, 'Per million tokens'])
    rows.extend(['Germany (Frankfurt)', 'Deployment scope: Global', 'Rate limiting', 'RPM', 'Snapshot', 'qwen3.8-max-0902', 'Model Price'])
    html = ''.join(f'<p>{row}</p>' for row in rows)
    assert alibaba_prices(html) == alibaba_prices(HTML)
    for old, new in [('International', 'Global'), ('USD', 'CNY'), ('million', 'thousand'),
                     ('qwen3.8-max', 'qwen3.8-max-0902'), ('Input (cache hit)', 'Batch')]:
        with pytest.raises(ValueError):
            alibaba_prices(html.replace(old, new))


@pytest.mark.parametrize('mid,baseline', [
    (mid, baseline) for mid, change in REVIEWED_CHANGES.items() for baseline in change['before']
])
def test_reduction_requires_exact_reviewed_provider_sets(mid, baseline):
    new = json.loads((REVIEW / 'openrouter-endpoints.json').read_text())['endpoints'][mid]
    before = [{'model_id': mid, 'provider_name': name, 'tag': tag, 'service_tier': tier}
              for name, tag, tier in reversed(baseline)]
    previous = {'data': {'id': mid, 'endpoints': before}}
    assert validate_payload(new['url'], new['data'], previous) == len(REVIEWED_CHANGES[mid]['after'])
    old_tag = before[0]['tag']
    before[0]['tag'] = 'different'
    with pytest.raises(FeedCollapse):
        validate_payload(new['url'], new['data'], previous)
    before[0]['tag'] = old_tag
    new['data']['data']['endpoints'][0]['tag'] = 'different'
    with pytest.raises(FeedCollapse):
        validate_payload(new['url'], new['data'], previous)


@pytest.mark.parametrize('status,listed,expected', [
    (404, ['active'], 'unlisted'), (404, ['other'], 'stale'),
    (404, ['active', 'openai/gpt-4'], 'stale'), (503, ['active'], 'stale'),
])
def test_missing_historical_listing_needs_catalog_confirmation(status, listed, expected):
    mid = 'openai/gpt-4'
    result = {'attempts': [{'model_id': mid, 'status': 'stale'}, {'model_id': 'active', 'status': 'ok'}],
              'endpoints': {mid: {'status': 'stale', 'http_status': status, 'retrieved_at': 'old'}}}
    with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(
            200, json={'data': [{'id': i} for i in listed]}))) as client:
        confirm_unlisted(result, client)
    assert result['endpoints'][mid]['status'] == result['attempts'][0]['status'] == expected
    assert result['endpoints'][mid]['retrieved_at'] == 'old'


@pytest.mark.parametrize('change', [
    {'canonical_model_id': 'different'}, {'id': 'other'}, {'status': 'deprecated'},
    {'cost': {'input': 2, 'output': -1}}, {'cost': {'input': 1, 'output': float('inf')}},
    {'cost': {'input': 2, 'output': 1, 'tiers': []}}, {'cost': {'input': False, 'output': 1}},
])
def test_changed_catalog_listing_rejected(change):
    data = json.loads((REVIEW / 'models-dev-prices.json').read_text())['data']
    mapping = MAPPINGS['nemotron35_super_vl_bf16']
    listing(data, mapping)
    data[mapping['provider']]['models'][mapping['upstream']].update(change)
    with pytest.raises(ValueError):
        listing(data, mapping)
