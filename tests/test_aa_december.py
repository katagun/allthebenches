import gzip
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import pytest

from pipeline import aa_import as aa
from pipeline.automation import assess
from pipeline.merge_expansions import merge_fragments

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data/expansion/source-snapshots/aa/2026-12-12"
ALTERNATE_REVIEW = SNAPSHOT.with_name("2026-12-13-alternate-reports")
MINIMAX_REVIEW = SNAPSHOT.with_name("2026-12-13-minimax-m4")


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


def test_chart_replay_leaves_only_the_unresolved_rows(monkeypatch):
    rows = json.loads((SNAPSHOT / "initialModels.json").read_text())
    report = json.loads((SNAPSHOT / "report.json").read_text())
    chart = b'AA-Omniscience v1.1 ' + json.dumps(rows).encode()
    approved = [
        obs for review in (ALTERNATE_REVIEW, MINIMAX_REVIEW)
        for obs in json.loads((review / "candidate.json").read_text())["observations"]
    ]
    published = {obs["id"]: obs for obs in aa._CANONICAL["observations"]}
    for obs in approved:
        assert published[obs["id"]] == dict(obs, review_state="reviewed")
    # Reconstruct the identity mapping and publication cutoff of this archived replay.
    later = ROOT / "data/expansion/source-snapshots/2026-12-26-review/candidate.json"
    for obs in json.loads(later.read_bytes())["observations"]:
        del published[obs["id"]]
    monkeypatch.setattr(aa, "_CANONICAL", dict(aa._CANONICAL, observations=list(published.values())))
    monkeypatch.setitem(aa.MODEL_IDS, "mistral-large-4-1029", aa.MODEL_IDS["mistral-large-4"])
    replayed = aa.build_fragment(rows, chart, "2026-12-13T00:00:00Z", model_array="initialModels")
    assert len(replayed["observations"]) == len(report["held"]) - len(approved)
    assert not any("prior_observation_ids" in obs["setup"] for obs in replayed["observations"])

    # Reconstruct the December 12 baseline without reports from later chart
    # captures. These can legitimately add a second prior observation.
    for batch in ("", "aa"):
        path = ROOT / "data/expansion/source-snapshots/2026-12-26" / batch / "candidate.json"
        for obs in json.loads(path.read_bytes())["observations"]:
            if obs["evaluator"] == "Artificial Analysis":
                del published[obs["id"]]

    for obs in approved:
        del published[obs["id"]]
    monkeypatch.setattr(aa, "_CANONICAL", dict(aa._CANONICAL, observations=list(published.values())))
    proposal = aa.build_fragment(rows, chart, "2026-12-12T07:28:35Z", model_array="initialModels")
    assert len(proposal["observations"]) == len(report["held"])
    digest = sha256(chart).hexdigest()[:16]
    source, = proposal["sources"]
    assert source["id"] == f"aa_chart_{digest}"
    existing = {o["id"]: o for o in aa._CANONICAL["observations"]}
    by_prior_id = {}
    series = {s["id"]: s for s in proposal["series"]}
    for obs in proposal["observations"]:
        assert obs["id"] not in existing
        if "prior_observation_ids" not in obs["setup"]:
            continue
        prior_id, = obs["setup"]["prior_observation_ids"]
        prior = existing[prior_id]
        by_prior_id[prior_id] = obs
        assert obs["value"] != prior["value"]
        assert obs["source_id"] == source["id"]
        assert obs["series_id"] != prior["series_id"]
        assert obs["series_id"].endswith(digest)
        assert series[obs["series_id"]]["comparability_status"] == "unknown"
        assert obs["review_state"] == "candidate"
        assert obs["supersedes"] == []
    assert by_prior_id.keys() == {key for key, reason in report["held"].items() if reason == "revised"}

    alternate_reports = list(by_prior_id.values())
    reviewed = {
        "sources": [source],
        "observations": alternate_reports,
        "series": [series[obs["series_id"]] for obs in alternate_reports],
    }
    monkeypatch.setattr(aa, "_CANONICAL", merge_fragments(aa._CANONICAL, [reviewed], reviewed=True))
    for raw in [chart, chart + b" different HTML with the same scores"]:
        replayed = aa.build_fragment(rows, raw, "2026-12-13T00:00:00Z", model_array="initialModels")
        assert not any("prior_observation_ids" in obs["setup"] for obs in replayed["observations"])
        assert len(replayed["observations"]) == len(report["held"]) - len(alternate_reports)
    assert not aa.build_fragment(rows, chart, "2026-12-13T00:00:00Z", model_array="initialModels")["sources"]

    alternate = next(obs for obs in alternate_reports if obs["benchmark_id"] == "aa_gdpval_v21")
    field = alternate["locator"].rsplit(".", 1)[1]
    parsed = [
        dict(row, **{field: row[field] + 1}) if row["id"] == alternate["setup"]["aa_model_id"] else row
        for row in rows
    ]
    inconsistent = aa.build_fragment(parsed, chart, "2026-12-13T00:00:00Z", model_array="initialModels")
    conflicts = assess(inconsistent, aa._CANONICAL)["conflicts"]
    assert [(conflict["table"], conflict["id"]) for conflict in conflicts] == [("observations", alternate["id"])]


