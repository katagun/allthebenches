import gzip
import json
from pathlib import Path

import httpx
import pytest

from pipeline.automation import Archive, assess, digest


def test_archive_roundtrip_preserves_bytes_and_timestamp(tmp_path):
    calls = []
    def respond(request):
        calls.append(request.url)
        return httpx.Response(200, content=b'original source evidence', headers={'content-type': 'text/plain'})
    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        archive = Archive(tmp_path / 'archive', tmp_path / 'work', client=client)
        first = archive.fetch('https://epoch.ai/data/example')
        archive.save()
        captures = archive.captures.copy()
        assert archive.fetch('https://epoch.ai/data/example') == first
        assert len(calls) == 1
        retry = Archive(archive.root, tmp_path / 'retry', client=client)
        assert retry.fetch('https://epoch.ai/data/example').read_bytes() == first.read_bytes()
        assert retry.captures == captures
        replay = Archive(archive.root, tmp_path / 'replay', offline=True)
        assert replay.fetch('https://epoch.ai/data/example').read_bytes() == first.read_bytes()
        assert replay.captures == captures


def test_archive_rejects_corruption_and_missing_capture(tmp_path):
    root = tmp_path / 'archive'
    (root / 'raw').mkdir(parents=True)
    sha = digest(b'correct')
    (root / 'captures.json').write_text(json.dumps({'https://epoch.ai/data/x': {'sha256': sha}}))
    (root / 'raw' / f'{sha}.gz').write_bytes(gzip.compress(b'wrong'))
    archive = Archive(root, tmp_path / 'work', offline=True)
    with pytest.raises(ValueError, match='Corrupt'):
        archive.fetch('https://epoch.ai/data/x')
    with pytest.raises(ValueError, match='No archived'):
        archive.fetch('https://epoch.ai/data/missing')
    with pytest.raises(ValueError, match='Unapproved'):
        archive.fetch('http://localhost/secrets')


def test_failed_fetch_never_replaces_good_capture(tmp_path):
    root = tmp_path / 'archive'
    root.mkdir()
    prior = {'https://epoch.ai/x': {'sha256': digest(b'old')}}
    (root / 'captures.json').write_text(json.dumps(prior))
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(404))) as client:
        archive = Archive(root, tmp_path / 'work', client=client)
        with pytest.raises(httpx.HTTPStatusError):
            archive.fetch('https://epoch.ai/x')
        assert json.loads((root / 'captures.json').read_text()) == prior


def test_assessment_detects_conflicts_without_mutation():
    dataset = json.loads(Path('data/curated/dataset.json').read_text())
    row = dict(dataset['observations'][0])
    row['review_state'] = 'candidate'
    assert assess({'observations': [row]}, dataset)['entities']['unchanged'] == 1
    row['value'] += 0.001
    result = assess({'observations': [row]}, dataset)
    assert result['entities']['conflict'] == 1
    assert dataset['observations'][0]['value'] != row['value']
    with pytest.raises(ValueError, match='Duplicate'):
        assess({'observations': [row, row]}, dataset)


def test_promotion_requires_matching_approval_and_current_catalog(tmp_path):
    from pipeline.promote_candidate import promote
    dataset = tmp_path / 'dataset.json'
    dataset.write_bytes(Path('data/curated/dataset.json').read_bytes())
    candidate = tmp_path / 'candidate.json'
    candidate.write_text('{"observations": []}')
    sha = digest(candidate.read_bytes())
    report = {'candidate_sha256': sha, 'dataset_sha256': digest(dataset.read_bytes())}
    (tmp_path / 'report.json').write_text(json.dumps(report))
    with pytest.raises(ValueError, match='changed since approval'):
        promote(tmp_path, dataset, 'wrong')
    dataset.write_text(dataset.read_text() + '\n')
    with pytest.raises(ValueError, match='Catalog changed'):
        promote(tmp_path, dataset, sha)


def test_source_registry_matches_workflow():
    from pipeline.automation import SOURCES
    workflow = Path('.github/workflows/benchmark-refresh.yml').read_text()
    assert f"options: [all, {', '.join(SOURCES)}]" in workflow
    assert json.dumps(list(SOURCES), separators=(',', ':')) in workflow
    assert "inputs.source && inputs.source != 'all'" in workflow
    assert 'uv run --frozen --group collectors' in workflow
    assert 'gh workflow run checks.yml' in workflow


def test_retry_is_bounded_and_replays_good_evidence(tmp_path, monkeypatch):
    monkeypatch.setattr('pipeline.automation.time.sleep', lambda delay: None)
    calls = []
    def respond(request):
        calls.append(request.url)
        return httpx.Response(503 if len(calls) < 3 else 200, content=b'ok')
    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        archive = Archive(tmp_path / 'archive', tmp_path / 'work', client=client)
        assert archive.fetch('https://epoch.ai/x').read_bytes() == b'ok'
        assert len(calls) == 3


