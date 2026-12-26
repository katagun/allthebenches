import json
import shutil
import sys
import types
from copy import deepcopy
from pathlib import Path

import pytest

from pipeline import arena_import
from pipeline.automation import digest, run, write_json

ROOT = Path(__file__).resolve().parents[1]


def dataset_before_staged_import(dataset, fragment_name):
    """Remove this importer’s integrated records to create a stable pre-import base."""
    base = deepcopy(dataset)
    fragment = json.loads((ROOT / f"data/expansion/{fragment_name}.json").read_text())
    for table, records in fragment.items():
        ids = {item["id"] for item in records}
        base[table] = [item for item in base[table] if item["id"] not in ids]
    # Later Arena snapshots can reuse configurations created by the staged import.
    configuration_ids = {item["id"] for item in base["configurations"]}
    base["observations"] = [
        item for item in base["observations"] if item["configuration_id"] in configuration_ids
    ]
    return base


def test_arena_import_pins_revision_and_keeps_explicit_effort():
    assert arena_import.REVISION == "0ebb411abf001fa30ad48fc7e49c5cd5891d5f8a"
    assert arena_import.parse_label("GPT-6 Astra (Max)") == ("GPT-6 Astra", "max")
    assert arena_import.parse_label("GPT-6 Astra") == ("GPT-6 Astra", "unknown")
    assert arena_import.parse_label("GPT-6 Astra (Future)") == ("GPT-6 Astra (Future)", "unknown")


def test_arena_import_accounts_duplicate_and_new_exact_configuration(monkeypatch, tmp_path):
    integrated = json.loads((ROOT / "data/curated/dataset.json").read_text())
    dataset = dataset_before_staged_import(integrated, "arena-hf")
    # Make this fixture's reviewed source identity explicit. Generic equal-effort
    # configurations from other evaluators must not establish source identity.
    prior = next(o for o in dataset["observations"]
                 if o["id"] == "arena_gpt6_astra_max_text_overall_20261015")
    prior["setup"].update(upstream_model_id="GPT-6 Astra (Max)", reasoning_effort="max")
    rows = [
        {"model_name": "GPT-6 Astra (Max)", "organization": "openai", "license": "Proprietary",
         "rating": 1500.5, "rating_lower": 1498.0, "rating_upper": 1503.0, "variance": 1.5,
         "vote_count": 1234, "rank": 1, "category": "overall", "leaderboard_publish_date": "2026-10-15"},
        {"model_name": "GPT-6 Astra (High)", "organization": "openai", "license": "Proprietary",
         "rating": 1490.5, "rating_lower": 1488.0, "rating_upper": 1493.0, "variance": 1.5,
         "vote_count": 567, "rank": 2, "category": "overall", "leaderboard_publish_date": "2026-10-15"},
        {"model_name": "Uncatalogued Model (High)", "organization": "unknown", "license": "unknown",
         "rating": 1400.0, "rating_lower": 1390.0, "rating_upper": 1410.0, "variance": 2.0,
         "vote_count": 10, "rank": 3, "category": "overall", "leaderboard_publish_date": "2026-10-15"},
        {"model_name": "Claude Opus 5.5 (High)", "organization": "anthropic", "license": "Proprietary",
         "rating": 1475.0, "rating_lower": 1470.0, "rating_upper": 1480.0, "variance": 1.0,
         "vote_count": 42, "rank": 4, "category": "overall", "leaderboard_publish_date": "2026-10-15"},
    ]
    path = tmp_path / "text/latest-00000-of-00001.parquet"
    path.parent.mkdir()
    path.write_bytes(b"fixture")
    fake_parquet = types.ModuleType("pyarrow.parquet")
    fake_parquet.read_table = lambda _: types.SimpleNamespace(to_pylist=lambda: rows)
    fake_pyarrow = types.ModuleType("pyarrow")
    fake_pyarrow.parquet = fake_parquet
    monkeypatch.setitem(sys.modules, "pyarrow", fake_pyarrow)
    monkeypatch.setitem(sys.modules, "pyarrow.parquet", fake_parquet)
    manifest = [{"path": "text/latest-00000-of-00001.parquet", "sha256": arena_import.sha256(path),
                 "lfs": {"oid": arena_import.sha256(path)}}]
    fragment, coverage = arena_import.build(dataset, {"text": path}, manifest)
    assert len(fragment["observations"]) == 3
    imported = next(o for o in fragment["observations"] if o["configuration_id"] == "arena_hf_gpt6_astra_high")
    assert imported["configuration_id"] == "arena_hf_gpt6_astra_high"
    assert imported["setup"]["reasoning_effort"] == "high"
    assert imported["uncertainty"]["lower_bound"] == 1488.0
    assert imported["setup"]["source_count"] == 567
    assert {d["status"] for d in coverage["decisions"]} == {"preserved_alternate_source_snapshot"}
    assert coverage["status_counts_by_partition"]["text"]["candidate_import"] == 2
    assert coverage["status_counts_by_partition"]["text"]["unresolved_alias"] == 1
    preserved = next(d for d in coverage["decisions"] if d["status"] == "preserved_alternate_source_snapshot")
    assert preserved["same_value"] is False
    assert preserved["source_value"] == 1500.5
    assert coverage["denominators"]["scored_records"] == 4
    assert any(c["id"] == "arena_hf_claude_opus55_high" for c in fragment["configurations"])
    assert any(o["configuration_id"] == "arena_hf_claude_opus55_high" for o in fragment["observations"])


    rows.append({**rows[1], "vote_count": 999, "rating": 1500.0})
    for _ in range(2):
        rows.reverse()
        filtered, audit = arena_import.build(dataset, {"text": path}, manifest)
        assert len(filtered["observations"]) == 2
        assert not any(o["configuration_id"] == "arena_hf_gpt6_astra_high" for o in filtered["observations"])
        held = [d for d in audit["decisions"] if d["status"] == "ambiguous_source_rows"]
        assert {d["source_count"] for d in held} == {567, 999}


