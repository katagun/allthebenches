"""Check exact release and unit boundaries against the December archives."""
import csv
from decimal import Decimal
import gzip
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import runpy

import pytest

from pipeline.aa_import import _load_models, load_payload
from pipeline.livebench_import import V1_FLASH_CAPTURE
from pipeline.usage import VARIANTS

ROOT = Path(__file__).parents[1]
BATCH = ROOT / 'data/expansion/source-snapshots/2026-12-26-usage'


@pytest.fixture(scope='module')
def data():
    return json.loads((ROOT / 'data/curated/dataset.json').read_bytes())


def test_batch_preserves_every_approved_report(data):
    by_id = {row['id']: row for row in data['observations']}
    counts = {'epoch': 221, 'livebench': 113, 'arena': 540, 'publisher': 29, 'aa': 6}
    for source, count in counts.items():
        rows = json.loads((BATCH / f'{source}.json').read_bytes())['observations']
        assert len(rows) == count
        for row in rows:
            assert by_id.pop(row['id']) == dict(row, review_state='reviewed')


def test_flash_v1_cannot_inherit_v2_checkpoint_or_effort(data):
    csv_data = gzip.decompress((BATCH / 'lb.gz').read_bytes())
    assert sha256(csv_data).hexdigest() == V1_FLASH_CAPTURE
    rows = {r['model']: r for r in csv.DictReader(io.StringIO(csv_data.decode()))}
    for key in ('lbpre', 'oldconfig'):
        assert b'display_name: deepseek-v4-flash\n' in gzip.decompress((BATCH / f'{key}.gz').read_bytes())
    change = json.loads(gzip.decompress((BATCH / 'jit.gz').read_bytes()))
    assert 'deepseek-v4-flash-0731' in change['commit']['message']
    for model, suffix in [('deepseek-v4-flash', '0423'), ('deepseek-v4-flash-0731', '0731')]:
        records = [o for o in data['observations'] if o['source_id'] == 'livebench_v1_20260625'
                   and o['setup']['upstream_model_id'] == model]
        assert len(records) == 23
        for o in records:
            assert o['configuration_id'] == f'livebench_deepseek_v4_flash_{suffix}_unknown'
            assert o['setup']['reasoning_effort'] == 'unknown' and o['reported_at'] is None
            column = re.search('column=([^;]+);', o['locator'])[1]
            assert float(rows[model][column]) == o['value']


def test_scicode_direct_measurements_remain_distinct_from_epoch(data):
    reports = {o['id']: o for o in data['observations']}
    series = {s['id']: s for s in data['series']}
    assert b'SciCode is under review' in gzip.decompress((BATCH / 'scicode.gz').read_bytes())
    for key, review in json.loads((BATCH / 'scicode.json').read_bytes()).items():
        payload, _ = load_payload(gzip.decompress((BATCH / f'{key}.gz').read_bytes()))
        raw, = [r for r in _load_models(payload) if r['id'] == review['model_uuid']]
        archived = reports[review['epoch_observation']]
        assert raw['slug'] == archived['setup']['source_row']['AA model slug']
        assert raw['scicode'] == review['aa_fraction']
        assert archived['value'] == review['archive_fraction']
        assert series[archived['series_id']]['comparability_status'] == 'unknown'
        if key == 'beamaa':
            assert abs(raw['scicode'] - archived['value']) < 1e-14
        else:
            direct = reports['o_aa_scicode_aa_deepseek_v4_flash_0731_max']
            assert direct['value'] == raw['scicode'] * 100 != archived['value'] * 100
            assert series[direct['series_id']]['comparability_status'] == 'unknown'
            assert 'under review' in direct['setup']['review_note']


def test_usage_keys_match_exact_canonical_slugs_and_serving_variants(data):
    catalog = json.loads(gzip.decompress((BATCH / 'all.gz').read_bytes()))
    listings = {row['id']: row for row in catalog['data']}
    for upstream, mid in json.loads((BATCH / 'routes.json').read_bytes()).items():
        key = listings[upstream]['canonical_slug'] + (':free' if upstream.endswith(':free') else '')
        assert VARIANTS[key] == {'model_id': mid, 'upstream': upstream}
        assert {r['model_id'] for r in data['routes'] if r['upstream_model_id'] == upstream} == {mid}
    assert VARIANTS['z-ai/glm-5.3-20260816']['upstream'] != VARIANTS['z-ai/glm-5.3-20260816:free']['upstream']


def test_promotions_use_raw_endpoint_amounts_once(data):
    route_id = runpy.run_path(str(ROOT / 'scripts/import-route-metrics.py'))['_route_id']
    quotes = {q['route_id']: q for q in data['prices']}
    sources = {s['id']: s for s in data['sources']}
    snapshots = {}
    for rid, reference in json.loads((BATCH / 'discounted-quotes.json').read_bytes()).items():
        path = ROOT / reference['capture']
        if path not in snapshots:
            snapshots[path] = {e['sha256']: e for e in json.loads(path.read_bytes())['endpoints'].values() if e.get('sha256')}
        quote = quotes[rid]
        assert sources[quote['source_id']]['content_sha256'] == reference['sha256']
        model = snapshots[path][reference['sha256']]['data']['data']
        endpoint, = [e for e in model['endpoints'] if route_id(model['id'], e) == rid]
        for key, field in [('prompt', 'input_price'), ('completion', 'output_price'), ('input_cache_read', 'cache_read_price')]:
            if key in endpoint['pricing']:
                assert Decimal(quote[field]) == Decimal(endpoint['pricing'][key]) * 1_000_000
        for charge in quote['additional_charges']:
            assert Decimal(charge['amount']) == Decimal(endpoint['pricing'][charge['name']])
