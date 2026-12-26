"""Replay December 26 coverage against published source records."""
from copy import deepcopy
import csv
from decimal import Decimal
import gzip
from hashlib import sha256
import json
from pathlib import Path
import re

import httpx
import pytest

from pipeline.aihubmix_prices import CATALOG, MODELS, guide_url, rates, refresh_gateway

ROOT = Path(__file__).parents[1]
BATCH = ROOT / 'data/expansion/source-snapshots/2026-12-26-decisions'


def raw(key):
    return gzip.decompress((BATCH / (key + '.gz')).read_bytes())


@pytest.fixture(scope='module')
def data():
    return json.loads((ROOT / 'data/curated/dataset.json').read_bytes())


def test_new_reports_match_approved_records_and_captures(data):
    reports = {o['id']: o for o in data['observations']}
    sources = {s['id']: s for s in data['sources']}
    configs = {c['id']: c['model_id'] for c in data['configurations']}
    covered = set()
    for name, key, count in [('decisionbench', 'dboard', 310), ('swe_decide', 'swboard', 290), ('tml_varloop', 'tml', 285)]:
        fragment = json.loads((BATCH / (name + '.json')).read_bytes())
        assert len(fragment['observations']) == count
        sid = 'decisions26_' + key
        assert sha256(raw(key)).hexdigest() == sources[sid]['content_sha256']
        for row in fragment['observations']:
            assert row == reports.pop(row['id'])
            assert row['source_id'] == sid and row['review_state'] == 'reviewed'
            covered.add(configs[row['configuration_id']])
    assert {'gemini_decision1', 'gemini_decision2', 'jev113', 'jev114', 'jev116',
            'decider13', 'tml_d24_varloop_research'} <= covered
    assert set(json.loads((BATCH / 'routes.json').read_bytes()).values()) <= covered


def test_decisionbench_raw_scores_and_partial_runs(data):
    board = {r['slug']: r for r in csv.DictReader(raw('dcsv').decode().splitlines())}
    scores = [o for o in data['observations'] if o['source_id'] == 'decisions26_dboard']
    for row in scores:
        raw_row = board[row['setup']['upstream_model_id']]
        test = row['benchmark_id'].removeprefix('decisionbench_')
        field = 'score' if test == 'overall' else test + '_score'
        assert Decimal(str(row['value'])) == Decimal(raw_row[field]) * (1 if test == 'overall' else 100)
    ling = [o for o in scores if o['setup']['upstream_model_id'].startswith('antdigital/')]
    assert len(ling) == 6
    assert not {'decisionbench_sudoku', 'decisionbench_overall'} & {o['benchmark_id'] for o in ling}


def test_swe_decide_uses_report_version_and_denominator(data):
    board = json.loads(raw('swboard'))
    assert board['benchmark'] == 'SWE-Decide v0.7.0'
    models = {e['model_name']: e for e in board['entries']}
    for row in data['observations']:
        if row['source_id'] != 'decisions26_swboard':
            continue
        entry = models[row['setup']['upstream_model_id']]
        assert entry['verification_tier'] == 'official'
        report = entry['public_report']
        assert report['benchmark'] == row['setup']['report_version'] == 'SWE-Decide v0.5.0'
        assert row['series_id'].endswith('_' + entry['model_class'])
        field = row['benchmark_id'].removeprefix('swe_decide_')
        if field == 'ece':
            assert row['value'] == report['calibration']['ece_10bin']
        elif field == 'pair':
            assert abs(row['value'] / 100 - report['pair_consistency']['both_correct'] / 320) < .000051
        else:
            segment = report['overall'] if field == 'overall' else report['by_lifecycle_stage'][field]
            assert segment['total'] == (702 if field == 'overall' else row['setup']['count'])
            assert abs(row['value'] / 100 - segment['ok'] / segment['total']) < .000051


def test_varloop_excludes_fixed_pass_baselines_and_keeps_metric_direction(data):
    charts = raw('tml').decode()
    metrics = {b['id']: b for b in data['benchmarks'] if b['family_id'] == 'tml_varloop'}
    for bid, metric in metrics.items():
        rows = [o for o in data['observations'] if o['benchmark_id'] == bid]
        chart, = [s for s in re.findall(r'aria-label="([^"]+)"', charts)
                  if s.startswith(rows[0]['setup']['metric'] + ',') and 'TML-d24-varloop-research:' in s]
        assert (metric['direction'] == 'lower') == ('lower is better' in chart)
        values = re.findall(r'(\d) pass(?:es)?, (\d+\.\d+)(%?)', chart.split('TML-d24-varloop-research:')[1])
        assert len(values) == len(rows) == 5
        for n, v, suffix in values:
            row, = [o for o in rows if o['configuration_id'] == 'tml_varloop_' + n]
            assert row['value'] == float(v) and row['unit'] == (suffix or 'AUC')


def test_gateway_rejects_mismatches_and_withdrawn_routes_survive_outage(data, tmp_path):
    dataset = {k: deepcopy([row for row in data[k] if 'aihubmix:' in str(row.get('route_id', row['id']))
                            or row['id'] in {'decisions26_ahl', 'decisions26_ahds'}]) for k in ('routes', 'prices', 'sources')}
    catalog = json.loads(raw('aih'))
    rows = {r['model_id']: r for r in catalog['data']}
    guides = {}
    for mid, key in zip(MODELS, ('ahl', 'ahds'), strict=True):
        upstream = MODELS[mid][0]
        row = rows[upstream]
        guide = raw(key).decode()
        guides[guide_url(upstream)] = guide
        for damaged in (guide.replace('USD', 'EUR'), guide.replace('1M', '1K'), guide.replace(upstream, 'other')):
            with pytest.raises(ValueError):
                rates(mid, row, damaged)
        for change in ({'retire_stage': 'retired'}, {'pricing': {'input': 0, 'output': 0}}, {'developer_id': 99}):
            with pytest.raises(ValueError):
                rates(mid, row | change, guide)

    def handler(request):
        if str(request.url) == CATALOG:
            return httpx.Response(200, json=catalog)
        return httpx.Response(200, text=guides[str(request.url)])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert refresh_gateway(dataset, tmp_path, client)['status'] == 'ok'
        rows['llama-3.1-405b-instruct']['retire_stage'] = 'retired'
        assert refresh_gateway(dataset, tmp_path, client)['missing'] == ['llama31_405b_instruct']
    before = deepcopy(dataset)
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(503))) as client:
        assert refresh_gateway(dataset, tmp_path, client)['status'] == 'stale'
    assert dataset == before
    assert {r['model_id'] for r in dataset['routes'] if r['availability'] == 'listed'} == {'deepseek_r1_distill_qwen_7b'}