def test_arena_snapshot_reuse_requires_exact_date_and_ips_metrics_keep_signed_direction():
    assert arena_import.category_name("text", "overall", "2026-10-14") == "arena_hf_text_overall_20261014"
    assert arena_import.category_name("text", "overall", "2026-10-15") == "arena_text_overall_bt_20261015"
    staged = json.loads((ROOT / "data/expansion/arena-hf.json").read_text())
    agent_benchmarks = {b["id"]: b for b in staged["benchmarks"] if b["id"].startswith("arena_hf_agent_")}
    assert agent_benchmarks
    assert {b["direction"] for b in agent_benchmarks.values()} == {"higher"}
    hallucination = next(b for b in agent_benchmarks.values() if "tool_hallucination" in b["id"])
    obs = next(o for o in staged["observations"] if o["benchmark_id"] == hallucination["id"])
    assert obs["value"] == obs["setup"]["source_value"]
    assert obs["unit"] == "IPS score"
    assert obs["uncertainty"]["confidence_level"] == 95
    model_lookup, _ = arena_import.indexes(json.loads((ROOT / "data/curated/dataset.json").read_text()))
    assert arena_import.resolve_source_model("Qwen3.8-Max", model_lookup)[2] == "qwen38_max"
    assert arena_import.resolve_source_model("Qwen 3.8 27B", model_lookup)[2] == "qwen38_27b"
    dated = arena_import.resolve_source_model("Claude 3.5 Sonnet 20240620", model_lookup)
    assert dated[2] == "claude35_sonnet_june"
    deepseek = arena_import.resolve_source_model("DeepSeek-V4-Pro (High, 20260813)", model_lookup)
    assert deepseek[2:3] == ("deepseek_v4_pro_0813",)
    assert deepseek[1] == "high"
    assert arena_import.resolve_source_model("deepseek-r1-0528", model_lookup)[2] is None
    assert arena_import.resolve_source_model("GLM-5.2 (Max)", model_lookup)[2] is None


