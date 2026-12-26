"""Build reviewable LiveBench v1/v2 candidate fragments from pinned CSV captures.

No scores are averaged across suites. Run with:
  python3 pipeline/livebench_import.py --v1 data/expansion/livebench-v1-20260625.csv \
      --v2 data/expansion/livebench-v2-20260902.csv --config data/expansion/livebench-frontend-config.json
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import csv
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The April V1 config predates the July 31 replacement of the API alias.
# Bind only the reviewed CSV with both rows. V2 reuses this key for 0731 Max.
V1_FLASH_CAPTURE = "09d810986777c92b75b40a58a1829e0318e34cb5693ecae970b3145852271ba7"
V1_DATE = "2026-06-25"
V2_KEY = "2026-09-02"
V2_DISPLAY_DATE = "2026-10-14"
V1_FILE_KEY = V1_DATE.replace("-", "_")
V2_FILE_KEY = V2_KEY.replace("-", "_")
FRONTEND_URL = "https://livebench.ai/static/js/main.38b3cf3c.js"
V1_URL = f"https://livebench.ai/v1/table_{V1_FILE_KEY}.csv"
V2_URL = f"https://livebench.ai/table_{V2_FILE_KEY}.csv"
V1_CATEGORIES_URL = f"https://livebench.ai/v1/categories_{V1_FILE_KEY}.json"
V2_CATEGORIES_URL = f"https://livebench.ai/categories_{V2_FILE_KEY}.json"
V2_BREAKDOWN_URL = f"https://livebench.ai/breakdown_{V2_FILE_KEY}.json"
V2_ARCHIVE_URLS = (V2_URL, V2_CATEGORIES_URL, V2_BREAKDOWN_URL)
V2_RELEASE_ROOT = "https://livebench.ai/data/20261014/"
V2_RELEASE_URLS = tuple(V2_RELEASE_ROOT + name for name in ("table.csv", "categories.json", "breakdown.json"))
DECEMBER_KEY = "2026-12-16"
DECEMBER_URLS = tuple(url.replace("20261014", "20261216") for url in V2_RELEASE_URLS)
DECEMBER_IDENTITIES = ROOT / "data/mappings/livebench_20261216.json"
V2_RENAMED_COLUMNS = {"design": "design_layout", "long_agentic": "long_horizon"}
V2_REVIEWED_COLUMNS = {"design", "long_agentic", "reasoning", "coding", "browser", "data_analysis", "research"}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if not rows or "model" not in rows[0]:
        raise ValueError(f"{path} is not a LiveBench score table")
    return rows


def extract_frontend_models(js: str) -> dict[str, dict[str, str]]:
    """Extract the exact v2 leaderboard model key/display name/effort triples."""
    legacy_start = js.find("Ye={")
    legacy_end = js.find("},Qt={},Wt={}", legacy_start)
    if legacy_start >= 0 and legacy_end >= 0:
        block = js[legacy_start + len("Ye={"):legacy_end + 1]
    else:
        # The current bundle builds two variant indexes from the metadata table.
        # Anchor on that structure because the bundle's variable names are minified.
        index = re.search(r"},[\w$]+={},[\w$]+={};Object\.entries\(([\w$]+)\)\.forEach\(", js)
        assignment = list(re.finditer(rf"(?<![\w$]){re.escape(index[1])}=\{{", js[:index.start()])) if index else []
        block = js[assignment[-1].end():index.start() + 1] if assignment else ""
    if not block:
        raise ValueError("Could not locate the LiveBench model metadata object")
    result: dict[str, dict[str, str]] = {}
    pattern = re.compile(r'"?([a-zA-Z0-9._-]+)"?:\{[^{}]*?displayName:"([^"]+)"[^{}]*?effort:"([^"]+)"[^{}]*?\}')
    for key, display, effort in pattern.findall(block):
        result[key] = {"display_name": display, "effort": effort}
    return result


def december_identities(js: str) -> dict:
    """Bind reviewed keys to display, publisher, effort and any weight checkpoint."""
    reviewed = json.loads(DECEMBER_IDENTITIES.read_text())
    metadata = extract_frontend_models(js)
    for key, expected in reviewed.items():
        blocks = re.findall(r'"' + re.escape(key) + r'":\{([^{}]*displayName:[^{}]*)\}', js)
        blocks = [block for block in blocks if "effort:" in block]
        if len(blocks) != 1:
            raise ValueError(f"Missing or ambiguous LiveBench metadata for {key}")
        fields = dict(re.findall(r'(\w+):"([^"]+)"', blocks[0]))
        actual = {**metadata[key], "organization": fields.get("organization"),
                  "huggingface": fields.get("huggingface")}
        if actual != {k: v for k, v in expected.items() if k != "model_id"}:
            raise ValueError(f"LiveBench checkpoint or effort changed for {key}")
    return reviewed


def validate_december(rows, categories, breakdown, identities):
    expected = {column.replace("_", " ").title(): [column] for column in V2_REVIEWED_COLUMNS}
    if {k: v for k, v in categories.items() if k != "_overall_weights"} != expected:
        raise ValueError("Unexpected December LiveBench category mapping")
    keys = {row["model"] for row in rows}
    if len(keys) != len(rows) or set(breakdown) != set(expected):
        raise ValueError("Duplicate model or unexpected December LiveBench breakdown")
    if len({r["model_id"] for r in identities.values()}) != len(identities):
        raise ValueError("Ambiguous December LiveBench checkpoint")
    for row in rows:
        if set(row) != {"model", *V2_REVIEWED_COLUMNS} or row["model"] not in identities:
            raise ValueError(f"Unreviewed December LiveBench row: {row['model']}")
    for section in breakdown.values():
        if not section["parts"] or set(section["models"]) != keys:
            raise ValueError("December LiveBench breakdown does not match table")


def canonical_model_lookup(dataset: dict) -> dict[str, str]:
    result: dict[str, str] = {}
    for model in dataset["models"]:
        for label in [model["name"], *(model.get("aliases") or [])]:
            key = norm(label)
            if key:
                if key in result and result[key] != model["id"]:
                    raise ValueError(f"ambiguous canonical model alias: {label}")
                result[key] = model["id"]
    # The captured LiveBench frontend key/display pair identifies Meta's base
    # Muse Wonder release. Meta publishes Muse Wonder and Wonder Full separately.
    if "muse_wonder" in {m["id"] for m in dataset["models"]}:
        result[norm("Muse Wonder 1.0")] = "muse_wonder"
    return result


def effort_from_v1(name: str) -> tuple[str, str] | None:
    """Return (base model slug, exact effort) only for explicit source suffixes."""
    match = re.search(r"-(max|xhigh|high|medium|low|minimal|none)-effort$", name, re.I)
    if match:
        return name[:match.start()], match.group(1).lower()
    match = re.search(r"-(max|xhigh|high|medium|low|minimal)$", name, re.I)
    if match:
        return name[:match.start()], match.group(1).lower()
    # LiveBench v1 contains model keys whose high setting is part of the upstream ID.
    match = re.search(r"-(high|xhigh|medium|low)$", name, re.I)
    if match:
        return name[:match.start()], match.group(1).lower()
    return name, "unknown"


def config_lookup(dataset: dict) -> dict[tuple[str, str], str]:
    result: dict[tuple[str, str], str] = {}
    for config in dataset["configurations"]:
        if "_arc_" in config["id"]:
            continue
        model = config["model_id"]
        effort = (config.get("reasoning_label") or "unknown").casefold()
        key = (model, effort)
        # Prefer the non-report, explicitly named canonical configuration if duplicate labels exist.
        if key not in result:
            result[key] = config["id"]
    return result


def table_source_id(sources: dict, release_id: str, digest: str) -> str:
    """A suite label can refer to several distinct CSV captures."""
    matches = [key for key, source in sources.items()
               if (key == release_id or key.startswith(release_id + "_capture_"))
               and source.get("content_sha256") == digest]
    if len(matches) > 1:
        raise ValueError(f"Ambiguous LiveBench capture for {release_id}")
    if matches:
        return matches[0]
    if release_id not in sources:
        return release_id
    key = f"{release_id}_capture_{digest[:12]}"
    if key in sources:
        raise ValueError(f"LiveBench capture hash collision for {key}")
    return key


def build(dataset: dict, v1_path: Path, v2_path: Path, categories_v1_path: Path,
          categories_v2_path: Path, breakdown_v2_path: Path, frontend_config_path: Path,
          retrieved_at: str = "2026-10-18T00:00:00Z", *,
          v2_urls: tuple[str, str, str] = V2_ARCHIVE_URLS, december=None) -> tuple[dict, dict]:
    model_lookup = canonical_model_lookup(dataset)
    from pipeline.arena_import import source_configuration_index

    source_configs = source_configuration_index(dataset, "LiveBench")
    configurations = {c["id"]: c for c in dataset["configurations"]}
    sources = {s["id"]: s for s in dataset.get("sources", [])}
    prior_scores = defaultdict(list)
    series_by_source = defaultdict(set)
    for score in dataset["observations"]:
        if score.get("evaluator") != "LiveBench":
            continue
        setup = score.get("setup") or {}
        key = (score["configuration_id"], score["benchmark_id"], setup.get("release_key"),
               setup.get("upstream_model_id"), setup.get("reasoning_effort"))
        prior_scores[key].append(score)
        if score.get("series_id"):
            series_by_source[score["source_id"], score["benchmark_id"]].add(score["series_id"])
    frontend_capture = json.loads(frontend_config_path.read_text(encoding="utf-8"))
    frontend = frontend_capture["v2_models"]
    frontend_url = frontend_capture.get("source_url", FRONTEND_URL)
    v2_table_url, v2_categories_url, v2_breakdown_url = v2_urls
    v1_categories = json.loads(categories_v1_path.read_text(encoding="utf-8"))
    v2_categories = json.loads(categories_v2_path.read_text(encoding="utf-8"))
    breakdown = json.loads(breakdown_v2_path.read_text(encoding="utf-8"))
    fragment = {key: [] for key in ("sources", "configurations", "benchmarks", "series", "observations", "external_mappings")}
    created_configs: dict[tuple[str, str], dict] = {}
    coverage = {"source": "LiveBench", "snapshot": {"v1_key": V1_DATE, "v2_key": V2_KEY,
        "v2_display_date": V2_DISPLAY_DATE, "retrieved_at": retrieved_at}, "captures": [],
        "denominators": {}, "counts": {}, "unresolved_aliases": [], "unresolved_configurations": [],
        "decisions": [],
        "identity_policy": "Only exact normalized canonical names/aliases from the source display metadata are mapped; unresolved rows remain queued.",
        "configuration_policy": "Use an explicit source effort label when published; create source-specific exact-effort configurations when no matching canonical configuration exists; use unknown only when the source omits effort.",
        "release_policy": "Keep v1 and v2 as distinct suites; v2 release key 2026-09-02 is reported with frontend display date 2026-10-14.",
        "metric_policy": "Preserve each published task/suite score on its 0–100 scale. Do not reconstruct suite scores from breakdowns or average across suites/categories. No interval is supplied by these CSV captures.",
        "explicit_source_aliases": [{"display_name": "Muse Wonder 1.0", "upstream_key": "muse-wonder-1.0", "model_id": "muse_wonder",
            "identity_basis": "Captured frontend key/display metadata identifies Muse Wonder 1.0; Meta's official release page names Muse Wonder and Muse Wonder Full as distinct models, so the key maps to Muse Wonder only.",
            "evidence_url": "https://dev.meta.ai/models/muse-wonder"}]}

    releases = [
        ("v1", v1_path, V1_URL, v1_categories, V1_DATE, V1_DATE),
        ("v2", v2_path, v2_table_url, v2_categories, V2_KEY, V2_DISPLAY_DATE),
    ]
    if december:
        csv_path, categories_path, _, identities = december
        categories = json.loads(categories_path.read_text())
        releases.append(("v2", csv_path, DECEMBER_URLS[0], categories, DECEMBER_KEY, DECEMBER_KEY))
        coverage["snapshot"]["additional_release"] = DECEMBER_KEY
    for generation, path, table_url, cats, release_key, display_date in releases:
        rows = read_csv(path)
        is_december = release_key == DECEMBER_KEY
        if is_december:
            _, categories_v2_path, breakdown_v2_path, identities = december
            _, v2_categories_url, v2_breakdown_url = DECEMBER_URLS
            breakdown = json.loads(breakdown_v2_path.read_text())
            validate_december(rows, cats, breakdown, identities)
            cats = {k: v for k, v in cats.items() if k != "_overall_weights"}
        relocated = not is_december and generation == "v2" and v2_urls == V2_RELEASE_URLS
        if relocated and set(rows[0]) != {"model", *V2_REVIEWED_COLUMNS}:
            raise ValueError("Unexpected columns in the relocated LiveBench V2 release")
        cat_for_column = {column: category for category, columns in cats.items() for column in columns}
        if set(rows[0]) - {"model"} - set(cat_for_column):
            raise ValueError(f"Unclassified {generation} columns: {set(rows[0]) - {'model'} - set(cat_for_column)}")
        capture_id = f"livebench_{generation}_{release_key.replace('-', '')}"
        digest = sha256(path)
        source_id = table_source_id(sources, capture_id, digest)
        capture_suffix = source_id.removeprefix(capture_id)
        # Published sources retain their original URL and capture timestamp.
        if source_id not in sources:
            fragment["sources"].append({"id": source_id, "url": table_url, "title": f"LiveBench {generation.upper()} dated score table ({display_date})",
                "publisher": "LiveBench", "original_evaluator": "LiveBench", "retrieved_at": retrieved_at,
                "published_at": None if capture_suffix or is_december else display_date + "T00:00:00Z", "version": f"{generation.upper()} release key {release_key}; display date {display_date}",
                "content_sha256": digest, "license": "Apache-2.0", "attribution": "LiveBench; https://livebench.ai and https://github.com/LiveBench/LiveBench",
                "method": "Deterministic import of the official dated CSV; source values remain on the 0–100 scale.",
                "locator": f"CSV header and all model rows; categories from {V1_CATEGORIES_URL if generation == 'v1' else v2_categories_url}"})
        # Every numeric cell in the full source snapshot is in the denominator.
        available_cells = sum(1 for row in rows for col in row if col != "model" and row[col].strip() not in ("", "-", "n/a", "N/A"))
        coverage["captures"].append({"generation": generation, "release_key": release_key,
            "display_date": display_date, "table_url": table_url, "sha256": digest, "source_id": source_id,
            "rows": len(rows), "columns": len(rows[0]) - 1, "numeric_cells": available_cells,
            "categories_url": V1_CATEGORIES_URL if generation == "v1" else v2_categories_url,
            "categories_sha256": sha256(categories_v1_path if generation == "v1" else categories_v2_path),
            "breakdown_url": None if generation == "v1" else v2_breakdown_url,
            "breakdown_sha256": None if generation == "v1" else sha256(breakdown_v2_path),
            "frontend_config_sha256": sha256(frontend_config_path)})
        coverage["denominators"][release_key if is_december else generation] = {"source_rows": len(rows), "numeric_score_cells": available_cells}
        for column in rows[0]:
            if column == "model":
                continue
            category = cat_for_column[column]
            if relocated and column == "long_agentic":
                category = "Long-Horizon"
            metric_column = V2_RENAMED_COLUMNS.get(column, column) if relocated else column
            version = f"LiveBench {generation.upper()} {release_key}"
            benchmark_id = f"livebench_{generation}_{release_key.replace('-', '')}_{re.sub(r'[^a-z0-9]+', '_', metric_column.lower()).strip('_')}"
            pretty = "Design" if metric_column == "design_layout" else metric_column.replace("_", " ")
            metric_label = "task mean score" if generation == "v1" else "suite score"
            modality = "code, tools" if category in {"Coding", "Agentic Coding"} else "text, tools" if category == "Browser" else "text"
            parts = breakdown.get(pretty, {}).get("parts", []) if generation == "v2" else []
            if is_december:
                parts = breakdown[category]["parts"]
                pretty = category
            fragment["benchmarks"].append({"id": benchmark_id, "family_id": f"livebench_{generation}_{metric_column}",
                "name": f"LiveBench {generation.upper()} · {pretty}", "version": version,
                "subset": column if generation == "v1" else json.dumps(parts, ensure_ascii=False, separators=(",", ":")) if parts else None,
                "category": category.lower(), "modality": modality,
                "metric_name": metric_label, "unit": "%", "lower_bound": 0, "upper_bound": 100,
                "direction": "higher", "owner": "LiveBench",
                "task": "Historical v1 task score; no suite averages inferred." if generation == "v1" else f"LiveBench 2.0 suite score for {pretty}; the published value is source-reported, not reconstructed from breakdowns.",
                "documentation_url": "https://livebench.ai/methodology"})
            existing_series = series_by_source[source_id, benchmark_id]
            if len(existing_series) > 1:
                raise ValueError(f"Ambiguous LiveBench series for {source_id}/{benchmark_id}")
            series_id = next(iter(existing_series), benchmark_id + "_series" + capture_suffix)
            if not existing_series:
                fragment["series"].append({"id": series_id, "benchmark_id": benchmark_id, "evaluator": "LiveBench",
                    "protocol": ("LiveBench public dated table; published suite score on 0–100 scale."
                                 if is_december else "LiveBench public dated table; task mean score on 0–100 scale."),
                    "protocol_version": f"{version} · CSV {digest[:12]}" if capture_suffix else version,
                    "comparability_status": "comparable", "comparability": "Compare only within this LiveBench release and category/task; v1 and 2.0 are distinct suites."})
            for row in rows:
                raw = row[column].strip()
                if raw in ("", "-", "n/a", "N/A"):
                    coverage["decisions"].append({"source_row": row["model"], "column": column, "release": release_key, "status": "no_score", "reason": "source cell is blank or n/a"})
                    continue
                value = float(raw)
                if not 0 <= value <= 100:
                    raise ValueError(f"out-of-range LiveBench score {row['model']} {column}={raw}")
                external_name = row["model"].strip()
                effort = "unknown"
                if generation == "v2":
                    meta = frontend.get(external_name)
                    if meta is None:
                        base_name = external_name
                    else:
                        effort = meta["effort"].casefold()
                        base_name = meta["display_name"]
                else:
                    base_name, effort = effort_from_v1(external_name)
                    # V1 MiniMax M3 has no effort label. Only V2 specifies Max.
                    meta = None if external_name == "minimax-m3" else frontend.get(external_name)
                    if meta:
                        base_name = meta["display_name"]
                        effort = meta.get("effort", effort).casefold()
                    else:
                        base_name = re.sub(r"[-_]", " ", base_name)
                model_id = model_lookup.get(norm(base_name))
                v1_flash = generation == "v1" and external_name == "deepseek-v4-flash"
                if v1_flash:
                    model_id = "deepseek_v4_flash_0423" if digest == V1_FLASH_CAPTURE and any(
                        m["id"] == "deepseek_v4_flash_0423" for m in dataset["models"]) else None
                    effort = "unknown"
                    base_name = external_name
                if is_december:
                    model_id = identities[external_name]["model_id"]
                    if not any(m["id"] == model_id for m in dataset["models"]):
                        raise ValueError(f"Missing reviewed release: {model_id}")
                if model_id is None:
                    decision = {"source_row": external_name, "column": column, "release": release_key, "status": "unresolved_alias", "canonical_candidate": None}
                    coverage["decisions"].append(decision)
                    queued = next((x for x in coverage["unresolved_aliases"] if x["generation"] == generation and x["source_model"] == external_name), None)
                    if queued is None:
                        queued = {"generation": generation, "source_model": external_name, "normalized_display": norm(base_name), "numeric_cells": 0, "columns": []}
                        coverage["unresolved_aliases"].append(queued)
                    queued["numeric_cells"] += 1
                    queued["columns"].append(column)
                    continue
                config_id = source_configs.get((external_name, model_id, effort))
                source_config_id = f"livebench_{model_id}_{effort}"
                if config_id is None and source_config_id in configurations:
                    config_id = source_config_id
                if config_id is None:
                    key = (model_id, effort)
                    if key not in created_configs:
                        suffix = effort if effort != "unknown" else "unknown"
                        cid = f"livebench_{model_id}_{suffix}"
                        mode = "unknown" if effort == "unknown" else "default" if effort == "default" else "disabled" if effort == "none" else "enabled"
                        created_configs[key] = {"id": cid, "model_id": model_id, "reasoning_label": None if effort == "unknown" else effort, "mode": mode}
                    config_id = created_configs[key]["id"]
                # Search every capture for this exact upstream setup. An older
                # value must not hide a later match on the next replay.
                prior = prior_scores[config_id, benchmark_id, release_key, external_name, effort]
                duplicate = next((o for o in prior if o["unit"] == "%" and o["value"] == value), None)
                if duplicate:
                    coverage["decisions"].append({"source_row": external_name, "column": column, "release": release_key,
                        "status": "duplicate_existing", "existing_observation_id": duplicate["id"], "same_value": True})
                    continue
                same_source = next((o for o in prior if o["source_id"] == source_id), None)
                oid = f"o_{benchmark_id}_{config_id}{capture_suffix}"
                obs = {"id": oid, "configuration_id": config_id, "benchmark_id": benchmark_id, "series_id": series_id,
                    "value": value, "unit": "%", "source_id": source_id, "locator": f"CSV row model={external_name}; column={column}; raw={raw}",
                    "evaluator": "LiveBench", "reporting_relationship": "evaluator_measurement", "reported_at": None if capture_suffix or is_december else display_date + "T00:00:00Z",
                    "setup": {"upstream_model_id": external_name, "reasoning_effort": effort,
                        "release_key": release_key, "display_date": display_date, "category": category,
                        "effort_metadata_source": frontend_url if generation == "v2" or external_name in frontend else None,
                        "effort_metadata_sha256": frontend_capture.get("frontend_sha256") if generation == "v2" or external_name in frontend else None,
                        "metric_scope": "single task" if generation == "v1" else "suite score; not an average of suite categories"},
                    "review_state": "candidate"}
                # A different CSV alone is not evidence that an earlier score
                # was wrong. Corrections require a discrepancy in the same file.
                if same_source:
                    obs["id"] += "_correction_" + hashlib.sha256(str(value).encode()).hexdigest()[:12]
                    oid = obs["id"]
                    obs["supersedes"] = [same_source["id"]]
                    obs["setup"]["correction_previous_value"] = same_source["value"]
                fragment["observations"].append(obs)
                mapping_prefix = "livebench_v2_20261216" if is_december else f"livebench_{generation}"
                fragment["external_mappings"].append({"id": f"{mapping_prefix}_{re.sub(r'[^a-z0-9]+','_',external_name.lower()).strip('_')}{capture_suffix}", "source_id": source_id,
                    "external_id": external_name, "internal_model_id": model_id, "status": "reviewed",
                    "evidence": "LiveBench frontend key muse-wonder-1.0 and display name Muse Wonder 1.0 map to Meta's Muse Wonder API release; Meta identifies Muse Wonder and Muse Wonder Full as distinct models. Effort is taken from LiveBench metadata." if norm(base_name) == norm("Muse Wonder 1.0") else f"LiveBench {generation} row identity; exact model label/display metadata and effort {effort}."})
                if generation == "v1" and external_name == "minimax-m3":
                    obs["setup"].update(effort_metadata_source=None, effort_metadata_sha256=None)
                if v1_flash:
                    obs["reported_at"] = None
                    obs["setup"].update(effort_metadata_source=None, effort_metadata_sha256=None,
                        review_note="Original V1 Flash configuration, distinct from the 0731 row. Run date and effort were not reported.")
                    fragment["external_mappings"][-1]["evidence"] = (
                        "LiveBench April config fbe3d2c and July config 010fa61 use this key. "
                        "Commit 4ef47e3 documents the separate 0731 board row. Only this V1 capture is reviewed.")
                if is_december:
                    identity = identities[external_name]
                    obs["setup"].update({"organization": identity["organization"],
                                         "checkpoint": identity["huggingface"], "display_name": base_name})
                    fragment["external_mappings"][-1]["evidence"] = (
                        f"Reviewed December table and frontend: {identity['organization']}, {base_name}, "
                        f"effort {effort}. Checkpoint: {identity['huggingface'] or external_name}.")
                coverage["decisions"].append({"source_row": external_name, "column": column, "release": release_key, "status": "candidate_import", "observation_id": oid})
    fragment["configurations"] = list(created_configs.values())
    coverage["unresolved_configurations"] = []
    # The pinned CSVs are the row-level audit trail; summarize every cell outcome compactly.
    status_counts: dict[str, dict[str, int]] = {}
    for decision in coverage["decisions"]:
        release = decision["release"]
        bucket = status_counts.setdefault(release, {})
        bucket[decision["status"]] = bucket.get(decision["status"], 0) + 1
    coverage["status_counts_by_release"] = status_counts
    coverage["decisions"] = [d for d in coverage["decisions"] if d["status"] in {"duplicate_existing", "unresolved_configuration"}]
    # Remove repeated reviewed mapping ids while preserving first-seen order.
    fragment["external_mappings"] = list({x["id"]: x for x in fragment["external_mappings"]}.values())
    coverage["counts"] = {
        "candidate_observations": len(fragment["observations"]),
        "duplicate_existing": sum(x.get("duplicate_existing", 0) for x in status_counts.values()),
        "unresolved_alias_cells": sum(x.get("unresolved_alias", 0) for x in status_counts.values()),
        "unresolved_configuration_cells": sum(x.get("unresolved_configuration", 0) for x in status_counts.values()),
        "source_specific_configurations": len(fragment["configurations"]),
        "no_score_cells": sum(x.get("no_score", 0) for x in status_counts.values()),
    }
    return fragment, coverage


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=ROOT / "data/curated/dataset.json")
    parser.add_argument("--v1", type=Path, required=True)
    parser.add_argument("--v2", type=Path, required=True)
    parser.add_argument("--categories-v1", type=Path, required=True)
    parser.add_argument("--categories-v2", type=Path, required=True)
    parser.add_argument("--breakdown-v2", type=Path, required=True)
    parser.add_argument("--frontend-config", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=ROOT / "data/expansion/livebench.json")
    parser.add_argument("--coverage", type=Path, default=ROOT / "data/expansion/livebench-coverage.json")
    args = parser.parse_args()
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    fragment, coverage = build(dataset, args.v1, args.v2, args.categories_v1, args.categories_v2, args.breakdown_v2, args.frontend_config)
    args.out.write_text(json.dumps(fragment, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    args.coverage.write_text(json.dumps(coverage, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
