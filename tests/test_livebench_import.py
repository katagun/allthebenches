import csv
import json
from copy import deepcopy
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

from pipeline.automation import assess
from pipeline.livebench_import import V2_RELEASE_URLS, build
from pipeline.merge_expansions import merge_fragments

ROOT = Path(__file__).resolve().parents[1]
CAPTURE = ROOT / "data/expansion/source-snapshots/livebench"
DECEMBER = CAPTURE / "2026-12-12"
OVERALL = CAPTURE / "2026-10-14-overall"


def dataset_before_staged_import(dataset):
    """Remove integrated LiveBench records to make importer coverage deterministic."""
    base = deepcopy(dataset)
    for path in (ROOT / "data/expansion/livebench.json", OVERALL / "candidate.json", DECEMBER / "candidate.json"):
        fragment = json.loads(path.read_text())
        for table, records in fragment.items():
            ids = {item["id"] for item in records}
            base[table] = [item for item in base[table] if item["id"] not in ids]
    return base


def test_livebench_import_preserves_releases_categories_and_known_effort():
    dataset = dataset_before_staged_import(json.loads((ROOT / "data/curated/dataset.json").read_text()))
    fragment, coverage = build(
        dataset,
        CAPTURE / "table_v1_2026_06_25.csv",
        CAPTURE / "table_2026_09_02.csv",
        CAPTURE / "categories_v1_2026_06_25.json",
        CAPTURE / "categories_v2_2026_09_02.json",
        CAPTURE / "breakdown_v2_2026_09_02.json",
        CAPTURE / "frontend_config.json",
    )
    mistral = [o for o in fragment["observations"] if o["setup"]["upstream_model_id"].startswith("mistral-large-4")]
    assert len(mistral) == 30
    wonder = [o for o in fragment["observations"] if o["setup"]["upstream_model_id"].startswith("muse-wonder-1.0")]
    assert len(wonder) == 30
    assert {o["configuration_id"] for o in wonder} == {"livebench_muse_wonder_max"}
    wonder_config = next(c for c in fragment["configurations"] if c["id"] == "livebench_muse_wonder_max")
    assert wonder_config["model_id"] == "muse_wonder"
    assert wonder_config["reasoning_label"] == "max"
    v2 = [o for o in mistral if o["setup"]["release_key"] == "2026-09-02"]
    assert len(v2) == 7
    assert {o["setup"]["reasoning_effort"] for o in mistral} == {"high"}
    assert {o["setup"]["display_date"] for o in v2} == {"2026-10-14"}
    assert {b["category"] for b in fragment["benchmarks"] if b["id"].startswith("livebench_v2_")} == {
        "design", "research", "browser", "coding", "long-horizon", "data analysis", "reasoning"
    }
    design = next(b for b in fragment["benchmarks"] if b["id"] == "livebench_v2_20260902_design_layout")
    assert "Documents (DOCX)" in design["subset"]
    assert coverage["snapshot"]["v2_key"] == "2026-09-02"
    assert coverage["snapshot"]["v2_display_date"] == "2026-10-14"
    assert coverage["counts"]["source_specific_configurations"] == len(fragment["configurations"])
    assert fragment["configurations"]
    assert coverage["counts"]["unresolved_configuration_cells"] == 0
    total = sum(section["numeric_cells"] for section in coverage["captures"])
    decided = sum(coverage["counts"][key] for key in (
        "candidate_observations", "duplicate_existing", "unresolved_alias_cells", "unresolved_configuration_cells"
    ))
    assert total == decided

    # Re-importing the exact same captured records against the merged dataset reuses
    # the existing observations and does not create a second set of candidates.
    merged = deepcopy(dataset)
    for table, records in fragment.items():
        existing_ids = {item["id"] for item in merged[table]}
        merged[table].extend(item for item in records if item["id"] not in existing_ids)
    repeated, repeated_coverage = build(
        merged,
        CAPTURE / "table_v1_2026_06_25.csv",
        CAPTURE / "table_2026_09_02.csv",
        CAPTURE / "categories_v1_2026_06_25.json",
        CAPTURE / "categories_v2_2026_09_02.json",
        CAPTURE / "breakdown_v2_2026_09_02.json",
        CAPTURE / "frontend_config.json",
    )
    assert repeated["observations"] == []
    assert repeated_coverage["counts"]["duplicate_existing"] == len(fragment["observations"])


def test_reviewed_livebench_overall_matches_source_replay_and_complete_suites():
    dataset = json.loads((ROOT / "data/curated/dataset.json").read_text())
    receipt = OVERALL / "overall-replay.json"
    receipts = json.loads(receipt.read_text())["rows"]
    series = "livebench_v2_20260902_overall_series"
    observations = {item["id"]: item for item in dataset["observations"]}
    published = {item["configuration_id"]: item for item in observations.values() if item.get("series_id") == series}
    assert set(published) == {row["configuration_id"] for row in receipts}
    source = next(item for item in dataset["sources"] if item["id"] == "livebench_v2_20260902_overall_replay")
    assert source["content_sha256"] == sha256(receipt.read_bytes()).hexdigest()

    for row in receipts:
        result = published[row["configuration_id"]]
        assert result["review_state"] == "reviewed"
        assert result["source_id"] == source["id"]
        assert result["setup"]["upstream_model_id"] == row["source_model"]
        assert Decimal(str(result["value"])) == Decimal(row["overall_as_displayed"])
        suites = [observations[obs_id] for obs_id in row["reviewed_category_observation_ids"]]
        assert len(suites) == 7
        assert all(item["configuration_id"] == result["configuration_id"] and item["review_state"] == "reviewed" for item in suites)
        suite_values = {
            item["benchmark_id"].removeprefix("livebench_v2_20260902_"): Decimal(str(item["value"])) for item in suites
        }
        assert suite_values == {name: Decimal(value) for name, value in row["suite_scores"].items()}
        assert (sum(suite_values.values()) / 7).quantize(Decimal("0.1")) == Decimal(row["overall_as_displayed"])


