"""Reconcile the December discovery batch against the archived publisher tables."""
import csv
import gzip
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / 'data/expansion/source-snapshots/2026-12-26-discovery'


def test_every_discovery_score_has_the_expected_value_and_identity():
    dataset = json.loads((ROOT / 'data/curated/dataset.json').read_bytes())
    sources = {s['id']: s for s in dataset['sources']}
    published = {o['id']: o for o in dataset['observations']}
    configs = {c['id']: c for c in dataset['configurations']}
    series = {s['id']: s for s in dataset['series']}
    cards = {}
    for key in ('hy', 'prime', 'beam', 'ds', 'mstrlife', 'mstr'):
        raw = gzip.decompress((REVIEW / f'{key}.gz').read_bytes())
        assert sha256(raw).hexdigest() == sources['review_20261226_' + key]['content_sha256']
        cards[key] = raw.decode()
    table = [[re.sub(r'<.*?>', ' ', cell).strip() for cell in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
             for row in re.findall(r'<tr>(.*?)</tr>', cards['prime'], re.S)][2:]
    columns = ['intellect4', 'glm53_flash', 'deepseek_v4_flash_0731', 'inkling2_small', 'inkling2_mini', 'beam10']
    values = {(r[0], model): float(v) for r in table for model, v in zip(columns, r[1:], strict=True)}
    publisher = json.loads((REVIEW / 'publisher.json').read_bytes())['observations']
    assert len(publisher) == len(values) + 1 == 85
    for obs in publisher:
        assert published[obs['id']] == dict(obs, review_state='reviewed')
        mid = configs[obs['configuration_id']]['model_id']
        assert series[obs['series_id']]['comparability_status'] != 'comparable'
        if mid == 'tencent_hy41_flash':
            assert f"{obs['value']}% task success rate on OSWorld 2.1" in cards['hy']
        else:
            assert obs['value'] == values.pop((obs['setup']['table_row'], mid))
    assert not values
    archive = gzip.decompress((REVIEW / 'epoch.gz').read_bytes())
    digest = sha256(archive).hexdigest()
    epoch = json.loads((REVIEW / 'epoch.json').read_bytes())['observations']
    assert len(epoch) == 55
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        for obs in epoch:
            assert published[obs['id']] == dict(obs, review_state='reviewed')
            setup = obs['setup']
            assert setup['archive_sha256'] == digest
            source = sources[obs['source_id']]
            raw = z.read(source['locator'])
            assert sha256(raw).hexdigest() == source['content_sha256']
            row = setup['source_row']
            assert row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
            amount = float(row[setup['source_score_column']])
            assert (amount * 100 if obs['unit'] == '%' else amount) == obs['value']


def test_mistral_preview_cannot_receive_new_quotes():
    data = json.loads((ROOT / 'data/curated/dataset.json').read_bytes())
    routes = {r['id']: r for r in data['routes']}
    decisions = json.loads((REVIEW / 'route-decisions.json').read_bytes())
    preview = set(decisions['preview'].values())
    assert len(preview) == 3
    for rid in preview:
        assert routes[rid]['model_id'] == 'mistral_large4'
        assert routes[rid]['availability'] == 'unavailable'
        assert not rid.startswith('openrouter:')
    for price in data['prices']:
        if price['route_id'] in preview:
            assert price['observed_at'][:10] < '2026-10-29'
    for mid, upstream in decisions['active'].items():
        assert {r['model_id'] for r in routes.values() if r['id'].startswith('openrouter:')
                and r['upstream_model_id'] == upstream} == {mid}


def test_archive_followup_keeps_distinct_edition_keys():
    catalog = json.loads((ROOT / 'data/curated/dataset.json').read_bytes())
    reports = {o['id']: o for o in catalog['observations']}
    captures = json.loads((REVIEW / 'captures.json').read_bytes())
    for digest, path in captures.items():
        assert sha256(gzip.decompress((ROOT / path).read_bytes())).hexdigest() == digest
    for name, count in [('arena', 73), ('livebench', 37)]:
        batch = json.loads((REVIEW / f'{name}.json').read_bytes())['observations']
        assert len(batch) == count
        for obs in batch:
            assert reports[obs['id']] == dict(obs, review_state='reviewed')
            setup = obs['setup']
            if name == 'arena':
                assert setup['upstream_model_id'] == 'Beam 1.0 501B A23B'
                assert setup['source_lower_bound'] <= obs['value'] <= setup['source_upper_bound']
            elif 'v1' in obs['source_id']:
                assert setup['upstream_model_id'] == 'deepseek-v4-flash-0731'
                assert setup['reasoning_effort'] == 'unknown'
                assert obs['reported_at'] is None
            else:
                assert setup['reasoning_effort'] == 'max'
