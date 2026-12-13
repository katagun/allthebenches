"""Check the December Arena publication against its original, pinned records."""

import csv
import gzip
import hashlib
import io
import json
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[1] / "data"
REVIEW = DATA / "expansion/source-snapshots/arena/2026-12-04-review"


def read_csv(name):
    with (REVIEW / name).open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


def test_december_arena_publication():
    dataset = json.loads((DATA / "curated/dataset.json").read_bytes())
    catalog = {key: {r["id"]: r for r in dataset[key]} for key in (
        "observations", "configurations", "sources", "external_mappings", "models"
    )}
    expected = {}
    cells = set()
    for batch, count in (("pinned", 682), ("additional", 561)):
        payload = (REVIEW / batch / "candidate.json").read_bytes()
        report = json.loads((REVIEW / batch / "report.json").read_bytes())
        assert hashlib.sha256(payload).hexdigest() == report["candidate_sha256"]
        assert not report["conflicts"]
        scores = json.loads(payload)["observations"]
        assert len(scores) == count
        for score in scores:
            published = catalog["observations"][score["id"]]
            assert published == dict(score, review_state="reviewed")
            expected[score["id"]] = published
            cells.add((score["configuration_id"], score["benchmark_id"]))
    receipts = read_csv("rows.csv")
    assert {r["observation_id"] for r in receipts} == set(expected)
    assert len(expected) == len(cells) == len(receipts) == 1243
    identities = {r["arena_label"]: r for r in read_csv("identities.csv")}
    assert {o["setup"]["upstream_model_id"] for o in expected.values()} == identities.keys()
    labs = {"thinky": "thinking_machines", "google": "google_deepmind", "alibaba": "qwen"}
    for row in receipts:
        score = expected[row["observation_id"]]
        setup = score["setup"]
        identity = identities[setup["upstream_model_id"]]
        config = catalog["configurations"][score["configuration_id"]]
        model = catalog["models"][config["model_id"]]
        mapping = catalog["external_mappings"][row["mapping_id"]]
        assert mapping["source_id"] == score["source_id"] == row["source_id"]
        assert mapping["status"] == "reviewed"
        assert mapping["external_id"] == identity["arena_label"]
        assert mapping["internal_model_id"] == identity["model_id"] == model["id"]
        assert (model["release_date"] or "") <= score["reported_at"][:10]
        org = identity["organization"]
        assert org == setup["organization"] and labs.get(org, org) in model["lab_ids"]
        assert identity["effort"] == setup["reasoning_effort"] == (config["reasoning_label"] or "unknown").lower()
        if identity["effort"] == "unknown":
            assert config["mode"] == "unknown"


def test_december_arena_parquet_rows():
    parquet = pytest.importorskip("pyarrow.parquet")
    partitions = json.loads((REVIEW / "partitions.json").read_bytes())
    rows = {}
    for source, info in partitions.items():
        raw = DATA / "automation/arena/raw" / (info["sha256"] + ".gz")
        payload = gzip.decompress(raw.read_bytes())
        assert hashlib.sha256(payload).hexdigest() == info["sha256"]
        rows[source] = parquet.read_table(io.BytesIO(payload)).to_pylist()
    dataset = json.loads((DATA / "curated/dataset.json").read_bytes())
    published = {o["id"]: o for o in dataset["observations"]}
    sources = {s["id"]: s for s in dataset["sources"]}
    seen = set()
    for receipt in read_csv("rows.csv"):
        source = receipt["source_id"]
        info = partitions[source]
        assert sources[source]["content_sha256"] == info["sha256"]
        assert sources[source]["url"].endswith(f"/{info['revision']}/{info['path']}")
        row = rows[source][int(receipt["parquet_row_zero_based"])]
        score = published[receipt["observation_id"]]
        setup = score["setup"]
        date = str(row["leaderboard_publish_date"])
        key = (source, row["model_name"], row["category"], date)
        assert key not in seen
        seen.add(key)
        assert row["model_name"] == setup["upstream_model_id"]
        assert row["organization"] == setup["organization"]
        assert row["category"] == setup["category"] and date == score["reported_at"][:10]
        if info["path"].startswith("agent"):
            metric, low, high, count = "score", "score_ci_lower", "score_ci_upper", "observation_count"
            assert score["unit"] == "IPS score"
        else:
            metric, low, high, count = "rating", "rating_lower", "rating_upper", "vote_count"
            assert score["unit"] == "Arena rating points"
        assert row[metric] == score["value"] == setup["source_value"]
        assert row[low] == score["uncertainty"]["lower_bound"]
        assert row[high] == score["uncertainty"]["upper_bound"]
        assert row[count] == setup["source_count"] and row["rank"] == setup["rank"]