def test_december_livebench_exact_rows_and_replay(tmp_path):
    dataset = json.loads((ROOT / "data/curated/dataset.json").read_text())
    fragment = json.loads((DECEMBER / "candidate.json").read_text())
    report = json.loads((DECEMBER / "report.json").read_text())
    assert sha256((DECEMBER / "candidate.json").read_bytes()).hexdigest() == report["candidate_sha256"]
    assert report["conflicts"] == []
    assert len(fragment["observations"]) == 67
    published = {o["id"]: o for o in dataset["observations"]}
    configurations = {c["id"]: c for c in dataset["configurations"]}
    names = {m["id"]: m["name"] for m in dataset["models"]}
    sources = {s["id"]: s for s in dataset["sources"]}
    assert not set(report["excluded"]) & published.keys()
    for version, path, count in [
        ("v1", CAPTURE / "table_v1_2026_06_25.csv", 46), ("v2", DECEMBER / "table.csv", 21),
    ]:
        rows = {r["model"]: r for r in csv.DictReader(path.read_text().splitlines())}
        scores = [o for o in fragment["observations"] if o["benchmark_id"].startswith(f"livebench_{version}_")]
        assert len(scores) == count
        for score in scores:
            assert published[score["id"]] == dict(score, review_state="reviewed")
            assert sources[score["source_id"]]["content_sha256"] == sha256(path.read_bytes()).hexdigest()
            key = score["setup"]["upstream_model_id"]
            column = score["locator"].split("column=")[1].split(";")[0]
            assert float(rows[key][column]) == score["value"]
            config = configurations[score["configuration_id"]]
            if version == "v2":
                assert report["effort_metadata"][key] == {
                    "display_name": names[config["model_id"]], "effort": config["reasoning_label"]}
                assert score["series_id"] == score["benchmark_id"] + "_series_20261205"
                assert score["reported_at"] is None
            else:
                assert (config["model_id"], config["reasoning_label"]) == {
                    "gpt-5.2-codex": ("gpt52_codex", None), "muse-spark-1.1-xhigh": ("muse_spark11", "xhigh"),
                }[key]
    # Replay the reviewed identities against the same two tables. Breakdown
    # descriptions are unnecessary for deciding whether a score is a duplicate.
    metadata = tmp_path / "metadata.json"
    archived_frontend = json.loads((CAPTURE / "frontend_config.json").read_text())
    grok = archived_frontend["v2_models"]["grok-4.6"]
    metadata.write_text(json.dumps({"v2_models": {**report["effort_metadata"], "grok-4.6": grok}}))
    breakdown = tmp_path / "breakdown.json"
    breakdown.write_text("{}")
    repeated, coverage = build(
        dataset, CAPTURE / "table_v1_2026_06_25.csv", DECEMBER / "table.csv",
        CAPTURE / "categories_v1_2026_06_25.json", DECEMBER / "categories.json",
        breakdown, metadata, v2_urls=V2_RELEASE_URLS,
    )
    ids = {o["id"] for o in fragment["observations"]}
    assert not {o["id"] for o in repeated["observations"]} & ids
    assert ids <= {d.get("existing_observation_id") for d in coverage["decisions"]}

    assert repeated["sources"] == []
    assert [c["source_id"] for c in coverage["captures"]] == [
        "livebench_v1_20260625", "livebench_v2_20260902_capture_20261205",
    ]
    assert all(c["source_reused"] for c in coverage["captures"])
    previous = {"reasoning": 90.5, "data_analysis": 73.9}
    alternate = {d["column"]: d for d in coverage["decisions"] if d["status"] == "alternate_capture_review"}
    assert {column: d["previous_value"] for column, d in alternate.items()} == previous
    grok_scores = [o for o in repeated["observations"] if o["setup"]["upstream_model_id"] == "grok-4.6"]
    assert len(grok_scores) == 2
    for score in grok_scores:
        assert score["source_id"] == "livebench_v2_20260902_capture_20261205"
        assert score["series_id"] == score["benchmark_id"] + "_series_20261205"
        assert score["reported_at"] is None and not score.get("supersedes")
        assert "_snapshot_" in score["id"]
    # The normal live capture includes the breakdown. This fixture omits it, so
    # retain only the records whose provenance is independent of that input.
    proposal = {**repeated, "benchmarks": []}
    assert assess(proposal, dataset)["conflicts"] == []
    with_both_captures = merge_fragments(dataset, [proposal], reviewed=True)
    replay, _ = build(
        with_both_captures, CAPTURE / "table_v1_2026_06_25.csv", DECEMBER / "table.csv",
        CAPTURE / "categories_v1_2026_06_25.json", DECEMBER / "categories.json",
        breakdown, metadata, v2_urls=V2_RELEASE_URLS,
    )
    assert not [o for o in replay["observations"] if o["setup"]["upstream_model_id"] == "grok-4.6"]