@pytest.mark.parametrize("label", [b"", b"AA-Omniscience v2.0", b"AA-Omniscience v1.1 and AA-Omniscience v1.2"])
def test_chart_cannot_infer_omniscience_version_from_field_names(label):
    row = {"id": "new", "slug": "mistral-large-4", "release": {"slug": "mistral-large-4"},
           "omniscience": 5.0, "omniscienceAccuracy": 0.5, "omniscienceHallucinationRate": 0.9}
    proposal = aa.build_fragment([row], label, "2026-12-12T07:28:35Z", model_array="initialModels")
    assert not proposal["observations"] and not proposal["configurations"]


def test_minimax_m4_review_matches_archived_release_and_benchmark_evidence():
    receipt = json.loads((MINIMAX_REVIEW / "report.json").read_bytes())
    captures = (MINIMAX_REVIEW / "captures.json").read_bytes()
    payload = (MINIMAX_REVIEW / "candidate.json").read_bytes()
    assert sha256(captures).hexdigest() == receipt["captures_manifest_sha256"]
    assert sha256(payload).hexdigest() == receipt["candidate_sha256"]
    archives = {}
    for url, capture in json.loads(captures).items():
        if "repository_archive" in capture:
            path = ROOT / capture["repository_archive"]
        else:
            path = MINIMAX_REVIEW / "raw" / (capture["sha256"] + ".gz")
        raw = gzip.decompress(path.read_bytes())
        assert len(raw) == capture["bytes"] and sha256(raw).hexdigest() == capture["sha256"]
        archives[url] = raw

    approved = json.loads(payload)
    identity = receipt["model_identity"]
    model, = (m for m in aa._CANONICAL["models"] if m["id"] == identity["catalog_model"])
    configuration, = approved["configurations"]
    assert configuration in aa._CANONICAL["configurations"]
    correction = receipt["release_date_correction"]
    assert model["release_date"] == correction["after"] == "2026-12-03"
    assert correction["source_id"] in model["source_ids"]
    assert b"Dec. 3, 2026" in archives[correction["api_release_notes_url"]]

    def minimax_row(url):
        rows, layout = aa.load_payload(archives[url])
        assert layout == "initialModels"
        row, = [r for r in rows if r["id"] == identity["model_uuid"]]
        assert row["effort"]["slug"] == configuration["reasoning_label"] == "max"
        return row

    sources = {source["id"]: source for source in aa._CANONICAL["sources"]}
    source_ids = {obs["source_id"] for obs in approved["observations"]}
    chart_id, = source_ids
    chart = minimax_row(sources[chart_id]["url"])
    model_page = minimax_row(identity["model_page"])
    assert chart["releaseDate"] == model_page["releaseDate"] == model["release_date"]
    assert chart["release"]["slug"] == model_page["release"]["slug"] == identity["evaluator_release_slug"]
    assert chart["creator"]["slug"] == model_page["creator"]["slug"] == identity["creator"]
    assert chart["suffix"] == model_page["suffix"] == identity["suffix"]
    leaderboard = minimax_row(receipt["omniscience"]["evaluation_page"])
    leaderboard_fields = {"omniscience": "score", "omniscienceAccuracy": "accuracy",
                          "omniscienceHallucinationRate": "hallucinationRate"}
    series = {s["id"]: s for s in aa._CANONICAL["series"]}
    published = {obs["id"]: obs for obs in aa._CANONICAL["observations"]}
    assert len(approved["observations"]) == 8
    for obs in approved["observations"]:
        assert published[obs["id"]] == dict(obs, review_state="reviewed")
        field = obs["locator"].rsplit(".", 1)[1]
        assert chart[field] == model_page[field] == obs["setup"]["source_field_value"]
        assert obs["value"] == chart[field] * (100 if obs["unit"] == "%" else 1)
        protocol = series[obs["series_id"]]
        if field in leaderboard_fields:
            assert chart[field] == leaderboard[leaderboard_fields[field]]
            assert protocol["protocol_version"] == "v1.1"
            assert protocol["comparability_status"] == "comparable"
        else:
            assert protocol["comparability_status"] == "unknown"


