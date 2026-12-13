"""Check the December Arena publication against its original, pinned records."""

from collections import Counter
import csv
import gzip
import hashlib
import io
import json
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[1] / "data"
ARENA = DATA / "expansion/source-snapshots/arena"
ORIGINAL = ARENA / "2026-12-04-review"
REFRESH = ARENA / "2026-12-13-review"


def read_csv(path):
    with path.open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


@pytest.mark.parametrize("review,batches", [
    (ORIGINAL, [("pinned", 682), ("additional", 561)]),
    (REFRESH, [(".", 308)]),
])
def test_december_arena_publication(review, batches):
    dataset = json.loads((DATA / "curated/dataset.json").read_bytes())
    catalog = {key: {r["id"]: r for r in dataset[key]} for key in (
        "observations", "configurations", "sources", "external_mappings", "models"
    )}
    expected = {}
    cells = set()
    for batch, count in batches:
        payload = (review / batch / "candidate.json").read_bytes()
        report = json.loads((review / batch / "report.json").read_bytes())
        assert hashlib.sha256(payload).hexdigest() == report["candidate_sha256"]
        assert not report["conflicts"]
        scores = json.loads(payload)["observations"]
        assert len(scores) == count
        for score in scores:
            published = catalog["observations"][score["id"]]
            assert published == dict(score, review_state="reviewed")
            expected[score["id"]] = published
            cells.add((score["configuration_id"], score["benchmark_id"]))
    receipts = read_csv(review / "rows.csv")
    assert {r["observation_id"] for r in receipts} == set(expected)
    assert len(expected) == len(cells) == len(receipts) == sum(n for _, n in batches)
    identities = {r["arena_label"]: r for r in read_csv(ORIGINAL / "identities.csv")}
    labels = {o["setup"]["upstream_model_id"] for o in expected.values()}
    if review == ORIGINAL:
        assert labels == identities.keys()
    else:
        assert len(labels) == 41 and labels <= identities.keys()
    labs = {"thinky": "thinking_machines", "google": "google_deepmind", "alibaba": "qwen"}
    for row in receipts:
        score = expected[row["observation_id"]]
        setup = score["setup"]
        if review == REFRESH:
            prior = catalog["observations"][row["prior_identity_observation_id"]]
            assert prior["review_state"] == "reviewed" and prior["evaluator"] == "Arena"
            assert prior["reported_at"] < score["reported_at"]
            assert prior["configuration_id"] == score["configuration_id"]
            for field in ("upstream_model_id", "organization", "reasoning_effort"):
                assert prior["setup"][field] == setup[field]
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


@pytest.mark.parametrize("review", [ORIGINAL, REFRESH])
def test_december_arena_parquet_rows(review):
    parquet = pytest.importorskip("pyarrow.parquet")
    partitions = json.loads((review / "partitions.json").read_bytes())
    rows = {}
    occurrences = Counter()
    for source, info in partitions.items():
        raw = DATA / "automation/arena/raw" / (info["sha256"] + ".gz")
        payload = gzip.decompress(raw.read_bytes())
        assert hashlib.sha256(payload).hexdigest() == info["sha256"]
        rows[source] = parquet.read_table(io.BytesIO(payload)).to_pylist()
        occurrences.update((source, r["model_name"], r["category"], str(r["leaderboard_publish_date"])) for r in rows[source])
    dataset = json.loads((DATA / "curated/dataset.json").read_bytes())
    published = {o["id"]: o for o in dataset["observations"]}
    sources = {s["id"]: s for s in dataset["sources"]}
    seen = set()
    for receipt in read_csv(review / "rows.csv"):
        source = receipt["source_id"]
        info = partitions[source]
        assert sources[source]["content_sha256"] == info["sha256"]
        assert sources[source]["url"].endswith(f"/{info['revision']}/{info['path']}")
        row = rows[source][int(receipt["parquet_row_zero_based"])]
        score = published[receipt["observation_id"]]
        setup = score["setup"]
        date = str(row["leaderboard_publish_date"])
        key = (source, row["model_name"], row["category"], date)
        assert occurrences[key] == 1 and key not in seen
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
        assert row.get("variance") == setup.get("source_variance")
        assert row.get("session_count") == setup.get("session_count")
        assert row[metric] == score["value"] == setup["source_value"]
        assert row[low] == score["uncertainty"]["lower_bound"]
        assert row[high] == score["uncertainty"]["upper_bound"]
        assert row[count] == setup["source_count"] and row["rank"] == setup["rank"]
