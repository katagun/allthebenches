"""Acquisition boundaries and conservative source contract handling."""
import hashlib
import json

import pytest

from pipeline import source_adapters as adapters


class Archive:
    def __init__(self, root, fixtures):
        self.work = root
        self.fixtures = fixtures
        self.urls = []
        self.captures = {}

    def fetch(self, url):
        self.urls.append(url)
        self.captures[url] = {"retrieved_at": "partition-capture-time"}
        raw = self.fixtures[url]
        path = self.work / hashlib.sha256(raw).hexdigest()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        return path


def test_html_table_extracts_identity_and_entities():
    parser = adapters.Tables()
    parser.feed('<table><tr><th>Model</th><th>Score</th></tr><tr><td><a href="/models/a">A &amp; B</a></td><td><span>1.2</span>%</td></tr></table>')
    assert parser.tables[0][1] == {"cells": ["A & B", "1.2%"], "hrefs": ["/models/a"], "header": False}


def test_arena_uses_resolved_immutable_revision(tmp_path, monkeypatch):
    from pipeline import arena_import as arena
    revision = "a" * 40
    raw = b"parquet fixture"
    path = "text/latest-2026.parquet"
    api = f"https://huggingface.co/api/datasets/{arena.DATASET}"
    archive = Archive(tmp_path, {
        api: json.dumps({"sha": revision}).encode(),
        f"{api}/tree/{revision}?recursive=true&expand=false": json.dumps([
            {"type": "file", "path": path, "lfs": {"oid": hashlib.sha256(raw).hexdigest()}}
        ]).encode(),
        f"{arena.REPO_URL}/resolve/{revision}/{path}": raw,
    })
    def build(dataset, files, manifest, *, revision, retrieved_at):
        assert revision == "a" * 40
        assert retrieved_at == "capture-time"
        assert files["text"].read_bytes() == raw
        assert manifest[0]["retrieved_at"] == "partition-capture-time"
        return {"sources": [{"retrieved_at": manifest[0]["retrieved_at"]}]}, {"revision": revision}
    monkeypatch.setattr(arena, "build", build)
    fragment, coverage = adapters.collect_and_parse("arena", archive, "capture-time", {})
    assert fragment["sources"] == [{"retrieved_at": "partition-capture-time"}]
    assert coverage["revision"] == revision
    assert len(archive.urls) == 3


def test_arena_rejects_hash_mismatch(tmp_path):
    from pipeline import arena_import as arena
    revision = "a" * 40
    api = f"https://huggingface.co/api/datasets/{arena.DATASET}"
    archive = Archive(tmp_path, {
        api: json.dumps({"sha": revision}).encode(),
        f"{api}/tree/{revision}?recursive=true&expand=false": json.dumps([
            {"type": "file", "path": "text/latest-a.parquet", "lfs": {"oid": "b" * 64}}
        ]).encode(),
        f"{arena.REPO_URL}/resolve/{revision}/text/latest-a.parquet": b"bad",
    })
    with pytest.raises(ValueError, match="checksum mismatch"):
        adapters.collect_and_parse("arena", archive, "now", {})


def test_vals_rejects_changed_headers(tmp_path):
    baseline = json.loads((adapters.ROOT / "data/expansion/vals-all-source-snapshot-2026-10-18.json").read_text())
    archive = Archive(tmp_path, {baseline["pages"][0]["url"]: b"<table><tr><th>Different metric</th></tr></table>"})
    with pytest.raises(ValueError, match="contract drift"):
        adapters.collect_and_parse("vals", archive, "now", {})


def test_unknown_source_fails_closed(tmp_path):
    with pytest.raises(ValueError, match="Unknown source"):
        adapters.collect_and_parse("unknown", Archive(tmp_path, {}), "now", {})


def test_livebench_changed_existing_score_is_not_discarded():
    from pipeline import livebench_import as lb
    dataset = json.loads((adapters.ROOT / "data/curated/dataset.json").read_text())
    capture = adapters.ROOT / "data/expansion/source-snapshots/livebench"
    paths = [capture / name for name in (
        "table_v1_2026_06_25.csv", "table_2026_09_02.csv", "categories_v1_2026_06_25.json",
        "categories_v2_2026_09_02.json", "breakdown_v2_2026_09_02.json", "frontend_config.json")]
    target = next(o for o in dataset["observations"] if o["benchmark_id"].startswith("livebench_") and o.get("reported_at"))
    actual = target["value"]
    target["value"] = -999
    fragment, _ = lb.build(dataset, *paths)
    correction = next(o for o in fragment["observations"] if target["id"] in o.get("supersedes", []))
    assert correction["value"] == actual
    assert correction["setup"]["correction_previous_value"] == -999


