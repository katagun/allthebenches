import csv
import gzip
import json
from copy import deepcopy
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

from pipeline.livebench_import import V2_RELEASE_URLS, build, extract_frontend_models

ROOT = Path(__file__).resolve().parents[1]
CAPTURE = ROOT / "data/expansion/source-snapshots/livebench"
DECEMBER = CAPTURE / "2026-12-12"
REVISED = CAPTURE / "2026-12-13"
OVERALL = CAPTURE / "2026-10-14-overall"


def dataset_before_staged_import(dataset):
    """Remove integrated LiveBench records to make importer coverage deterministic."""
    base = deepcopy(dataset)
    for path in (ROOT / "data/expansion/livebench.json", OVERALL / "candidate.json", DECEMBER / "candidate.json",
                 REVISED / "candidate.json", CAPTURE.parent / "2026-12-26-followup/livebench/candidate.json",
                 CAPTURE.parent / "2026-12-26-discovery/livebench.json",
                 CAPTURE.parent / "2026-12-26-usage/livebench.json"):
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
    metadata.write_text(json.dumps({"v2_models": report["effort_metadata"]}))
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


def test_relocated_livebench_table_reuses_capture_without_overwriting_scores(tmp_path):
    from pipeline.automation import assess
    from pipeline.merge_expansions import merge_fragments

    dataset = json.loads((ROOT / "data/curated/dataset.json").read_text())
    source = "livebench_v2_20260902_capture_20261205"
    config = "livebench_grok46_xhigh"
    # Replay from the state before the two December observations were published.
    dataset["observations"] = [o for o in dataset["observations"]
                               if not (o["source_id"] == source and o["configuration_id"] == config)]
    dataset["external_mappings"] = [m for m in dataset["external_mappings"]
                                    if not (m["source_id"] == source and m["external_id"] == "grok-4.6")]
    bundle = json.loads((DECEMBER / "report.json").read_bytes())["effort_bundle_sha256"]
    script = gzip.decompress((ROOT / "data/automation/livebench/raw" / f"{bundle}.gz").read_bytes())
    assert sha256(script).hexdigest() == bundle
    frontend = extract_frontend_models(script.decode())
    assert frontend["grok-4.6"] == {"display_name": "Grok 4.6", "effort": "xhigh"}
    metadata = tmp_path / "metadata.json"
    metadata.write_text(json.dumps({"v2_models": frontend, "frontend_sha256": bundle,
                                    "source_url": "https://livebench.ai/static/js/main.cc7b26fc.js"}))
    paths = [CAPTURE / "table_v1_2026_06_25.csv", DECEMBER / "table.csv",
             CAPTURE / "categories_v1_2026_06_25.json", DECEMBER / "categories.json",
             CAPTURE / "breakdown_v2_2026_09_02.json", metadata]
    fragment, coverage = build(dataset, *paths, v2_urls=V2_RELEASE_URLS)
    assert [c["source_id"] for c in coverage["captures"]] == ["livebench_v1_20260625", source]
    assert not fragment["sources"] and not fragment["series"]
    assert not assess(fragment, dataset)["conflicts"]
    mapping, = fragment["external_mappings"]
    assert (mapping["external_id"], mapping["internal_model_id"], mapping["source_id"]) == ("grok-4.6", "grok46", source)
    scores = fragment["observations"]
    assert {o["benchmark_id"]: o["value"] for o in scores} == {
        "livebench_v2_20260902_reasoning": 91.2, "livebench_v2_20260902_data_analysis": 75.3,
    }
    for score in scores:
        assert score["configuration_id"] == config and score["source_id"] == source
        assert score["series_id"] == score["benchmark_id"] + "_series_20261205"
        assert not score.get("supersedes") and score["reported_at"] is None
    merged = merge_fragments(dataset, [fragment], reviewed=True)
    for _ in range(2):
        replay, review = build(merged, *paths, v2_urls=V2_RELEASE_URLS)
        assert not replay["observations"]
        assert {o["id"] for o in scores} <= {d["existing_observation_id"] for d in review["decisions"]}
        merged["observations"].reverse()


