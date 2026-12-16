"""Verify the December promotion against publisher CSVs independently of the importer."""
import csv
import gzip
from hashlib import sha256
import io
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / 'data/expansion/source-snapshots/epoch/2026-12-15'


def test_epoch_december_release_and_score_receipts():
    report = json.loads((REVIEW / 'report.json').read_bytes())
    for name, field in [('candidate.json', 'candidate_sha256'), ('captures.json', 'captures_sha256')]:
        assert sha256((REVIEW / name).read_bytes()).hexdigest() == report[field]
    for evidence in json.loads((REVIEW / 'captures.json').read_bytes()).values():
        body = gzip.decompress((REVIEW / 'raw' / (evidence['sha256'] + '.gz')).read_bytes())
        assert len(body) == evidence['bytes'] and sha256(body).hexdigest() == evidence['sha256']
    payload = gzip.decompress((ROOT / report['archive_path']).read_bytes())
    assert sha256(payload).hexdigest() == report['archive_sha256']
    archive = zipfile.ZipFile(io.BytesIO(payload))

    def rows(filename):
        return list(csv.DictReader(io.StringIO(archive.read(filename).decode('utf-8-sig'))))

    metadata = rows('model_metadata.csv')
    metrics = {r['source_file']: r['score_column'] for r in rows('benchmark_metadata.csv')}
    files = {r['file'] for r in report['receipts']}
    records = {filename: rows(filename) for filename in files}
    hashes = {filename: sha256(archive.read(filename)).hexdigest() for filename in files}
    mappings = json.loads((ROOT / 'data/mappings/epoch_models.json').read_bytes())
    catalog = json.loads((ROOT / 'data/curated/dataset.json').read_bytes())
    configs, sources, observations, series, benchmarks = (
        {r['id']: r for r in catalog[k]} for k in ('configurations', 'sources', 'observations', 'series', 'benchmarks')
    )
    preset = next(p for p in catalog['presets'] if p['id'] == 'all_models_oct2026')
    selected = {o['id']: o for o in json.loads((REVIEW / 'candidate.json').read_bytes())['observations']}
    held = report['held']
    assert len(selected) == 197 and len(held) == 25 and selected.keys().isdisjoint(held)
    assert selected.keys() | held.keys() == {r['observation_id'] for r in report['receipts']}
    for receipt in report['receipts']:
        key, filename = receipt['observation_id'], receipt['file']
        row = records[filename][receipt['row'] - 2]
        version = row['Model version']
        meta, = [m for m in metadata if m['model_version'] == version]
        assert version == receipt['version']
        assert meta['model_group'] == receipt['model_group']
        assert row['Organization'] == meta['organization'] == receipt['organization']
        assert row['Release date'] == meta['date'] == receipt['release_date']
        assert row.get('id') == receipt['run_id']
        assert mappings[version]['model_id'] == receipt['model_id']
        field = receipt['score_column']
        if 'mean_score' in row:
            assert field == 'mean_score'
        elif filename in metrics:
            assert field == metrics[filename]
        assert row[field] == receipt['raw_score']
        if key in held:
            continue
        assert receipt['identity_basis']
        score = observations[key]
        assert score == dict(selected[key], review_state='reviewed')
        setup = score['setup']
        assert setup['source_row'] == row and setup['source_model_version'] == version
        assert setup['source_score_column'] == benchmarks[score['benchmark_id']]['metric_name'] == field
        assert score['value'] == receipt['value'] == float(row[field]) * (100 if field == 'mean_score' else 1)
        if field == 'mean_score' and row.get('stderr'):
            assert score['uncertainty']['standard_error'] == float(row['stderr']) * 100
        assert sources[score['source_id']]['content_sha256'] == hashes[filename]
        assert sources[score['source_id']]['version'] == report['archive_sha256']
        assert score['configuration_id'] in preset['model_configuration_ids']
        assert score['benchmark_id'] in preset['benchmark_ids']
        config = configs[score['configuration_id']]
        assert config['model_id'] == receipt['model_id'] and config['reasoning_label'] == receipt['reasoning']
        assert series[score['series_id']]['comparability_status'] == 'unknown'
        assert not score.get('supersedes')
        for prior_id in setup.get('prior_observation_ids', []):
            prior = observations[prior_id]
            assert prior['configuration_id'] == score['configuration_id']
            assert prior['benchmark_id'] == score['benchmark_id'] and prior['series_id'] != score['series_id']
