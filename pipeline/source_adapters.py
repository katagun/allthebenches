"""Network-free importer adapters; all acquisition goes through an evidence archive.

Pinned suites remain pinned until their release/metric contracts are reviewed.
Unknown Vals identities and changed table contracts are reported, never guessed.
"""
from __future__ import annotations

from collections import Counter
from copy import deepcopy
import hashlib
from html.parser import HTMLParser
import json
import math
from pathlib import Path
import re
from typing import Protocol
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[1]


class Archive(Protocol):
    work: Path

    def fetch(self, url: str) -> Path: ...


class Tables(HTMLParser):
    """Extract displayed table cells and model links without executing source HTML."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.versions: set[str] = set()
        self.tables: list[list[dict]] = []
        self.table: list[dict] | None = None
        self.row: dict | None = None
        self.cell: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "astro-island":
            # Vals embeds its benchmark version in the serialized chart properties.
            props = json.loads(dict(attrs).get("props") or "{}")
            if "benchmarkView" in props and "metadata" in props["benchmarkView"][1]:
                version = props["benchmarkView"][1]["metadata"][1]["version"][1]
                if not isinstance(version, str) or not re.fullmatch(r"\d+(?:\.\d+)*", version):
                    raise ValueError(f"Invalid Vals benchmark version: {version}")
                self.versions.add(version)
        elif tag == "table":
            if self.table is not None:
                raise ValueError("Nested Vals tables require review")
            self.table = []
        elif tag == "tr" and self.table is not None:
            self.row = {"cells": [], "hrefs": [], "header": False}
        elif tag in {"td", "th"} and self.row is not None:
            self.cell = []
            self.row["header"] |= tag == "th"
        elif tag == "a" and self.row is not None:
            href = dict(attrs).get("href", "")
            if urlparse(href).path.startswith("/models/"):
                self.row["hrefs"].append(urlparse(href).path)

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in {"td", "th"} and self.cell is not None:
            self.row["cells"].append(" ".join("".join(self.cell).split()))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.table.append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            self.tables.append(self.table)
            self.table = None


def _vals_table_contract(slug: str, headers: list[str]) -> list[str]:
    """Allow reviewed presentation changes without changing score or protocol identity."""
    auxiliary = {"Input / Output Cost", "Input / Output Tokens", "Tokens / Test"}
    aliases = {"Duration / Test": "Duration"}
    if slug == "sage":
        aliases["Total Cost"] = "Cost In / Out"
    if slug == "voice-code-bench":
        aliases["TSR"] = "TSR ↑"
    if slug == "cua_bench":
        # Match the leaderboard column here. Preserve its original cost basis in the row evidence.
        aliases["Cost / 6 games"] = "Est. API cost"
    return [aliases.get(header, header) for header in headers if header not in auxiliary]


def _vals(archive: Archive, retrieved_at: str, dataset: dict) -> tuple[dict, dict]:
    from pipeline.vals_import import build_expansion, reconcile_refresh

    baseline = json.loads((ROOT / "data/expansion/vals-all-source-snapshot-2026-10-18.json").read_text())
    snapshot = deepcopy(baseline)
    snapshot["retrieved_at"] = retrieved_at
    snapshot["rows"] = []
    decisions = []
    # Only explicitly reviewed protocol fields distinguish repeated model entries.
    # Price, duration, rank and scores are measurements, never identity keys.
    def identity(slug, label, href, cells):
        return (slug, label, href, cells.get("Harness"), cells.get("Search Tool"))

    versions = {}
    contracts = {}
    for row in baseline["rows"]:
        key = identity(row["source_slug"], row["model_label"], row["model_page_href"], row["protocol_cells"])
        contracts.setdefault(key, []).append(row)
    for page in snapshot["pages"]:
        raw = archive.fetch(page["url"]).read_bytes()
        parser = Tables()
        parser.feed(raw.decode("utf-8"))
        slug = page["slug"]
        if len(parser.versions) > 1:
            raise ValueError(f"Conflicting Vals versions at {page['url']}")
        if parser.versions:
            versions[page["url"]] = next(iter(parser.versions))
        expected = _vals_table_contract(slug, page["table_headers"])
        matches = [table for table in parser.tables if table
                   and _vals_table_contract(slug, table[0]["cells"]) == expected]
        if len(matches) != 1:
            raise ValueError(f"Vals table contract drift at {page['url']}: expected one table with {expected}")
        headers = matches[0][0]["cells"]
        if len(headers) != len(set(headers)):
            raise ValueError(f"Duplicate Vals table headers: {page['url']}")
        page["table_headers"] = headers
        page["sha256"] = hashlib.sha256(raw).hexdigest()
        page["bytes"] = len(raw)
        rows = matches[0][1:]
        if not rows:
            raise ValueError(f"Empty Vals leaderboard: {page['url']}")
        identity_counts = Counter(
            identity(slug, r["cells"][headers.index("Model")], r["hrefs"][0],
                     dict(zip(headers, r["cells"], strict=True)))
            for r in rows if len(r["cells"]) == len(headers) and len(set(r["hrefs"])) == 1
        )
        for position, row in enumerate(rows, 1):
            cells = row["cells"]
            decision = {"page": page["slug"], "row": position, "cells": cells}
            if len(cells) != len(headers) or len(set(row["hrefs"])) > 1:
                raise ValueError(f"Vals row shape drift: {page['slug']} row {position}")
            fields = dict(zip(headers, cells, strict=True))
            label = fields["Model"]
            href = row["hrefs"][0] if row["hrefs"] else ""
            key = identity(slug, label, href, fields)
            if identity_counts[key] > 1 or len(contracts.get(key, [])) > 1:
                decisions.append({**decision, "status": "unresolved_duplicate_identity"})
                continue
            templates = contracts.get(key, [])
            if not templates:
                decisions.append({**decision, "status": "unresolved_identity"})
                continue
            template = templates[0]
            score_header = template["score_header"]
            if score_header == "TSR ↑" and slug == "voice-code-bench" and "TSR" in fields:
                score_header = "TSR"
            score = fields[score_header].strip()
            pattern = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)" + ("%" if template["unit"] == "%" else "")
            if re.fullmatch(pattern, score) is None:
                decisions.append({**decision, "status": "excluded_unreviewed_score_format"})
                continue
            value = float(score.rstrip("%"))
            if not math.isfinite(value) or (template["unit"] == "%" and not 0 <= value <= 100):
                raise ValueError(f"Invalid Vals score: {score}")
            item = deepcopy(template)
            item.update(value=value, raw_score=score, rank=fields["Rank"],
                        rank_population=len(rows), cells=cells,
                        protocol_cells={k: v for k, v in fields.items() if k not in {"Rank", "Model", score_header}},
                        locator=f"table row {position}; model link {href}; exact displayed score {score}")
            snapshot["rows"].append(item)
            decisions.append({**decision, "status": "candidate_import", "observation_id": item["observation_id"]})
    fragment = build_expansion(snapshot, dataset)
    if dataset.get("observations"):
        candidates = reconcile_refresh(fragment, dataset, versions)
        for decision in decisions:
            if decision["status"] == "candidate_import":
                original = decision["observation_id"]
                if original in candidates:
                    decision["observation_id"] = candidates[original]
                else:
                    decision["status"] = "already_reviewed"
    counts = Counter(d["status"] for d in decisions)
    return fragment, {"source": "Vals", "retrieved_at": retrieved_at, "decisions": decisions,
                      "table_headers": {page["slug"]: page["table_headers"] for page in snapshot["pages"]},
                      "versions": versions,
                      "counts": {"rows_seen": len(decisions), "candidate_observations": counts["candidate_import"],
                                 "already_reviewed": counts["already_reviewed"]},
                      "scope": "Reviewed pages and exact page/model/link contracts only; new identities require review."}


def collect_and_parse(source: str, archive: Archive, retrieved_at: str, dataset: dict) -> tuple[dict, dict]:
    """Fetch archived evidence and return candidate entities plus source coverage."""
    if source == "epoch":
        from pipeline.epoch_import import URL, stage
        mappings = json.loads((ROOT / "data/mappings/epoch_models.json").read_text())
        return stage(archive.fetch(URL).read_bytes(), mappings, retrieved_at, dataset)
    if source == "vals":
        return _vals(archive, retrieved_at, dataset)
    if source == "aa":
        from pipeline import aa_import as aa
        if any(dataset.get(key) != aa._CANONICAL.get(key) for key in ("models", "configurations", "benchmarks")):
            raise ValueError("AA adapter requires the current canonical dataset; custom identity contracts need review")
        raw = archive.fetch("https://artificialanalysis.ai/models/mistral-large-4").read_bytes()
        payload, model_array = aa.load_payload(raw)
        reviewed_ids = []
        fragment = aa.build_fragment(payload, raw, retrieved_at, model_array=model_array, reviewed_ids=reviewed_ids)
        models = aa._load_models(payload)
        decisions = []
        for row in models:
            model = aa._resolve_model(row)
            config = aa._resolve_configuration(row, model)[0] if model else None
            decisions.append({"source_model": row.get("slug"), "model_id": model,
                              "status": "mapped" if config else "unresolved_identity_or_configuration"})
        alternate_captures = [{"observation_id": obs["id"], "prior_observation_ids": obs["setup"]["prior_observation_ids"]}
                              for obs in fragment["observations"] if "prior_observation_ids" in obs["setup"]]
        return fragment, {"source": "Artificial Analysis", "decisions": decisions, "source_array": model_array,
                          "alternate_capture_candidates": alternate_captures,
                          "already_reviewed_ids": reviewed_ids,
                          "counts": {"source_models": len(models), "already_reviewed": len(reviewed_ids), "candidate_observations": len(fragment["observations"])},
                          "scope": "Reviewed metrics from public model records. The initialModels layout covers only the chart's initial selection and does not establish an Intelligence Index version."}
    if source == "arena":
        from pipeline import arena_import as arena
        info = json.loads(archive.fetch(f"https://huggingface.co/api/datasets/{arena.DATASET}").read_text())
        revision = info.get("sha", "")
        if not re.fullmatch(r"[0-9a-f]{40}", revision):
            raise ValueError("Arena API did not return an immutable revision")
        tree_url = f"https://huggingface.co/api/datasets/{arena.DATASET}/tree/{revision}?recursive=true&expand=false"
        listing = json.loads(archive.fetch(tree_url).read_text())
        entries = [e for e in listing if e.get("type") == "file" and "/latest-" in e.get("path", "")]
        if not entries:
            raise ValueError("Arena manifest contains no reviewed latest partitions")
        files = {}
        for entry in entries:
            url = f"{arena.REPO_URL}/resolve/{revision}/" + entry["path"]
            path = archive.fetch(url)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            expected = (entry.get("lfs") or {}).get("oid")
            if expected and expected != digest:
                raise ValueError(f"Arena checksum mismatch: {entry['path']}")
            partition = entry["path"].split("/", 1)[0]
            if partition in files:
                raise ValueError(f"Ambiguous Arena partition: {partition}")
            files[partition] = path
            entry["sha256"] = digest
            entry["retrieved_at"] = archive.captures[url]["retrieved_at"]
        fragment, coverage = arena.build(dataset, files, entries, revision=revision, retrieved_at=retrieved_at)
        coverage["retrieved_at"] = retrieved_at
        coverage["scope"] = "Current HF revision resolved once and archived at immutable SHA; new metrics remain review candidates."
        return fragment, coverage
    if source == "livebench":
        from pipeline import livebench_import as lb
        home_url = "https://livebench.ai/"
        homepage = archive.fetch(home_url).read_text()
        discovered_assets = re.findall(r'''\bsrc=["']([^"']*static/js/main\.[a-f0-9]+\.js)["']''', homepage)
        if len(discovered_assets) != 1:
            raise ValueError("LiveBench homepage must identify one frontend bundle")
        frontend_url = urljoin(home_url, discovered_assets[0])
        frontend = urlparse(frontend_url)
        if frontend.scheme != "https" or frontend.netloc != "livebench.ai" or not re.fullmatch(
            r"/static/js/main\.[a-f0-9]+\.js", frontend.path
        ):
            raise ValueError("LiveBench homepage references an unexpected frontend bundle")
        v2_urls = lb.V2_ARCHIVE_URLS if frontend_url == lb.FRONTEND_URL else lb.V2_RELEASE_URLS
        v2_table, v2_categories, v2_breakdown = v2_urls
        paths = [archive.fetch(url) for url in (lb.V1_URL, v2_table, lb.V1_CATEGORIES_URL, v2_categories, v2_breakdown)]
        js_path = archive.fetch(frontend_url)
        js = js_path.read_text()
        metadata = lb.extract_frontend_models(js)
        december = None
        if '"20261216"' in js or lb.DECEMBER_URLS[0] in getattr(archive, "previous", {}):
            december = (*[archive.fetch(url) for url in lb.DECEMBER_URLS], lb.december_identities(js))
        if not metadata:
            raise ValueError("LiveBench frontend model metadata was empty")
        archive.work.mkdir(parents=True, exist_ok=True)
        config = archive.work / "livebench-frontend-config.json"
        config.write_text(json.dumps({"v2_models": metadata, "source_url": frontend_url,
                                      "frontend_sha256": hashlib.sha256(js_path.read_bytes()).hexdigest()}, sort_keys=True))
        fragment, coverage = lb.build(dataset, *paths, config, retrieved_at=retrieved_at, v2_urls=v2_urls, december=december)
        coverage["scope"] = "Reviewed v1/v2 releases and live frontend metadata; new releases require contract review."
        coverage["discovered_frontend_assets"] = discovered_assets
        coverage["release_discovery_required"] = frontend_url != lb.FRONTEND_URL
        return fragment, coverage
    raise ValueError(f"Unknown source adapter: {source}")
