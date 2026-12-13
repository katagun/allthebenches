"""Cross-check the reviewed Vals change set against its pinned publisher evidence."""
import gzip
import html
import json
import re
from datetime import datetime
from hashlib import sha256
from pathlib import Path

from pipeline.source_adapters import Tables

ROOT = Path(__file__).resolve().parents[1]
REVIEW = ROOT / "data/expansion/source-snapshots/vals/2026-12-13"


def _properties(page):
    for encoded in re.findall(r'<astro-island [^>]*?\bprops="([^"]*)"', page):
        yield json.loads(html.unescape(encoded))


def test_vals_december_exact_model_keys_scores_and_sources():
    report = json.loads((REVIEW / "report.json").read_bytes())
    for filename, field in (("candidate.json", "candidate_sha256"), ("captures.json", "captures_manifest_sha256")):
        assert sha256((REVIEW / filename).read_bytes()).hexdigest() == report[field]
    pages, profiles = {}, {}
    for url, capture in json.loads((REVIEW / "captures.json").read_bytes()).items():
        raw = gzip.decompress((REVIEW / "raw" / (capture["sha256"] + ".gz")).read_bytes())
        assert len(raw) == capture["bytes"] and sha256(raw).hexdigest() == capture["sha256"]
        page = raw.decode()
        if "/models/" in url:
            key, = [p["modelKey"][1] for p in _properties(page) if "modelKey" in p]
            assert url.endswith("/" + key.replace("/", "_"))
            text = " ".join(html.unescape(re.sub("<[^>]+>", " ", page)).split())
            date = re.search(r"Release Date: (\w+ \d+, \d{4}) Developer", text)[1]
            profiles[url] = (key, datetime.strptime(date, "%b %d, %Y").date().isoformat())
        else:
            view = next(p["benchmarkView"][1] for p in _properties(page) if "benchmarkView" in p)
            table = Tables()
            table.feed(page)
            pages[url] = (view["metadata"][1]["version"][1], view["tasks"][1]["overall"][1],
                          [row for rows in table.tables for row in rows], capture["sha256"])

    catalog = json.loads((ROOT / "data/curated/dataset.json").read_bytes())
    models, configs, observations, series, sources = (
        {r["id"]: r for r in catalog[k]} for k in ("models", "configurations", "observations", "series", "sources")
    )
    fragment = json.loads((REVIEW / "candidate.json").read_bytes())
    approved = {o["id"]: o for o in fragment["observations"]}
    held = set(report["held"])
    assert len(approved) == 45 and len(held) == 19 and approved.keys().isdisjoint(held)
    assert {r["observation_id"] for r in report["receipts"]} == approved.keys() | held
    for r in report["receipts"]:
        key, date = profiles[r["profile_url"]]
        assert (key, date) == (r["model_key"], r["profile_date"])
        version, results, rows, digest = pages[r["page_url"]]
        assert version == r["benchmark_version"]
        result = results[key][1]
        assert result.get("harness", [0, None])[1] == r["harness"]
        assert result["accuracy"][1] == r["embedded_percent"]
        assert round(r["embedded_percent"], 2) == float(r["displayed"].rstrip("%")) == r["value"]
        if r["observation_id"] in held:
            continue
        candidate = approved[r["observation_id"]]
        score = observations[candidate["id"]]
        assert score == dict(candidate, review_state="reviewed")
        setup = score["setup"]
        assert setup["source_model_profile_url"] == r["profile_url"]
        assert setup["vals_version"] == version and score["value"] == r["value"]
        assert setup["protocol_cells"].get("Harness") == r["harness"]
        source = sources[score["source_id"]]
        assert source["content_sha256"] == digest and source["url"] == r["page_url"]
        row, = [x for x in rows if "/models/" + key.replace("/", "_") in x["hrefs"]]
        assert row["cells"][1] == setup["source_model_label"]
        assert row["cells"][3 if r["harness"] else 2] == r["displayed"]
        config = configs[score["configuration_id"]]
        assert config["model_id"] == r["model_id"] and config["mode"] == "unknown"
        model = models[config["model_id"]]
        if model["id"] == "deepseek_v4_pro_0813":
            assert key == "deepseek/deepseek-v4-pro-0813" and date == "2026-08-13"
        elif model["id"] == "gpt56_sol":
            assert key == model["upstream_ids"]["openrouter"] == "openai/gpt-5.6-sol"
        else:
            assert date == r["catalog_date"]
        prior = observations[r["prior_observation_id"]]
        assert prior["value"] == r["prior_value"] != score["value"]
        assert prior["configuration_id"] == score["configuration_id"]
        assert prior["benchmark_id"] == score["benchmark_id"] and not score["supersedes"]
        assert prior["series_id"] != score["series_id"]
        assert series[score["series_id"]]["comparability_status"] == "unknown"