def test_same_bytes_reuse_a_partial_publication_and_changed_bytes_split_series(monkeypatch, tmp_path):
    rows = [
        {"model_name": f"Model ({effort})", "category": "overall", "leaderboard_publish_date": "2026-11-22",
         "rating": 1200, "rating_lower": 1190, "rating_upper": 1210, "vote_count": 100, "rank": rank}
        for rank, effort in enumerate(("High", "Medium"), start=1)
    ]
    parquet = types.SimpleNamespace(read_table=lambda _: types.SimpleNamespace(to_pylist=lambda: rows))
    monkeypatch.setitem(sys.modules, "pyarrow", types.SimpleNamespace(parquet=parquet))
    monkeypatch.setitem(sys.modules, "pyarrow.parquet", parquet)
    dataset = {
        "models": [{"id": "model", "name": "Model"}], "configurations": [], "sources": [],
        "series": [], "benchmarks": [], "observations": [], "external_mappings": [],
    }
    files = {"text": tmp_path / "text-capture"}
    old_revision, new_revision = "a" * 40, "b" * 40
    entry = {"path": "text/latest-original.parquet", "sha256": "1" * 64,
             "retrieved_at": "2026-11-23T12:00:00Z"}
    original, _ = arena_import.build(dataset, files, [entry], revision=old_revision)
    source, = original["sources"]
    evaluation, = original["series"]
    assert source["id"] == "arena_hf_text_aaaaaaaaaaaa"
    assert evaluation["id"].endswith("_aaaaaaaaaaaa")
    assert source["retrieved_at"] == entry["retrieved_at"]
    high, medium = original["observations"]
    for name, records in original.items():
        dataset[name] = records if name != "observations" else [high | {"review_state": "reviewed"}]
    # A later revision has the same bytes, but uses a different name for the latest file.
    matching = entry | {"path": "text/latest-renamed.parquet", "retrieved_at": "2026-12-04T11:00:00Z"}
    replay, report = arena_import.build(dataset, files, [matching], revision=new_revision)
    assert replay["observations"] == [medium]
    assert replay["series"] == replay["sources"] == replay["external_mappings"] == []
    assert report["counts"]["duplicate_identical"] == 1
    assert report["partitions"][0]["source_reused"] is True

    # Different bytes with a changed count are evidence for a separate series on the same benchmark/date.
    rows[0]["vote_count"] = 101
    changed, report = arena_import.build(dataset, files, [entry | {"sha256": "2" * 64}], revision=new_revision)
    new_source, = changed["sources"]
    new_series, = changed["series"]
    assert new_source["id"] == "arena_hf_text_bbbbbbbbbbbb"
    assert new_series["id"] != evaluation["id"]
    assert new_series["benchmark_id"] == evaluation["benchmark_id"]
    assert {row["series_id"] for row in changed["observations"]} == {new_series["id"]}
    assert {row["source_id"] for row in changed["external_mappings"]} == {new_source["id"]}
    assert {row["id"] for row in changed["external_mappings"]}.isdisjoint(
        row["id"] for row in original["external_mappings"]
    )
    assert report["counts"]["preserved_alternate_source_snapshot"] == 1
    with pytest.raises(ValueError, match="immutable partition has a different checksum"):
        arena_import.build(dataset, files, [entry | {"sha256": "2" * 64}], revision=old_revision)


def test_replay_47_archive_against_the_published_catalog(tmp_path):
    pytest.importorskip("pyarrow.parquet")
    promoted = ROOT / "data/expansion/source-snapshots/arena"
    archive = promoted / "2026-11-19-to-12-03"
    output = tmp_path / "arena"
    shutil.copytree(archive / "raw", output / "raw")
    shutil.copyfile(archive / "captures.json", output / "captures.json")
    catalog = ROOT / "data/curated/dataset.json"
    current = json.loads(catalog.read_bytes())
    report = run("arena", output, catalog, offline=True)
    new = json.loads((output / "candidate.json").read_bytes())
    assert report["conflicts"] == []
    assert new["sources"] == []
    # Newly cataloged releases may make a previously empty archived benchmark
    # eligible for staging. Those candidates must still reuse the archived sources.
    def series_identity(row):
        return row["benchmark_id"], row.get("protocol"), row.get("protocol_version")

    assert {series_identity(row) for row in new["series"]}.isdisjoint(
        series_identity(row) for row in current["series"]
    )
    assert {row["id"] for row in new["series"]} <= {row["series_id"] for row in new["observations"]}
    assert report["coverage"]["revision"] == "c1520cf6165cc53004f972f7907790bb8d0d832e"
    assert all(row["source_reused"] for row in report["coverage"]["partitions"])
    assert next(row for row in report["coverage"]["partitions"] if row["partition"] == "agent_bash_recovery_steps")[
        "source_id"
    ] == "arena_hf_agent_bash_recovery_steps_20261018"
    duplicates = {row["existing_observation_id"] for row in report["coverage"]["decisions"]
                  if row["status"] == "duplicate_identical"}
    for name in ("2026-11-22-text-overall", "2026-11-19-to-12-03"):
        promoted_rows = json.loads((promoted / name / "candidate.json").read_bytes())["observations"]
        assert {row["id"] for row in promoted_rows} <= duplicates

    published_cells = {(row["configuration_id"], row["benchmark_id"], row["series_id"], row["source_id"])
                       for row in current["observations"] if row["evaluator"] == "Arena"}
    assert published_cells.isdisjoint(
        (row["configuration_id"], row["benchmark_id"], row["series_id"], row["source_id"])
        for row in new["observations"]
    )
    snapshot = [(output / name).read_bytes() for name in ("candidate.json", "report.json")]
    run("arena", output, catalog, offline=True)
    assert [(output / name).read_bytes() for name in ("candidate.json", "report.json")] == snapshot


