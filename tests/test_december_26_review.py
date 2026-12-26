"""Cross-check the approved batches against the catalog and original captures."""
from collections import Counter
import gzip
from hashlib import sha256
import json
from pathlib import Path

from pipeline.aa_import import _resolve_model

DATA = Path(__file__).parents[1] / 'data'
REVIEW = DATA / 'expansion/source-snapshots/2026-12-26'


def test_review_integrity():
    catalog = json.loads((DATA / 'curated/dataset.json').read_bytes())
    scores = {row['id']: row for row in catalog['observations']}
    sources = {row['id']: row for row in catalog['sources']}
    configs = {row['id']: row for row in catalog['configurations']}
    releases = {row['id']: row for row in catalog['models']}
    counts = Counter()
    checked = set()
    selected = set()
    for directory in (REVIEW, REVIEW / 'aa'):
        report = json.loads((directory / 'report.json').read_bytes())
        payload = (directory / 'candidate.json').read_bytes()
        assert sha256(payload).hexdigest() == report['candidate_sha256']
        assert not report['conflicts']
        for item in json.loads(payload)['observations']:
            assert item['id'] not in selected
            selected.add(item['id'])
            assert scores[item['id']] == dict(item, review_state='reviewed')
            counts[item['evaluator']] += 1
            source = sources[item['source_id']]
            digest = item['setup'].get('archive_sha256', source['content_sha256'])
            if digest not in checked:
                path = REVIEW / 'raw' / (digest + '.gz')
                if not path.exists():
                    path, = (DATA / 'automation').glob('*/raw/' + path.name)
                assert sha256(gzip.decompress(path.read_bytes())).hexdigest() == digest
                checked.add(digest)
            if item['evaluator'] == 'Artificial Analysis':
                model = releases[configs[item['configuration_id']]['model_id']]
                assert item['setup']['aa_release_date'] == model['release_date']
                assert item['benchmark_id'] != 'aa_scicode'
            if item['evaluator'] == 'Arena':
                assert item['setup']['source_value'] == item['value']
                assert item['setup']['organization']
                assert item['reported_at'][:10] >= (
                    releases[configs[item['configuration_id']]['model_id']]['release_date'] or '')
    assert counts == {'Arena': 744, 'Artificial Analysis': 72, 'Vals AI': 4,
                      'External evaluator via Epoch AI': 13}
    new = json.loads((REVIEW / 'models.json').read_bytes())
    preset = next(p for p in catalog['presets'] if p['id'] == 'december_arena_20261226')
    assert len(new) == 8
    assert new.keys() <= {configs[c]['model_id'] for c in preset['model_configuration_ids']}
    for key, row in new.items():
        assert releases[key]['name'] == row['models.dev']['name']
        assert releases[key]['upstream_ids']['openrouter'] == row['openrouter']['id']


def test_aa_flash_checkpoint_requires_exact_identity():
    row = dict(id='80ecf181-9035-4955-b4b1-5fe885ebeb1d', releaseDate='2026-12-14',
               name='DeepSeek V4.1 Flash 1214 (Max)', release={'slug': 'deepseek-v4-1-flash'})
    assert _resolve_model(row) == 'deepseek_v41_flash_1214'
    assert _resolve_model(dict(row, id='unreviewed')) is None
    assert _resolve_model(dict(row, name='DeepSeek V4.1 Flash 1017 (Max)')) is None