def test_alternate_reports_match_chart_model_pages_and_prior_identities():
    review = json.loads((ALTERNATE_REVIEW / "report.json").read_bytes())
    captures = (ALTERNATE_REVIEW / "captures.json").read_bytes()
    assert sha256(captures).hexdigest() == review["captures_manifest_sha256"]
    pages = {}
    for url, capture in json.loads(captures).items():
        raw = gzip.decompress((ALTERNATE_REVIEW / "raw" / (capture["sha256"] + ".gz")).read_bytes())
        assert len(raw) == capture["bytes"] and sha256(raw).hexdigest() == capture["sha256"]
        rows, layout = aa.load_payload(raw)
        assert layout == "initialModels"
        pages[url] = {r["slug"]: r for r in rows}

    payload = (ALTERNATE_REVIEW / "candidate.json").read_bytes()
    assert sha256(payload).hexdigest() == review["candidate_sha256"]
    approved = {o["id"]: o for o in json.loads(payload)["observations"]}
    assert set(approved) == {r["observation_id"] for r in review["detailed_rows"]}
    assert len(approved) == 4 and not approved.keys() & review["held"].keys()
    assert len(approved) + len(review["held"]) == review["proposal_candidates_reviewed_for_selection"]

    catalog = {key: {r["id"]: r for r in aa._CANONICAL[key]} for key in
               ("observations", "models", "configurations", "sources", "series")}
    for receipt in review["detailed_rows"]:
        score = catalog["observations"][receipt["observation_id"]]
        assert score == dict(approved[score["id"]], review_state="reviewed")
        prior = catalog["observations"][receipt["prior_observation_id"]]
        assert score["setup"]["prior_observation_ids"] == [prior["id"]]
        assert prior["benchmark_id"] == score["benchmark_id"]
        assert prior["configuration_id"] == score["configuration_id"]
        assert prior["value"] == receipt["prior_value"]
        assert prior["series_id"] != score["series_id"] and not score.get("supersedes")
        assert catalog["series"][score["series_id"]]["comparability_status"] == "unknown"
        config = catalog["configurations"][score["configuration_id"]]
        model = catalog["models"][config["model_id"]]
        setup = score["setup"]
        source = catalog["sources"][score["source_id"]]
        assert source["content_sha256"] == review["primary_capture_sha256"]
        slug = setup["aa_model_slug"]
        field = score["locator"].rsplit(".", 1)[1]
        assert score["locator"] == receipt["locator"] == f"initialModels[{slug}].{field}"
        for url in (source["url"], receipt["publisher_model_url"]):
            row = pages[url][slug]
            assert row["id"] == setup["aa_model_id"] == prior["setup"]["aa_model_id"]
            assert row["release"]["name"] == model["name"]
            assert row["release"]["slug"] == setup["aa_release_slug"]
            assert row["creator"]["slug"] in model["lab_ids"]
            assert row["releaseDate"] == model["release_date"] == setup["aa_release_date"]
            assert row["effort"]["slug"] == config["reasoning_label"] == setup["aa_effort_slug"]
            assert row["suffix"] == setup["aa_suffix"]
            assert row[field] == receipt["source_value"] == setup["source_field_value"]
            scale = {("fraction", "%"): 100, ("Elo", "Elo"): 1}[receipt["source_unit"], score["unit"]]
            assert score["value"] == row[field] * scale