def test_livebench_relocated_release_keeps_reviewed_metric_ids(tmp_path):
    from pipeline import livebench_import as lb

    capture = adapters.ROOT / "data/expansion/source-snapshots/livebench"
    dataset = json.loads((adapters.ROOT / "data/curated/dataset.json").read_text())
    dataset["observations"] = []
    bundle_url = "https://livebench.ai/static/js/main.5274f1cb.js"
    table, categories, breakdown = lb.V2_RELEASE_URLS
    archive = Archive(tmp_path, {
        "https://livebench.ai/": b'<script src="./static/js/main.5274f1cb.js"></script>',
        bundle_url: (b'const models={"muse-wonder-1.0":{displayName:"Muse Wonder 1.0",effort:"max"}},'
                     b'variants={},labels={};Object.entries(models).forEach('),
        table: b"model,long_agentic,reasoning,coding,browser,data_analysis,research,design\nmuse-wonder-1.0,53.2,90.6,86.2,72.0,81.6,88.0,75.1\n",
        categories: json.dumps({"Long Agentic": ["long_agentic"], "Reasoning": ["reasoning"], "Coding": ["coding"],
                                "Browser": ["browser"], "Data Analysis": ["data_analysis"], "Research": ["research"],
                                "Design": ["design"]}).encode(),
        breakdown: (capture / "breakdown_v2_2026_09_02.json").read_bytes(),
        lb.V1_URL: (capture / "table_v1_2026_06_25.csv").read_bytes(),
        lb.V1_CATEGORIES_URL: (capture / "categories_v1_2026_06_25.json").read_bytes(),
    })
    fragment, coverage = adapters.collect_and_parse("livebench", archive, "now", dataset)
    v2_source = coverage["captures"][1]["source_id"]
    assert v2_source.startswith("livebench_v2_20260902_capture_")
    assert not coverage["captures"][1]["source_reused"]
    observations = {row["benchmark_id"]: row for row in fragment["observations"] if row["source_id"] == v2_source}
    design = observations["livebench_v2_20260902_design_layout"]
    assert design["value"] == 75.1 and "column=design;" in design["locator"]
    assert design["series_id"] != design["benchmark_id"] + "_series"
    assert design["reported_at"] is None
    assert design["setup"]["effort_metadata_source"] == bundle_url
    assert observations["livebench_v2_20260902_long_horizon"]["value"] == 53.2
    assert "livebench_v2_20260902_long_agentic" not in observations
    assert coverage["captures"][1]["table_url"] == table
    assert coverage["release_discovery_required"]


def test_vals_unlinked_row_is_accounted_not_fatal(tmp_path, monkeypatch):
    from pipeline import vals_import
    baseline = json.loads((adapters.ROOT / "data/expansion/vals-all-source-snapshot-2026-10-18.json").read_text())
    baseline["pages"] = [baseline["pages"][0]]
    page = baseline["pages"][0]
    baseline["rows"] = []
    snapshot_path = tmp_path / "data/expansion/vals-all-source-snapshot-2026-10-18.json"
    snapshot_path.parent.mkdir(parents=True)
    snapshot_path.write_text(json.dumps(baseline))
    monkeypatch.setattr(adapters, "ROOT", tmp_path)
    monkeypatch.setattr(vals_import, "build_expansion", lambda snapshot, curated: {"sources": [], "observations": []})
    html = '<table><tr>' + ''.join(f'<th>{x}</th>' for x in page["table_headers"]) + '</tr>'
    html += '<tr><td>1</td><td>Unverified model</td><td>99%</td><td>N/A</td><td>N/A</td></tr></table>'
    _, coverage = adapters.collect_and_parse("vals", Archive(tmp_path, {page["url"]: html.encode()}), "now", {})
    assert coverage["decisions"][0]["status"] == "unresolved_identity"
    assert coverage["counts"]["rows_seen"] == 1


def test_vals_accepts_display_columns_and_keeps_harness_identity(tmp_path, monkeypatch):
    from pipeline import vals_import

    baseline = json.loads((adapters.ROOT / "data/expansion/vals-all-source-snapshot-2026-10-18.json").read_text())
    page = next(p for p in baseline["pages"] if p["slug"] == "swebench")
    reviewed = next(r for r in baseline["rows"] if r["source_slug"] == page["slug"])
    baseline.update(pages=[page], rows=[reviewed])
    snapshot_path = tmp_path / "data/expansion/vals-all-source-snapshot-2026-10-18.json"
    snapshot_path.parent.mkdir(parents=True)
    snapshot_path.write_text(json.dumps(baseline))
    monkeypatch.setattr(adapters, "ROOT", tmp_path)
    monkeypatch.setattr(vals_import, "build_expansion", lambda snapshot, _: {"sources": [], "observations": snapshot["rows"]})
    headers = ["Rank", "Model", "Harness", "Score", "Cost / Test", "Tokens / Test", "Duration / Test"]
    html = '<table><tr>' + ''.join(f'<th>{header}</th>' for header in headers) + '</tr>'
    for harness in (reviewed["protocol_cells"]["Harness"], "Unreviewed harness"):
        html += (f'<tr><td>1</td><td><a href="{reviewed["model_page_href"]}">{reviewed["model_label"]}</a></td>'
                 f'<td>{harness}</td><td>72.50%</td><td>$2</td><td>10k</td><td>1m</td></tr>')
    html += '</table>'
    fragment, coverage = adapters.collect_and_parse("vals", Archive(tmp_path, {page["url"]: html.encode()}), "now", {})
    row, = fragment["observations"]
    assert row["value"] == 72.5
    assert row["protocol_cells"]["Duration / Test"] == "1m"
    assert coverage["table_headers"]["swebench"] == headers
    assert [decision["status"] for decision in coverage["decisions"]] == ["candidate_import", "unresolved_identity"]


