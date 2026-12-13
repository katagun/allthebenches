import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import pytest

from pipeline import aa_import as aa

SNAPSHOT = Path(__file__).resolve().parents[1] / "data/expansion/source-snapshots/aa/2026-12-12"


def test_december_aa_review_matches_pinned_chart_rows():
    raw = (SNAPSHOT / "candidate.json").read_bytes()
    fragment = json.loads(raw)
    report = json.loads((SNAPSHOT / "report.json").read_text())
    assert sha256(raw).hexdigest() == report["candidate_sha256"]
    assert not report["conflicts"]
    assert report["upstream_observations"] == 209 == (
        report["already_published"] + len(report["held"]) + len(fragment["observations"]))
    assert Counter(report["held"].values()) == {"release_date": 44, "under_review": 4, "revised": 4}
    source, = fragment["sources"]
    assert source["content_sha256"] == report["capture_sha256"]
    assert source in aa._CANONICAL["sources"]
    chart = {row["id"]: row for row in json.loads((SNAPSHOT / "initialModels.json").read_text())}
    models = {m["id"]: m for m in aa._CANONICAL["models"]}
    configs = {c["id"]: c for c in aa._CANONICAL["configurations"]}
    published = {o["id"]: o for o in aa._CANONICAL["observations"]}
    series = {s["id"]: s for s in aa._CANONICAL["series"]}
    creators = {"google": "google_deepmind", "kimi": "moonshot", "aws": "amazon",
                "thinking-machines": "thinking_machines", "alibaba": "qwen"}
    fields = {bid: (field, scale) for field, bid, scale, _ in aa.FIELD_MAP}
    comparable = Counter()
    assert len(fragment["observations"]) == 114
    for record in fragment["observations"]:
        assert published[record["id"]] == dict(record, review_state="reviewed")
        assert record["source_id"] == source["id"]
        setup = record["setup"]
        row = chart[setup["aa_model_id"]]
        config = configs[record["configuration_id"]]
        model = models[config["model_id"]]
        creator = row["creator"]["slug"]
        assert creators.get(creator, creator) in model["lab_ids"]
        assert aa._slugify(model["name"]) == row["release"]["slug"] == setup["aa_release_slug"]
        assert row["releaseDate"] == model["release_date"] == setup["aa_release_date"]
        assert config["reasoning_label"] == row.get("effort", {}).get("slug") == setup["aa_effort_slug"]
        assert row.get("suffix") == setup["aa_suffix"]
        bid = record["benchmark_id"]
        omni = bid.startswith("aa_omniscience_")
        field, scale = fields[bid.removesuffix("_v11") if omni else bid]
        assert record["locator"] == f"initialModels[{row['slug']}].{field}"
        assert record["value"] == row[field] * scale
        protocol = series[record["series_id"]]
        assert protocol["benchmark_id"] == bid
        if not omni:
            assert protocol["comparability_status"] == "unknown"
            continue
        assert protocol["comparability_status"] == "comparable"
        assert bid.endswith("_v11") and protocol["protocol_version"] == "v1.1"
        comparable[bid] += 1
        correct = row["omniscienceAccuracy"] * 3000
        wrong = row["omniscienceHallucinationRate"] * (3000 - correct)
        assert correct == pytest.approx(round(correct))
        assert wrong == pytest.approx(round(wrong))
        assert row["omniscience"] == pytest.approx((correct - wrong) / 30)
    assert comparable == {metric + "_v11": 12 for metric in aa.OMNISCIENCE_V11}


def test_chart_replay_leaves_only_the_unresolved_rows():
    rows = json.loads((SNAPSHOT / "initialModels.json").read_text())
    report = json.loads((SNAPSHOT / "report.json").read_text())
    chart = b'AA-Omniscience v1.1 ' + json.dumps(rows).encode()
    proposal = aa.build_fragment(rows, chart, "2026-12-12T07:28:35Z", model_array="initialModels")
    assert len(proposal["observations"]) == len(report["held"])
    existing = {o["id"] for o in aa._CANONICAL["observations"]}
    assert {o["id"] for o in proposal["observations"] if o["id"] in existing} == {
        key for key, reason in report["held"].items() if reason == "revised"}
    assert proposal["sources"][0]["id"] == "aa_chart_" + sha256(chart).hexdigest()[:16]


@pytest.mark.parametrize("label", [b"", b"AA-Omniscience v2.0", b"AA-Omniscience v1.1 and AA-Omniscience v1.2"])
def test_chart_cannot_infer_omniscience_version_from_field_names(label):
    row = {"id": "new", "slug": "mistral-large-4", "release": {"slug": "mistral-large-4"},
           "omniscience": 5.0, "omniscienceAccuracy": 0.5, "omniscienceHallucinationRate": 0.9}
    proposal = aa.build_fragment([row], label, "2026-12-12T07:28:35Z", model_array="initialModels")
    assert not proposal["observations"] and not proposal["configurations"]
