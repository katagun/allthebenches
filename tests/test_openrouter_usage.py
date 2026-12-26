from datetime import datetime, timedelta, timezone

import httpx
import pytest

from pipeline import usage
from pipeline.collectors import collect


def window(now):
    day = (now - timedelta(days=1)).date().isoformat()
    reviewed = next(iter(usage.VARIANTS))
    names = [reviewed, reviewed + ':free', *(f'lab/m{i}' for i in range(48)), 'other']
    return {'meta': {'version': 'v1', 'start_date': day, 'end_date': day, 'as_of': now.isoformat()},
            'data': [{'date': day, 'model_permaslug': key, 'total_tokens': str(10**13 - i)}
                     for i, key in enumerate(names)]}


def test_authenticated_usage_preserves_scope_on_partial_failure(tmp_path, monkeypatch):
    monkeypatch.setenv('OPENROUTER_API_KEY', 'local-test-placeholder')
    now = datetime.now(timezone.utc)
    body = window(now)
    route = next(iter(usage.VARIANTS.values()))
    dataset = {'routes': [{'id': 'openrouter:reviewed', 'upstream_model_id': route['upstream'],
                           'model_id': route['model_id']}], 'sources': [{'id': usage.SOURCE}], 'usage': []}

    def respond(request):
        if request.url.path.endswith('/models'):
            assert 'authorization' not in request.headers
            return httpx.Response(200, json={'data': [{'id': 'vendor/model'}]})
        assert request.headers['authorization'] == 'Bearer local-test-placeholder'
        return httpx.Response(200, json=body)

    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        monkeypatch.setattr(usage, 'collect', lambda source, path: collect(source, path, client))
        result = usage.refresh_usage(dataset, tmp_path)
        assert result['status'] == 'ok' and result['mapped_variants'] == 1
        assert len(dataset['usage']) == 51
        first, free, *_, other = dataset['usage']
        assert first['total'] == 10**13 and first['upstream_route_id'] == route['upstream']
        assert free['upstream_route_id'] is None
        assert other['is_other_bucket'] and other['upstream_route_id'] is None
        assert all('local-test-placeholder' not in f.read_text() for f in tmp_path.glob('*.json'))
        body['data'].pop()
        stale = usage.refresh_usage(dataset, tmp_path)
        assert stale['status'] == 'stale' and stale['as_of'] == result['as_of']
        assert dataset['usage'][0] == first


@pytest.mark.parametrize('problem', ['future', 'expired', 'duplicate', 'negative', 'missing day', 'no other'])
def test_invalid_usage_window_rejected(problem):
    now = datetime.now(timezone.utc)
    body = window(now)
    meta, rows = body['meta'], body['data']
    if problem == 'future':
        meta['as_of'] = (now + timedelta(hours=1)).isoformat()
    if problem == 'expired':
        body = window(now - timedelta(hours=49))
    if problem == 'duplicate':
        rows[1] = rows[0]
    if problem == 'negative':
        rows[1]['total_tokens'] = '-1'
    if problem == 'missing day':
        meta['start_date'] = (now - timedelta(days=2)).date().isoformat()
    if problem == 'no other':
        rows[-1]['model_permaslug'] = 'lab/another'
    with pytest.raises(ValueError):
        usage.latest_day(body, now)