@pytest.mark.parametrize("cost_header", ["Est. API cost", "Cost / 6 games", "Cost / 7 games"])
def test_vals_cua_preserves_reviewed_cost_header(tmp_path, monkeypatch, cost_header):
    from pipeline import vals_import

    path = "data/expansion/vals-all-source-snapshot-2026-10-18.json"
    baseline = json.loads((adapters.ROOT / path).read_text())
    page = next(p for p in baseline["pages"] if p["slug"] == "cua_bench")
    reviewed = next(r for r in baseline["rows"] if r["source_slug"] == page["slug"])
    baseline.update(pages=[page], rows=[reviewed])
    snapshot_path = tmp_path / path
    snapshot_path.parent.mkdir(parents=True)
    snapshot_path.write_text(json.dumps(baseline))
    monkeypatch.setattr(adapters, "ROOT", tmp_path)
    monkeypatch.setattr(vals_import, "build_expansion", lambda snapshot, _: {"sources": [], "observations": snapshot["rows"]})

    headers = ["Rank", "Model", "Accuracy", cost_header, "Time / action"]
    html = "<table><tr>" + "".join(f"<th>{header}</th>" for header in headers) + "</tr>"
    html += (f'<tr><td>1</td><th><a href="{reviewed["model_page_href"]}">{reviewed["model_label"]}</a></th>'
             '<td>19.17%</td><td>$1821.37*</td><td>32.09s</td></tr></table>')
    html += "<table><tr><th>Public game</th><th>Ladder</th></tr></table>"
    archive = Archive(tmp_path, {page["url"]: html.encode()})
    if cost_header == "Cost / 7 games":
        with pytest.raises(ValueError, match="contract drift"):
            adapters.collect_and_parse("vals", archive, "now", {})
        return

    fragment, coverage = adapters.collect_and_parse("vals", archive, "now", {})
    row, = fragment["observations"]
    assert row["observation_id"] == reviewed["observation_id"]
    assert row["value"] == 19.17
    assert row["protocol_cells"] == {cost_header: "$1821.37*", "Time / action": "32.09s"}
    assert coverage["table_headers"]["cua_bench"] == headers


def test_aa_html_flight_chunks_are_decoded_not_executed(tmp_path):
    from pipeline import aa_import as aa
    row = {"id": "fixture", "slug": "mistral-large-4", "gpqa": 0.5}
    payload = '0:{"currentModel":' + json.dumps(row) + ',"models":[' + json.dumps(row) + ']}'
    html = '<html><script>self.__next_f.push(' + json.dumps([1, payload]) + ')</script></html>'
    fragment, coverage = adapters.collect_and_parse("aa", Archive(tmp_path, {
        "https://artificialanalysis.ai/models/mistral-large-4": html.encode(),
    }), "now", aa._CANONICAL)
    assert coverage["counts"]["source_models"] == 1
    assert fragment["observations"]


def test_aa_initial_models_capture_keeps_exact_metric_provenance(tmp_path):
    from pipeline import aa_import as aa

    row = {"id": "aa-id", "slug": "mistral-large-4", "release": {"slug": "mistral-large-4"},
           "effort": {"slug": "high"}, "gpqa": 0.75, "intelligenceIndex": 42}
    frames = ['1:{"models":[{"name":"summary"}]}\n', '2:{"initialModels":', json.dumps([row]) + '}']
    html = ''.join(f'<script>self.__next_f.push({json.dumps([1, frame])});</script>' for frame in frames)
    fragment, coverage = adapters.collect_and_parse("aa", Archive(tmp_path, {
        "https://artificialanalysis.ai/models/mistral-large-4": html.encode(),
    }), "now", aa._CANONICAL)
    observation, = fragment["observations"]
    assert observation["benchmark_id"] == "aa_gpqa_diamond"
    assert observation["value"] == 75
    assert observation["locator"] == "initialModels[mistral-large-4].gpqa"
    assert coverage["source_array"] == "initialModels"