def test_payload_limit(tmp_path, monkeypatch):
    monkeypatch.setattr('pipeline.automation.MAX_BYTES', 2)
    with httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, content=b'large'))) as client:
        archive = Archive(tmp_path / 'archive', tmp_path / 'work', client=client)
        with pytest.raises(ValueError, match='exceeds'):
            archive.fetch('https://epoch.ai/x')
        assert not archive.captures


def test_redirect_cannot_escape_approved_hosts(tmp_path):
    calls = []
    def respond(request):
        calls.append(str(request.url))
        return httpx.Response(302, headers={'location': 'http://127.0.0.1/private'})
    with httpx.Client(transport=httpx.MockTransport(respond), follow_redirects=True) as client:
        archive = Archive(tmp_path / 'archive', tmp_path / 'work', client=client)
        with pytest.raises(ValueError, match='Unapproved source redirect'):
            archive.fetch('https://epoch.ai/x')
        assert calls == ['https://epoch.ai/x']


def test_completed_arena_scope_advances_only_after_a_successful_online_refresh(tmp_path, monkeypatch):
    from pipeline.automation import run, write_json

    url = "https://huggingface.co/api/datasets/lmarena-ai/leaderboard-dataset"
    catalog = Path("data/curated/dataset.json")
    output = tmp_path / "arena"
    scope = output / "scope.json"
    manifest = output / "captures.json"
    revisions = iter([b"old", b"broken", b"current"])
    monkeypatch.setattr(Archive, "_download", lambda self, url: (next(revisions), {}))

    def collect(source, archive, retrieved_at, dataset):
        revision = archive.fetch(url).read_text()
        if revision == "broken":
            raise ValueError("invalid new partition")
        fragment = {table: [] for table in (
            "benchmarks", "configurations", "series", "sources", "external_mappings", "observations"
        )}
        return fragment, {
            "revision": revision,
            "counts": {"duplicate_identical": 1},
            "decisions": [{"status": "duplicate_identical", "existing_observation_id": "published"}],
        }

    monkeypatch.setattr("pipeline.source_adapters.collect_and_parse", collect)
    run("arena", output, catalog)
    write_json(scope, {"revision": "old", "observation_ids": ["published"]})
    pinned = run("arena", output, catalog, offline=True)
    assert pinned["review_scope"]["already_published_in_scope"] == 1
    previous = manifest.read_bytes()
    with pytest.raises(ValueError, match="invalid new partition"):
        run("arena", output, catalog)
    assert scope.exists() and manifest.read_bytes() == previous
    assert run("arena", output, catalog, offline=True) == pinned

    refreshed = run("arena", output, catalog)
    assert not scope.exists() and "review_scope" not in refreshed
    assert refreshed["coverage"]["revision"] == "current"
    assert run("arena", output, catalog, offline=True) == refreshed


def test_completed_review_requires_accounted_results(tmp_path, monkeypatch):
    from pipeline.automation import run

    counts = {'already_reviewed': 1}

    def collect(source, archive, retrieved_at, dataset):
        archive.fetch("https://epoch.ai/data/example")
        return {"observations": []}, {"counts": counts}

    monkeypatch.setattr(Archive, "_download", lambda self, url: (b"capture", {}))
    monkeypatch.setattr("pipeline.source_adapters.collect_and_parse", collect)
    path = Path("data/curated/dataset.json")
    assert run("epoch", tmp_path, path)["candidate_observations"] == 0
    counts.clear()
    with pytest.raises(ValueError, match="No candidate or accounted"):
        run("epoch", tmp_path, path, offline=True)


def test_december_review_decisions_match_published_evidence():
    from pipeline.aa_import import _CANONICAL

    folder = Path("data/expansion/source-snapshots/2026-12-26-review")
    raw = (folder / "candidate.json").read_bytes()
    report = json.loads((folder / "report.json").read_text())
    assert digest(raw) == report["candidate_sha256"] and report["conflicts"] == []
    decisions = json.loads((folder / "decisions.json").read_text())
    assert {k: len(r["decisions"]) for k, r in decisions.items()} == {"aa": 107, "epoch": 28, "vals": 15}
    ids = {row["published_id"]: row["model_id"] for r in decisions.values() for row in r["decisions"].values()}
    assert len(ids) == len(json.loads(raw)["observations"]) == 150
    published = {o["id"]: o for o in _CANONICAL["observations"]}
    models = {c["id"]: c["model_id"] for c in _CANONICAL["configurations"]}
    series = {s["id"]: s for s in _CANONICAL["series"]}
    qualified = []
    for obs in json.loads(raw)["observations"]:
        assert published[obs["id"]] == dict(obs, review_state="reviewed")
        assert ids[obs["id"]] == models[obs["configuration_id"]]
        if note := obs["setup"].get("review_note"):
            assert series[obs["series_id"]]["comparability_status"] == "unknown"
            qualified.append(note)
    assert sum(mid == "mistral_large4_1029" for mid in ids.values()) == 15
    assert len(qualified) == 16 and sum("SciCode" in s for s in qualified) == 15