def test_arena_review_scope_replays_without_expanding_the_batch(tmp_path, monkeypatch):
    pytest.importorskip("pyarrow.parquet")
    archive = ROOT / "data/expansion/source-snapshots/arena/2026-11-19-to-12-03"
    output = tmp_path / "arena"
    shutil.copytree(archive / "raw", output / "raw")
    shutil.copyfile(archive / "captures.json", output / "captures.json")
    catalog = ROOT / "data/curated/dataset.json"
    full_report = run("arena", output, catalog, offline=True)
    full = json.loads((output / "candidate.json").read_bytes())
    selected = full["observations"][0]
    published = next(row["existing_observation_id"] for row in full_report["coverage"]["decisions"]
                     if row["status"] == "duplicate_identical")
    scope_path = output / "scope.json"
    scope = {"revision": full_report["coverage"]["revision"], "observation_ids": [selected["id"], published]}
    write_json(scope_path, scope)

    def reject_download(*args):
        pytest.fail("Scoped collection must use the archived Arena revision")

    monkeypatch.setattr("pipeline.automation.Archive._download", reject_download)
    report = run("arena", output, catalog)
    candidate_path = output / "candidate.json"
    scoped = json.loads(candidate_path.read_bytes())
    assert scoped["observations"] == [selected]
    assert {row["id"] for row in scoped["configurations"]} <= {selected["configuration_id"]}
    assert {row["id"] for row in scoped["benchmarks"]} <= {selected["benchmark_id"]}
    assert {row["id"] for row in scoped["series"]} <= {selected["series_id"]}
    assert {row["id"] for row in scoped["sources"]} <= {selected["source_id"]}
    assert {row["external_id"] for row in scoped["external_mappings"]} <= {selected["setup"]["upstream_model_id"]}
    assert report["conflicts"] == []
    assert report["coverage"] == full_report["coverage"]
    assert report["review_scope"] == {
        "revision": scope["revision"], "scope_sha256": digest(scope_path.read_bytes()),
        "observation_ids_in_scope": 2, "already_published_in_scope": 1,
        "candidates_outside_scope": len(full["observations"]) - 1,
    }

    snapshot = candidate_path.read_bytes()
    assert run("arena", output, catalog, offline=True) == report
    assert candidate_path.read_bytes() == snapshot

    write_json(scope_path, scope | {"revision": "f" * 40})
    with pytest.raises(ValueError, match="does not match the archived revision"):
        run("arena", output, catalog)
    write_json(scope_path, scope | {"observation_ids": [selected["id"], "missing"]})
    with pytest.raises(ValueError, match="unreproduced observation IDs: missing"):
        run("arena", output, catalog)
    assert candidate_path.read_bytes() == snapshot


def test_december_arena_queue_and_release_identity():
    import hashlib
    import json
    from pathlib import Path

    folder = Path("data/expansion/source-snapshots/2026-12-26-followup/arena")
    proposal = (folder / "candidate.json").read_bytes()
    assert hashlib.sha256(proposal).hexdigest() == json.loads((folder / "report.json").read_text())["candidate_sha256"]
    receipt = json.loads((folder / "review.json").read_text())
    data = json.loads(Path("data/curated/dataset.json").read_text())
    configs = {c["id"]: c["model_id"] for c in data["configurations"]}
    published = {o["id"]: o for o in data["observations"]}
    rows = json.loads(proposal)["observations"]
    assert len(rows) == receipt["original"] + receipt["added"] == 4394
    for row in rows:
        assert published[row["id"]] == dict(row, review_state="reviewed")
        setup = row["setup"]
        assert receipt["identities"][setup["upstream_model_id"]] == [
            configs[row["configuration_id"]], setup["reasoning_effort"], setup["organization"]]
    for row in published.values():
        if row.get("evaluator") == "Arena" and row["setup"].get("upstream_model_id", "").lower() == "qwen3-30b-a3b":
            assert configs[row["configuration_id"]] == "qwen3_30b_a3b"