def test_grok_capture_receipts_match_both_tables_and_published_series():
    dataset = json.loads((ROOT / "data/curated/dataset.json").read_bytes())
    scores = {o["id"]: o for o in dataset["observations"]}
    sources = {s["id"]: s for s in dataset["sources"]}
    candidate = (REVISED / "candidate.json").read_bytes()
    review = json.loads((REVISED / "report.json").read_bytes())
    assert sha256(candidate).hexdigest() == review["candidate_sha256"]
    assert len(review["receipts"]) == 4
    for observation in json.loads(candidate)["observations"]:
        assert scores[observation["id"]] == dict(observation, review_state="reviewed")

    def archived(digest):
        payload = gzip.decompress((ROOT / "data/automation/livebench/raw" / f"{digest}.gz").read_bytes())
        assert sha256(payload).hexdigest() == digest
        return payload.decode("utf-8-sig")

    for receipt in review["receipts"]:
        score = scores[receipt["observation_id"]]
        assert score["source_id"] == receipt["source_id"]
        assert score["review_state"] == "reviewed" and not score.get("supersedes")
        assert sources[score["source_id"]]["content_sha256"] == receipt["csv_sha256"]
        rows = list(csv.DictReader(archived(receipt["csv_sha256"]).splitlines()))
        row = rows[receipt["csv_line"] - 2]
        assert row["model"] == score["setup"]["upstream_model_id"] == "grok-4.6"
        assert row[receipt["column"]] == receipt["raw"]
        assert score["value"] == float(receipt["raw"])
        assert score["configuration_id"] == "livebench_grok46_xhigh"
        assert score["setup"]["effort_metadata_sha256"] == receipt["frontend_sha256"]
        metadata = archived(receipt["frontend_sha256"])
        assert extract_frontend_models(metadata)["grok-4.6"] == {"display_name": "Grok 4.6", "effort": "xhigh"}
        assert '"grok-4.6":{' + receipt["model_metadata"] + '}' in metadata
        assert 'organization:"xAI"' in receipt["model_metadata"]
        breakdown = json.loads(archived(receipt["breakdown_sha256"]))
        assert breakdown[score["setup"]["category"]]["models"]["grok-4.6"]["scores"] == receipt["breakdown"]


def test_december_16_livebench_checkpoint_identity_and_suite_values():
    import pytest

    from pipeline.livebench_import import DECEMBER_URLS, december_identities, validate_december

    directory = CAPTURE.parent / "2026-12-26-followup/livebench"
    captures = json.loads((directory / "captures.json").read_text())

    def read(url):
        digest = captures[url]["sha256"]
        data = gzip.decompress((directory / "raw" / f"{digest}.gz").read_bytes())
        assert sha256(data).hexdigest() == digest
        return data.decode()

    bundle = read(next(url for url in captures if url.endswith(".js")))
    identities = december_identities(bundle)
    rows = list(csv.DictReader(read(DECEMBER_URLS[0]).splitlines()))
    categories, breakdown = (json.loads(read(url)) for url in DECEMBER_URLS[1:])
    validate_december(rows, categories, breakdown, identities)
    assert len(identities) == len(rows) == 37
    assert identities["nemotron-super-vl-3.5"]["model_id"] != identities["nemotron-super-vl-3.5-nvfp4"]["model_id"]
    with pytest.raises(ValueError, match="checkpoint or effort"):
        december_identities(bundle.replace("NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4", "wrong-precision"))
    with pytest.raises(ValueError, match="Duplicate model"):
        validate_december(rows + rows[:1], categories, breakdown, identities)
    with pytest.raises(ValueError, match="category mapping"):
        validate_december(rows, {**categories, "Coding": ["browser"]}, breakdown, identities)

    dataset = json.loads((ROOT / "data/curated/dataset.json").read_text())
    configs = {c["id"]: c for c in dataset["configurations"]}
    expected = {(r["model"], col): float(score) for r in rows for col, score in r.items() if col != "model"}
    for report in dataset["observations"]:
        if report["source_id"] != "livebench_v2_20261216":
            continue
        key = report["setup"]["upstream_model_id"]
        config = configs[report["configuration_id"]]
        assert config["model_id"] == identities[key]["model_id"]
        assert config["reasoning_label"].lower() == identities[key]["effort"]
        assert report["unit"] == "%" and report["review_state"] == "reviewed"
        assert report["reported_at"] is None
        assert report["value"] == expected.pop((key, report["benchmark_id"].removeprefix("livebench_v2_20261216_")))
    assert not expected
