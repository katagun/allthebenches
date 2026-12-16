import csv
import io
import json
import zipfile
from pathlib import Path

from pipeline.epoch_import import stage
from pipeline.schema import Dataset


def archive(files):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as z:
        for name, rows in files.items():
            stream = io.StringIO()
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
            z.writestr(name, stream.getvalue())
    return buffer.getvalue()


def test_exact_identity_zero_missing_and_mean_not_best():
    payload = archive({
        'benchmark_metadata.csv': [{'source_file': 'gpqa_diamond.csv', 'benchmark': 'GPQA', 'score_column': 'Best score (across scorers)'}],
        'gpqa_diamond.csv': [
            {'Model version': m, 'mean_score': score, 'Best score (across scorers)': '1', 'stderr': 'bad', 'id': str(i)}
            for i, (m, score) in enumerate([('exact_high', '0'), ('exact_high', '.5'), ('exact_high', ''), ('exact_high', 'nan'), ('similar', '.8')])
        ],
    })
    result, audit = stage(payload, {'exact_high': {'model_id': 'canonical'}}, '2026-10-18T00:00:00Z')
    assert [o['value'] for o in result['observations']] == [0, 50]
    assert all(o['uncertainty'] is None and o['review_state'] == 'candidate' for o in result['observations'])
    assert result['configurations'][0]['reasoning_label'] == 'high'
    assert audit['counts'] == {'staged': 2, 'excluded_missing_or_invalid_score': 2, 'unresolved_model': 1}


def test_external_lower_is_better_keeps_raw_scale_and_unknown_effort():
    payload = archive({
        'benchmark_metadata.csv': [{'source_file': '', 'benchmark': '', 'score_column': ''}],
        'btf3_external.csv': [{'Model version': 'exact_unknown', 'Pooled score': '.135', 'Harness': 'FutureSearch agent'}],
    })
    result, _ = stage(payload, {'exact_unknown': {'model_id': 'canonical'}}, '2026-10-18T00:00:00Z')
    assert result['benchmarks'][0]['direction'] == 'lower'
    assert result['observations'][0]['value'] == .135
    assert result['observations'][0]['setup']['source_row']['Harness'] == 'FutureSearch agent'
    assert result['configurations'][0]['mode'] == 'unknown'


def test_staged_epoch_references_validate_without_duplicate_import():
    root = Path(__file__).resolve().parents[1]
    curated = json.loads((root / 'data/curated/dataset.json').read_text())
    fragment = json.loads((root / 'data/expansion/epoch-2026-10-18.json').read_text())
    for key, rows in fragment.items():
        existing = {r['id'] for r in curated[key]}
        curated[key].extend(row for row in rows if row['id'] not in existing)
    Dataset.model_validate(curated)


def test_conflicting_reasoning_is_excluded_but_explicit_row_setting_is_used():
    payload = archive({
        'benchmark_metadata.csv': [{'source_file': '', 'benchmark': '', 'score_column': ''}],
        'scicode_external.csv': [
            {'Model version': 'exact_max', 'Score': '.5', 'Reasoning effort': 'medium'},
            {'Model version': 'exact_unknown', 'Score': '.6', 'Reasoning effort': 'high'},
        ],
    })
    result, audit = stage(payload, {v: {'model_id': 'canonical'} for v in ['exact_max', 'exact_unknown']}, '2026-10-18T00:00:00Z')
    assert audit['counts'] == {'excluded_conflicting_reasoning_settings': 1, 'staged': 1}
    assert result['configurations'][0]['reasoning_label'] == 'high'
    assert result['observations'][0]['setup']['source_model_version'] == 'exact_unknown'


def test_refresh_preserves_published_runs_and_isolates_revisions():
    mappings = {f'model_{level}': {'model_id': 'model'} for level in ('high', 'max')}

    def refresh(model='model_high', score='0.5', run='old-1234567890abcdef', logs='old', prior=()):
        return stage(archive({
            'benchmark_metadata.csv': [{'source_file': '', 'benchmark': '', 'score_column': ''}],
            'mirrorcode.csv': [{'Model version': model, 'mean_score': score, 'id': run,
                                'Started at': '2026-09-01T00:00:00Z', 'Logs': logs}],
        }), mappings, '2026-12-15T00:00:00Z', {'observations': prior})

    first, _ = refresh()
    old = dict(first['observations'][0], review_state='reviewed')
    repeated, coverage = refresh(logs='new', prior=[old])
    assert not any(repeated.values()) and coverage['counts'] == {'already_reviewed': 1}
    renamed, _ = refresh(run='new-1234567890abcdef', logs='updated', prior=[old])
    assert not renamed['observations']
    separate, _ = refresh(run='separate', logs='independent', prior=[old])
    assert len(separate['observations']) == 1
    revision, _ = refresh(score='0.6', prior=[old])
    updated, = revision['observations']
    assert updated['value'] == 60 and old['value'] == 50
    assert updated['setup']['prior_observation_ids'] == [old['id']]
    assert all(updated[k] != old[k] for k in ('id', 'series_id', 'source_id'))
    assert not updated.get('supersedes')
    replay, _ = refresh(score='0.6', logs='next', prior=[old, dict(updated, review_state='reviewed')])
    assert not any(replay.values())
    _, review = refresh(model='model_max', prior=[old])
    assert review['records'][0]['identity_review'] == 'publisher_run_changed_configuration'


def test_anonymous_measurement_ignores_ranking_but_keeps_harness_and_metric():
    def refresh(rank, harness, field, prior=()):
        filename = 'weirdml_v3_external.csv'
        return stage(archive({
            'benchmark_metadata.csv': [{'source_file': filename, 'benchmark': 'WeirdML v3', 'score_column': field}],
            filename: [{'Model version': 'exact', 'Rank': rank, 'Harness': harness,
                        'Score': '.3', 'Max performance': '.5'}],
        }), {'exact': {'model_id': 'mapped'}}, '2026-12-15T00:00:00Z', {'observations': prior})[0]

    old = dict(refresh('1', 'a', 'Score')['observations'][0], review_state='reviewed')
    assert not any(refresh('2', 'a', 'Score', [old]).values())
    assert refresh('1', 'b', 'Score', [old])['observations']
    peak = refresh('1', 'a', 'Max performance', [old])['observations'][0]
    assert peak['benchmark_id'] != old['benchmark_id']
    assert peak['value'] == .5 and old['value'] == .3
