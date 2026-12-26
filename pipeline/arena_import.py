"""Build a reviewable Arena candidate fragment from the pinned official HF dataset.

The importer reads the latest Parquet file for each Arena subset at an immutable
repository revision. It needs PyArrow only when reading/downloading the snapshot:
  uv run --with pyarrow python pipeline/arena_import.py --download
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATASET = "lmarena-ai/leaderboard-dataset"
REVISION = "0ebb411abf001fa30ad48fc7e49c5cd5891d5f8a"
REPO_URL = f"https://huggingface.co/datasets/{DATASET}"
TREE_URL = f"https://huggingface.co/api/datasets/{DATASET}/tree/{REVISION}?recursive=true&expand=false"
DATA_URL = f"{REPO_URL}/resolve/{REVISION}/"
RETRIEVED_AT = "2026-10-18T00:00:00Z"

EFFORTS = {"max": "max", "xhigh": "xhigh", "extra high": "xhigh", "high": "high",
           "medium": "medium", "low": "low", "minimal": "minimal", "none": "none",
           "default": "default", "thinking": "reasoning"}
BASE_CONFIG = {
    "text": "Text Arena Overall", "text_style_control": "Text Arena Style Control Overall",
    "vision": "Vision Arena Overall", "vision_style_control": "Vision Arena Style Control Overall",
    "search": "Search Arena Overall", "search_factuality": "Search Arena Factuality Overall",
    "search_style_control": "Search Arena Style Control Overall", "document": "Document Arena Overall",
    "document_style_control": "Document Arena Style Control Overall", "webdev": "Code Arena WebDev Overall",
    "text_to_image": "Text-to-Image Arena Overall", "image_edit": "Image Edit Arena Overall",
    "text_to_video": "Text-to-Video Arena Overall", "image_to_video": "Image-to-Video Arena Overall",
    "video_edit": "Video Edit Arena Overall", "agent": "Agent Arena Overall IPS Score",
    "agent_bash_recovery_steps": "Agent Arena Bash Recovery Steps",
    "agent_bash_reliability": "Agent Arena Bash Reliability",
    "agent_bash_reliability_no_prereq": "Agent Arena Bash Reliability (No Prerequisites)",
    "agent_praise_complaint": "Agent Arena Praise vs Complaint",
    "agent_steerability": "Agent Arena Steerability",
    "agent_task_outcome_explicit": "Agent Arena Confirmed Success",
    "agent_tool_hallucination": "Agent Arena Tool Hallucination",
}
KNOWN_IDS = {"text": "arena_text_overall_bt_20261015", "vision": "arena_vision_overall_bt_20261009",
             "search": "arena_search_overall_bt_20261013", "webdev": "arena_webdev_overall_bt_20261016"}
def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def fetch_manifest() -> list[dict]:
    with urllib.request.urlopen(TREE_URL, timeout=60) as response:
        listing = json.load(response)
    return [entry for entry in listing if entry.get("type") == "file" and "/latest-" in entry.get("path", "")]


def source_files(cache_dir: Path, download: bool) -> tuple[list[dict], dict[str, Path]]:
    entries = fetch_manifest()
    selected: dict[str, Path] = {}
    for entry in entries:
        path = cache_dir / entry["path"]
        if download or not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(DATA_URL + entry["path"], path)
        actual = sha256(path)
        expected = (entry.get("lfs") or {}).get("oid")
        if expected and actual != expected:
            raise ValueError(f"SHA-256 mismatch for {entry['path']}: expected {expected}, got {actual}")
        selected[entry["path"].split("/", 1)[0]] = path
        entry["sha256"] = actual
    return entries, selected


def parse_label(label: str) -> tuple[str, str]:
    """Split only the explicit trailing effort label; do not fuzzy-match model names."""
    match = re.search(r"\s*\((Max|xHigh|Extra High|High|Medium|Low|Minimal|None|Default|Thinking)\)$", label, re.I)
    if match:
        effort = EFFORTS[match.group(1).casefold()]
        return label[:match.start()].strip(), effort
    match = re.search(r"[-_](max|xhigh|high|medium|low|minimal|none|thinking)$", label, re.I)
    if match:
        effort = EFFORTS[match.group(1).casefold()]
        return label[:match.start()].strip(), effort
    return label.strip(), "unknown"


def indexes(dataset: dict) -> tuple[dict[str, str], dict[tuple[str, str], str]]:
    model_lookup: dict[str, str] = {}
    for model in dataset["models"]:
        for label in [model["name"], *(model.get("aliases") or [])]:
            key = norm(label)
            if key in model_lookup and model_lookup[key] != model["id"]:
                raise ValueError(f"ambiguous local model alias: {label}")
            model_lookup[key] = model["id"]
    config_lookup: dict[tuple[str, str], str] = {}
    for config in dataset["configurations"]:
        if "_arc_" in config["id"]:
            continue
        effort = (config.get("reasoning_label") or "unknown").casefold()
        key = (config["model_id"], effort)
        if key not in config_lookup:
            config_lookup[key] = config["id"]
    return model_lookup, config_lookup


def source_configuration_index(dataset: dict, evaluator: str) -> dict[tuple[str, str, str], str]:
    """Preserve reviewed source identities across replay and catalog growth.

    Equal model/effort labels from another evaluator do not establish identical
    setups. Ambiguous historical mappings require review instead of list order.
    """
    configurations = {item["id"]: item for item in dataset["configurations"]}
    result: dict[tuple[str, str, str], str] = {}
    for observation in dataset["observations"]:
        if observation.get("evaluator") != evaluator:
            continue
        setup = observation.get("setup") or {}
        upstream = setup.get("upstream_model_id")
        if not upstream:
            continue
        config = configurations[observation["configuration_id"]]
        effort = str(setup.get("reasoning_effort") or "unknown").casefold()
        key = (upstream, config["model_id"], effort)
        existing = result.get(key)
        if existing and existing != config["id"]:
            raise ValueError(f"Ambiguous {evaluator} configuration identity: {key}")
        result[key] = config["id"]
    return result


def category_name(partition: str, category: str, publish_date: str) -> str:
    expected_snapshot_dates = {"text": "2026-10-15", "vision": "2026-10-09",
                               "search": "2026-10-13", "webdev": "2026-10-16"}
    if partition in KNOWN_IDS and category == "overall" and publish_date == expected_snapshot_dates[partition]:
        return KNOWN_IDS[partition]
    # HF Agent Arena values are signed IPS estimates. Keep them as source-specific
    # measures rather than reusing the manually captured, differently scaled signals.
    token = re.sub(r"[^a-z0-9]+", "_", category.lower()).strip("_") or "overall"
    return f"arena_hf_{partition}_{token}_{publish_date.replace('-', '')}"


# These are exact source labels with independently verified one-to-one catalog
# identities. Keep this list explicit: version similarity is not an identity rule.
EXPLICIT_SOURCE_ALIASES = {
    norm("Qwen 3.8 27B"): ("qwen38_27b", "unknown", "Punctuation/spacing variant of canonical Qwen3.8-27B; digits and parameter size match exactly."),
    norm("Claude 3 Opus 20240229"): ("claude3_opus", "unknown", "Exact dated source slug for canonical Claude 3 Opus release."),
    norm("Claude 3 Sonnet 20240229"): ("claude3_sonnet", "unknown", "Exact dated source slug for canonical Claude 3 Sonnet release."),
    norm("Claude 3 Haiku 20240307"): ("claude3_haiku", "unknown", "Exact dated source slug for canonical Claude 3 Haiku release."),
    norm("Claude 3.5 Sonnet 20240620"): ("claude35_sonnet_june", "unknown", "Exact dated source slug for canonical June 2024 Claude 3.5 Sonnet report checkpoint."),
    norm("DeepSeek-V4-Pro (High, 20260813)"): ("deepseek_v4_pro_0813", "high", "Exact 20260813 model-date tag matches canonical V4 Pro 0813; OpenRouter catalog audit distinguishes this release."),
    norm("DeepSeek V4 Pro (High) (0813)"): ("deepseek_v4_pro_0813", "high", "Exact 0813 model-date tag matches canonical V4 Pro 0813; OpenRouter catalog audit distinguishes this release."),
    norm("deepseek-v4-pro-high-20260813"): ("deepseek_v4_pro_0813", "high", "Exact 20260813 model-date tag matches canonical V4 Pro 0813; OpenRouter catalog audit distinguishes this release."),
}


def resolve_source_model(raw_name: str, model_lookup: dict[str, str]) -> tuple[str, str, str | None, str]:
    """Resolve only exact names, exact aliases, or enumerated source-specific aliases."""
    explicit = EXPLICIT_SOURCE_ALIASES.get(norm(raw_name))
    if explicit:
        model_id, effort, evidence = explicit
        return raw_name, effort, model_id, evidence
    # A full exact canonical model name takes precedence over a hyphen suffix:
    # e.g. Qwen3.8-Max is a model name, while Model (Max) is an effort label.
    direct = model_lookup.get(norm(raw_name))
    if direct:
        return raw_name, "unknown", direct, "Exact canonical model name or recorded alias."
    base, effort = parse_label(raw_name)
    model_id = model_lookup.get(norm(base))
    evidence = "Exact canonical model name/alias after removing explicit trailing effort label."
    return base, effort, model_id, evidence


HF_PROTOCOL = "Official Arena leaderboard-dataset latest partition at {};"
PINNED_SOURCE = re.compile(re.escape(REPO_URL) + r"/blob/([0-9a-f]{40})/(.+)")


def snapshot_source(sources: dict[str, dict], partition: str, entry: dict, revision: str,
                    retrieved_at: str, columns: list[str]) -> tuple[dict, str, set[str]]:
    """Reuse verified bytes within a partition, including across repository revisions."""
    path = entry["path"]
    digest = entry["sha256"]
    identical = []
    for source in sources.values():
        pinned = PINNED_SOURCE.fullmatch(source.get("url") or "")
        if not pinned or pinned[2].split("/", 1)[0] != partition:
            continue
        if pinned[1] == revision and source.get("content_sha256") != digest:
            raise ValueError(f"Arena immutable partition has a different checksum at {revision}/{path}")
        if source.get("content_sha256") == digest:
            identical.append((source, pinned[1]))
    if identical:
        # Prefer the exact pinned revision when the catalog already has more than one copy.
        source, source_revision = next((pair for pair in identical if pair[1] == revision), identical[0])
        return source, source_revision, {pin for _, pin in identical}

    prefix = f"arena_hf_{partition}_"
    source_id = prefix + revision[:12]
    if source_id in sources:
        source_id = prefix + revision
    if source_id in sources:
        raise ValueError(f"Arena source ID is already assigned: {source_id}")
    return {
        "id": source_id, "url": f"{REPO_URL}/blob/{revision}/{path}",
        "title": f"Arena {partition.replace('_', ' ').title()} latest leaderboard partition",
        "publisher": "Arena (lmarena-ai)", "original_evaluator": "Arena",
        "retrieved_at": entry.get("retrieved_at", retrieved_at),
        "version": f"latest split at {revision}; row-level leaderboard dates retained",
        "content_sha256": digest, "license": "CC BY 4.0", "attribution": "Arena / lmarena-ai; CC BY 4.0",
        "method": "Deterministic import of the official Hugging Face latest Parquet partition pinned to an immutable commit.",
        "locator": f"{path}; fields {', '.join(columns)}",
    }, revision, {revision}


def snapshot_series(series: list[dict], benchmark_id: str, partition: str, date: str,
                    source_revision: str, identical_revisions: set[str]) -> dict:
    matching = [
        (row, revision)
        for row in series
        if row.get("evaluator") == "Arena" and (row.get("protocol_version") or "").startswith(f"{partition}, published {date},")
        for revision in sorted(identical_revisions)
        if (row.get("protocol") or "").startswith(HF_PROTOCOL.format(revision))
    ]
    if matching:
        return next((row for row, revision in matching if revision == source_revision), matching[0][0])
    series_ids = {row["id"] for row in series}
    prefix = f"{benchmark_id}_hf_{partition}_"
    series_id = prefix + source_revision[:12]
    if series_id in series_ids:
        series_id = prefix + source_revision
    if series_id in series_ids:
        raise ValueError(f"Arena series ID is already assigned: {series_id}")
    return {
        "id": series_id, "benchmark_id": benchmark_id, "evaluator": "Arena",
        "protocol": HF_PROTOCOL.format(source_revision) + " source metric and interval retained.",
        "protocol_version": f"{partition}, published {date}, HF revision {source_revision[:7]}",
        "comparability_status": "comparable",
        "comparability": "Comparable only within this Arena subset, category, metric, and pinned source snapshot.",
    }


def compare_prior(prior: dict, record: dict, unit: str) -> dict:
    """Recognize copied scores using the published value, bounds and vote/session counts."""
    value = record["source_value"]
    same_value = prior["unit"] == unit and prior["value"] == value
    interval = prior.get("uncertainty") or {}
    half_width = interval.get("half_width")
    lower = interval.get("lower_bound")
    upper = interval.get("upper_bound")
    if lower is None and upper is None and half_width is not None:
        lower, upper = prior["value"] - float(half_width), prior["value"] + float(half_width)
    interval_match = (lower, upper) == (record["source_lower_bound"], record["source_upper_bound"])
    prior_setup = prior.get("setup") or {}
    if record["source_metric_field"] == "rating":
        votes = prior_setup.get("votes")
        count = prior_setup.get("source_count") if votes is None else votes
        count_match = count == record["source_count"]
    else:
        sessions = prior_setup.get("sessions")
        session_count = prior_setup.get("session_count") if sessions is None else sessions
        count_match = session_count == record["session_count"] and prior_setup.get("source_count") == record["source_count"]
    setup_match = all(
        prior_setup.get(key) is None or record.get(key) is None or prior_setup[key] == record[key]
        for key in ("category", "source_metric_field", "rank", "source_variance")
    )
    identical = same_value and interval_match and count_match and setup_match
    return {
        "status": "duplicate_identical" if identical else "preserved_alternate_source_snapshot",
        "existing_observation_id": prior["id"],
        "same_value": same_value, "source_value": value, "source_unit": unit,
        "existing_value": prior["value"], "existing_unit": prior["unit"], "interval_match": interval_match,
        "count_match": count_match, "setup_match": setup_match,
        "note": None if identical else "The source values, intervals, counts, or setup differ for this dated evaluation.",
    }


def build(dataset: dict, files: dict[str, Path], file_manifest: list[dict], *, revision: str = REVISION,
          retrieved_at: str = RETRIEVED_AT) -> tuple[dict, dict]:
    try:
        import pyarrow.parquet as pq
    except ImportError as exc:
        raise RuntimeError("PyArrow required: uv run --with pyarrow python pipeline/arena_import.py") from exc
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Arena revision must be an immutable commit SHA")
    model_lookup, _ = indexes(dataset)
    source_configs = source_configuration_index(dataset, "Arena")
    configurations = {c["id"]: c for c in dataset["configurations"]}
    fragment = {key: [] for key in ("sources", "configurations", "benchmarks", "series", "observations", "external_mappings")}
    created_configs: dict[tuple[str, str], dict] = {}
    coverage = {"source": "Arena leaderboard-dataset", "revision": revision,
        "repository_url": REPO_URL, "retrieved_at": retrieved_at, "license": "CC BY 4.0",
        "partitions": [], "denominators": {"source_records": 0, "scored_records": 0},
        "counts": {}, "unresolved_aliases": [], "unresolved_configurations": [], "decisions": [],
        "identity_policy": "Only exact canonical names/aliases after removing an explicit trailing effort label are mapped; unresolved labels remain queued.",
        "snapshot_reuse_policy": "Reuse a source for the same partition and bytes, and a series only for the same dated variant and byte-identical source.",
        "metric_policy": {"rating": "Arena Bradley–Terry rating; higher is better.",
            "agent_ips": "Retain signed IPS estimate and bounds on source scale; higher is favorable net improvement, including raw behaviors whose untransformed rate is lower-is-better. Agent IPS benchmarks remain distinct from manually captured percentage signals.",
            "agent_methodology_url": "https://arena.ai/blog/agent-arena-methodology/",
            "agent_interval": "Source card defines score_ci_lower/upper as 95% confidence bounds.",
            "rating_interval": "Retain rating_lower/upper as source bounds; confidence level is unstated and left null."},
        "duplicate_policy": "Exact published values, units, bounds, counts, and available setup fields identify repeated scores. Changed snapshots retain separate HF-pinned series, and Agent IPS remains distinct from percentage-style signals."}
    coverage["explicit_source_aliases"] = [
        {"normalized_source_label": label, "model_id": model_id, "effort": effort, "identity_basis": basis}
        for label, (model_id, effort, basis) in sorted(EXPLICIT_SOURCE_ALIASES.items())]
    coverage["reviewed_unmatched_examples"] = [
        {"source_label": "deepseek-r1-0528", "reason": "The captured OpenRouter catalog audit identifies this as the May 28 update, distinct from the canonical DeepSeek R1 model; not merged."},
        {"source_label": "GLM-5.2 / GLM-5.1 / GLM-5V-Turbo", "reason": "These labels are distinct source versions/families; the existing catalog has GLM-5.3 and GLM-5.3-Flash, so version similarity is insufficient."},
        {"source_label": "Qwen3.8-Max-0902", "reason": "The captured source label carries a dated model refresh tag; retained as unresolved because the catalog has only the undated release and no exact same-version entry."},
    ]
    existing_benchmarks = {b["id"]: b for b in dataset["benchmarks"]}
    sources = {row["id"]: row for row in dataset.get("sources", [])}
    series_by_benchmark = defaultdict(list)
    for row in dataset.get("series", []):
        series_by_benchmark[row["benchmark_id"]].append(row)
    prior_scores = defaultdict(list)
    for row in dataset["observations"]:
        if row.get("evaluator") == "Arena" and row.get("review_state") == "reviewed" and row.get("reported_at"):
            prior_scores[row["configuration_id"], row["benchmark_id"], row["reported_at"][:10]].append(row)
    mappings = {row["id"]: row for row in dataset.get("external_mappings", [])}
    mapped_labels = defaultdict(list)
    for row in mappings.values():
        mapped_labels[row["source_id"], row["external_id"]].append(row)
    staged_sources = set()
    benchmark_series = {}

    for partition, parquet_path in sorted(files.items()):
        table = pq.read_table(parquet_path)
        rows = table.to_pylist()
        if not rows:
            continue
        columns = set(rows[0])
        rating_kind = "rating" in columns
        score_field = "rating" if rating_kind else "score"
        lower_field = "rating_lower" if rating_kind else "score_ci_lower"
        upper_field = "rating_upper" if rating_kind else "score_ci_upper"
        count_field = "vote_count" if rating_kind else "observation_count"
        source_entry = next(entry for entry in file_manifest if entry["path"].split("/", 1)[0] == partition)
        source, source_revision, identical_revisions = snapshot_source(
            sources, partition, source_entry, revision, retrieved_at, list(rows[0]),
        )
        source_id = source["id"]
        coverage["partitions"].append({"partition": partition, "path": source_entry["path"], "sha256": source_entry["sha256"],
            "source_id": source_id, "source_reused": source_id in sources,
            "source_records": len(rows), "scored_records": sum(r.get(score_field) is not None for r in rows),
            "publish_dates": sorted({r.get("leaderboard_publish_date") for r in rows if r.get("leaderboard_publish_date")}),
            "categories": sorted({r.get("category") for r in rows if r.get("category")})})
        coverage["denominators"]["source_records"] += len(rows)
        coverage["denominators"]["scored_records"] += sum(r.get(score_field) is not None for r in rows)
        # An upstream label can appear twice for the same published metric
        # with different counts and ratings. Neither row identifies the run.
        # Count before comparing prior scores so input order cannot pick a winner.
        def metric_identity(row, partition=partition, score_field=score_field):
            _, effort, model_id, _ = resolve_source_model(row["model_name"], model_lookup)
            date = row.get("leaderboard_publish_date")
            if model_id and date and row.get(score_field) is not None:
                return model_id, effort, category_name(partition, row.get("category") or "overall", date)
            return None

        identities = Counter(map(metric_identity, rows))
        for row in rows:
            raw_name = row["model_name"]
            model_label, effort, model_id, identity_evidence = resolve_source_model(raw_name, model_lookup)
            record = {"partition": partition, "model_name": raw_name, "category": row.get("category"),
                      "leaderboard_publish_date": row.get("leaderboard_publish_date"), "source_metric_field": score_field,
                      "source_value": row.get(score_field), "source_lower_bound": row.get(lower_field),
                      "source_upper_bound": row.get(upper_field), "source_count": row.get(count_field),
                      "session_count": row.get("session_count"), "rank": row.get("rank"),
                      "source_variance": row.get("variance")}
            value = row.get(score_field)
            if value is None:
                coverage["decisions"].append({**record, "status": "no_score", "reason": "source score is null"})
                continue
            if model_id is None:
                coverage["decisions"].append({**record, "status": "unresolved_alias"})
                coverage["unresolved_aliases"].append({"source_model": raw_name, "normalized_base": norm(model_label),
                    "partition": partition, "category": row.get("category"),
                    "leaderboard_publish_date": row.get("leaderboard_publish_date"), "rows": 1})
                continue
            identity = metric_identity(row)
            if identity and identities[identity] > 1:
                coverage["decisions"].append({**record, "status": "ambiguous_source_rows",
                    "reason": "Multiple scored rows for this release, effort and published metric."})
                continue
            config_id = source_configs.get((raw_name, model_id, effort))
            source_config_id = f"arena_hf_{model_id}_{effort}"
            if config_id is None and source_config_id in configurations:
                config_id = source_config_id
            if config_id is None:
                key = (model_id, effort)
                if key not in created_configs:
                    cid = f"arena_hf_{model_id}_{effort if effort != 'unknown' else 'unknown'}"
                    mode = "unknown" if effort == "unknown" else "default" if effort == "default" else "disabled" if effort == "none" else "enabled"
                    created_configs[key] = {"id": cid, "model_id": model_id,
                        "reasoning_label": None if effort == "unknown" else effort, "mode": mode}
                config_id = created_configs[key]["id"]
            date = row.get("leaderboard_publish_date")
            if not date:
                coverage["decisions"].append({**record, "status": "excluded_missing_publish_date", "configuration_id": config_id})
                continue
            benchmark_id = category_name(partition, row.get("category") or "overall", date)
            agent_ips = partition.startswith("agent")
            stored_value = float(value)
            unit = "Arena rating points" if rating_kind else "IPS score"
            previous = prior_scores[config_id, benchmark_id, date]
            # Look across all published reports so an earlier alternate cannot mask a matching row.
            same_source = sorted(previous, key=lambda item: (item["source_id"] != source_id, item["id"]))
            decisions = [compare_prior(prior, record, unit) for prior in same_source]
            duplicate = next((item for item in decisions if item["status"] == "duplicate_identical"), None)
            if duplicate:
                coverage["decisions"].append({**record, **duplicate})
                continue
            prior_decision = next(iter(decisions), None)

            benchmark = existing_benchmarks.get(benchmark_id)
            if benchmark is None:
                name = BASE_CONFIG.get(partition, f"Arena {partition.replace('_', ' ').title()}")
                category = "agent" if agent_ips else partition.replace("_", " ")
                metric_name = "Arena rating (Bradley–Terry)" if rating_kind else "IPS estimate" if agent_ips else "IPS score"
                benchmark = {"id": benchmark_id, "family_id": f"arena_hf_{partition}_{norm(row.get('category') or 'overall').replace(' ', '_')}",
                    "name": f"{name} · {row.get('category') or 'Overall'}", "version": f"Leaderboard published {date}; pinned source revision {source_revision[:7]}",
                    "category": category, "modality": "text, tools" if agent_ips or partition == "webdev" else "text",
                    "metric_name": metric_name, "unit": unit, "direction": "higher",
                    "owner": "Arena", "documentation_url": "https://arena.ai/leaderboard"}
                existing_benchmarks[benchmark_id] = benchmark
                fragment["benchmarks"].append(benchmark)
            if benchmark["unit"] != unit:
                raise ValueError(f"Arena metric unit changed for {benchmark_id}")

            if source_id not in sources and source_id not in staged_sources:
                fragment["sources"].append(source)
                staged_sources.add(source_id)
            key = (benchmark_id, source_id)
            if key not in benchmark_series:
                existing_series = series_by_benchmark[benchmark_id]
                evaluation = snapshot_series(existing_series, benchmark_id, partition, date, source_revision, identical_revisions)
                benchmark_series[key] = evaluation["id"]
                if evaluation not in existing_series:
                    existing_series.append(evaluation)
                    fragment["series"].append(evaluation)
            series_id = benchmark_series[key]
            obs_id = f"o_{benchmark_id}_{config_id}_{source_id}"
            lo, hi = row.get(lower_field), row.get(upper_field)
            stored_lo, stored_hi = lo, hi
            uncertainty = None if lo is None and hi is None else {"kind": "published confidence interval",
                "confidence_level": 95 if not rating_kind else None, "lower_bound": stored_lo, "upper_bound": stored_hi,
                "note": "Exact source bounds retained; rating confidence level is not stated in the source card." if rating_kind else "The Arena dataset card defines these as 95% confidence bounds."}
            setup = {"upstream_model_id": raw_name, "reasoning_effort": effort, "category": row.get("category"),
                     "rank": row.get("rank"), "organization": row.get("organization"), "license": row.get("license"),
                     "source_metric_field": score_field, "source_value": value,
                     "source_lower_bound": lo, "source_upper_bound": hi,
                     "score_interpretation": "signed IPS estimate retained on the source scale" if agent_ips else None}
            if row.get("variance") is not None: setup["source_variance"] = row["variance"]
            if row.get(count_field) is not None: setup["source_count_name"] = "vote_count" if rating_kind else "observation_count"; setup["source_count"] = row[count_field]
            if row.get("session_count") is not None: setup["session_count"] = row["session_count"]
            fragment["observations"].append({"id": obs_id, "configuration_id": config_id, "benchmark_id": benchmark_id,
                "series_id": series_id, "value": stored_value, "unit": benchmark["unit"], "source_id": source_id,
                "locator": f"{partition} latest row {raw_name!r}, category={row.get('category')!r}, published {date}; {score_field}={value}",
                "evaluator": "Arena", "reporting_relationship": "evaluator_measurement", "reported_at": date + "T00:00:00Z",
                "uncertainty": uncertainty, "setup": setup, "review_state": "candidate"})
            mapped = mapped_labels[source_id, raw_name]
            if mapped:
                if any(item["internal_model_id"] != model_id or item["status"] != "reviewed" for item in mapped):
                    raise ValueError(f"Arena mapping requires review: {source_id} label {raw_name!r}")
            else:
                slug = re.sub(r"[^a-z0-9]+", "_", raw_name.lower()).strip("_")
                suffix = source_id.removeprefix(f"arena_hf_{partition}_")
                mapping_id = f"arena_{partition}_{slug}_{suffix}"
                if mapping_id in mappings:
                    label_hash = hashlib.sha256(raw_name.encode()).hexdigest()[:12]
                    mapping_id = f"{mapping_id}_{label_hash}"
                if mapping_id in mappings:
                    raise ValueError(f"Arena mapping ID is already assigned: {mapping_id}")
                mapping = {"id": mapping_id, "source_id": source_id, "external_id": raw_name,
                           "internal_model_id": model_id, "status": "reviewed",
                           "evidence": f"{identity_evidence} Exact effort={effort}."}
                mappings[mapping_id] = mapping
                mapped.append(mapping)
                fragment["external_mappings"].append(mapping)
            coverage["decisions"].append({**record, "status": "candidate_import", **(prior_decision or {}),
                                          "observation_id": obs_id})
    all_decisions = coverage["decisions"]
    status_counts: dict[str, dict[str, int]] = {}
    for decision in all_decisions:
        part = decision["partition"]
        bucket = status_counts.setdefault(part, {})
        bucket[decision["status"]] = bucket.get(decision["status"], 0) + 1
    alias_queue: dict[tuple[str, str], dict] = {}
    for item in coverage["unresolved_aliases"]:
        key = (item["partition"], item["source_model"])
        aggregate = alias_queue.setdefault(key, {"partition": item["partition"], "source_model": item["source_model"],
            "normalized_base": item["normalized_base"], "scored_records": 0, "categories": [], "publish_dates": []})
        aggregate["scored_records"] += 1
        if item.get("category") not in aggregate["categories"]: aggregate["categories"].append(item.get("category"))
        if item.get("leaderboard_publish_date") not in aggregate["publish_dates"]: aggregate["publish_dates"].append(item.get("leaderboard_publish_date"))
    config_queue: dict[tuple[str, str, str, str], dict] = {}
    for item in coverage["unresolved_configurations"]:
        key = (item["partition"], item["source_model"], item["model_id"], item["effort"])
        aggregate = config_queue.setdefault(key, {**item, "scored_records": 0})
        aggregate["scored_records"] += 1
    coverage["unresolved_aliases"] = list(alias_queue.values())
    coverage["unresolved_configurations"] = list(config_queue.values())
    coverage["status_counts_by_partition"] = status_counts
    # Full source rows are pinned and reproducible; retain detailed exclusions and value mismatches.
    coverage["decisions"] = [d for d in all_decisions if d["status"] in {
        "duplicate_identical", "preserved_alternate_source_snapshot", "unresolved_configuration", "excluded_missing_publish_date", "ambiguous_source_rows", "no_score"}]
    counts = {status: sum(part.get(status, 0) for part in status_counts.values()) for status in
              {status for part in status_counts.values() for status in part}}
    used_configurations = {row["configuration_id"] for row in fragment["observations"]}
    fragment["configurations"] = [row for row in created_configs.values() if row["id"] in used_configurations]
    coverage["unresolved_configurations"] = []
    coverage["counts"] = {**counts, "candidate_observations": len(fragment["observations"]),
        "benchmarks": len(fragment["benchmarks"]), "series": len(fragment["series"]),
        "unresolved_alias_labels": len(coverage["unresolved_aliases"]),
        "unresolved_configuration_labels": len(coverage["unresolved_configurations"]),
        "source_specific_configurations": len(fragment["configurations"])}
    return fragment, coverage


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=ROOT / "data/curated/dataset.json")
    parser.add_argument("--cache-dir", type=Path, default=Path("/tmp/arena-parquet"))
    parser.add_argument("--download", action="store_true", help="fetch all latest files at the pinned revision")
    parser.add_argument("--out", type=Path, default=ROOT / "data/expansion/arena-hf.json")
    parser.add_argument("--coverage", type=Path, default=ROOT / "data/expansion/arena-hf-coverage.json")
    args = parser.parse_args()
    manifest, files = source_files(args.cache_dir, args.download)
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    fragment, coverage = build(dataset, files, manifest)
    args.out.write_text(json.dumps(fragment, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    args.coverage.write_text(json.dumps(coverage, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
