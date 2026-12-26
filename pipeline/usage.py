"""Publish one complete OpenRouter UTC day, preserving censored and unmapped traffic."""
from __future__ import annotations

from datetime import date, datetime, timezone
import json
from pathlib import Path
import re

from .collectors import SOURCES, collect
from .freshness import FUTURE_TOLERANCE, USAGE_MAX_AGE

SOURCE = 'openrouter_rankings_daily'
VARIANTS = json.loads((Path(__file__).resolve().parents[1] / 'data/mappings/openrouter_usage.json').read_text())


def latest_day(body: dict, now: datetime) -> tuple[str, str, dict[str, int]]:
    meta = body['meta']
    as_of = datetime.fromisoformat(meta['as_of'])
    start, end = (date.fromisoformat(meta[k]) for k in ('start_date', 'end_date'))
    if (meta['version'] != 'v1' or as_of.tzinfo is None or not start <= end < as_of.astimezone(timezone.utc).date()
            or not -FUTURE_TOLERANCE <= now - as_of < USAGE_MAX_AGE
            or not 1 <= (now.astimezone(timezone.utc).date() - end).days <= 2):
        raise ValueError('Invalid or stale rankings window')
    days = {}
    for row in body['data']:
        day = date.fromisoformat(row['date'])
        variant, amount = row['model_permaslug'], row['total_tokens']
        values = days.setdefault(day, {})
        if (not start <= day <= end or not isinstance(variant, str) or not variant or variant in values
                or not re.fullmatch(r'[0-9]{1,16}', str(amount)) or int(amount) > 2**53 - 1):
            raise ValueError('Invalid rankings record')
        values[variant] = int(amount)
    if len(days) != (end - start).days + 1 or any(
            len(values) != 51 or 'other' not in values for values in days.values()):
        raise ValueError('Incomplete rankings window')
    return end.isoformat(), meta['as_of'], days[end]


def publish_usage(dataset: dict, feed: dict, now: datetime) -> int:
    if feed['url'] != SOURCES['openrouter'][1]:
        raise ValueError('Unexpected rankings source')
    day, as_of, totals = latest_day(feed['data'], now)
    reviewed = {route['upstream_model_id']: route['model_id'] for route in dataset['routes']
                if route['id'].startswith('openrouter:')}
    records = []
    for variant, total in totals.items():
        # A free, batch, or dated variant must never inherit the base slug's traffic.
        mapping = VARIANTS.get(variant) if variant != 'other' else None
        upstream = None
        if mapping and reviewed.get(mapping['upstream']) == mapping['model_id']:
            upstream = mapping['upstream']
        records.append(dict(id=f'or_{day}_{variant}', platform='OpenRouter', platform_variant_id=variant,
                            upstream_route_id=upstream, is_other_bucket=variant == 'other', period_start=day,
                            period_end=day, grain='daily', metric='Public prompt plus completion tokens',
                            total=total, coverage='complete', source_as_of=as_of, source_id=SOURCE))
    if not any(r['upstream_route_id'] for r in records):
        raise ValueError('No reviewed platform variants in rankings')
    source = next(s for s in dataset['sources'] if s['id'] == SOURCE)
    source.update(url=SOURCES['openrouter'][1], retrieved_at=feed['retrieved_at'], content_sha256=feed['sha256'],
                  attribution=f'Source: OpenRouter (openrouter.ai/rankings), as of {as_of}.',
                  license='CC BY 4.0', locator=f'{day} UTC, top 50 public variants and Other. All reasoning settings.')
    dataset['usage'] = [u for u in dataset['usage'] if u['source_id'] != SOURCE] + records
    return sum(bool(r['upstream_route_id']) for r in records)


def refresh_usage(dataset: dict, staging: Path) -> dict:
    # Store the last validated window separately. Reuse it only within its original expiry.
    cache = staging / 'accepted-usage.json'
    feed = collect('openrouter', staging)['feeds'][1]
    now = datetime.now(timezone.utc)
    candidates = [feed] if feed['status'] == 'ok' else []
    if cache.exists():
        candidates.append(json.loads(cache.read_text()))
    for candidate in candidates:
        try:
            count = publish_usage(dataset, candidate, now)
        except (KeyError, TypeError, ValueError):
            continue
        if candidate is feed:
            cache.write_text(json.dumps(feed))
        return dict(source_id='openrouter', url=feed['url'], status='ok' if candidate is feed else 'stale',
                    attempted_at=feed['attempted_at'], as_of=candidate['data']['meta']['as_of'],
                    record_count=51, mapped_variants=count)
    dataset['usage'] = [u for u in dataset['usage'] if u['source_id'] != SOURCE]
    return dict(source_id='openrouter', url=feed['url'], status='error', attempted_at=feed['attempted_at'],
                record_count=0, error='No complete, current OpenRouter usage window.')
