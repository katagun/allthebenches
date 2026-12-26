from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from .build import build, export_schema, load_dataset
from .collectors import SOURCES, collect, collect_openrouter_endpoints
from .feed_health import feed_health
from .reconcile import candidate_openrouter_ids, write_reconciliation_proposal


def discovery_ok(result: dict) -> bool:
    # Usage is optional. Missing or invalid model catalogs must still fail.
    if result["status"] == "ok":
        return True
    if result["source"] == "openrouter" and result["status"] == "partial":
        failed = [f["url"] for f in result["feeds"] if f["status"] != "ok"]
        if failed == [SOURCES["openrouter"][1]]:
            print("::warning::OpenRouter daily usage unavailable. Review the retained staging evidence.")
            return True
    return False


def endpoints_ok(result: dict, staging: Path) -> bool:
    if result["status"] == "ok":
        return True
    path = staging / "openrouter.json"
    if not path.exists() or not any(a["status"] == "ok" for a in result["attempts"]):
        return False
    catalog = next((f for f in json.loads(path.read_text())["feeds"]
                    if f["url"] == SOURCES["openrouter"][0] and f["status"] == "ok"), None)
    if not catalog:
        return False
    listed = {row["id"] for row in catalog["data"]["data"]}
    # Only the reviewed historical IDs confirmed absent from the live catalog
    # may return a missing endpoint. Keep attempting them and retain timestamps.
    historical = {"deepseek/deepseek-r1", "dots-studio/dots-3-note-preview:free", "openai/gpt-4"}
    good = True
    for attempt in result["attempts"]:
        if attempt["status"] == "ok":
            continue
        mid = attempt["model_id"]
        row = result["endpoints"][mid]
        missing = row.get("http_status") in (404, 410) or (
            row.get("refresh_error", row.get("error")) == "empty or invalid feed collection")
        if attempt["status"] == "partial":
            print(f"::warning::Reduced endpoint coverage for {mid}. Retained the complete baseline.")
        elif mid in historical and mid not in listed and missing:
            print(f"::warning::No current listing or endpoints for {mid}.")
        else:
            print(f"Endpoint collection failed for {mid}.")
            good = False
    return good


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="benches")
    sub = parser.add_subparsers(dest="command", required=True)
    validate = sub.add_parser("validate", help="validate curated dataset")
    validate.add_argument("--input", type=Path, default=Path("data/curated/dataset.json"))
    build_cmd = sub.add_parser("build", help="build static output from local curated data")
    build_cmd.add_argument("--input", type=Path, default=Path("data/curated/dataset.json"))
    build_cmd.add_argument("--output", type=Path, default=Path("web/public/data"))
    build_cmd.add_argument("--offline", action="store_true", help="preserve published feed metadata; ignore local staging files")
    schema_cmd = sub.add_parser("schema", help="regenerate JSON Schema and TypeScript declarations")
    schema_cmd.add_argument("--root", type=Path, default=Path.cwd())
    collect_cmd = sub.add_parser("collect", help="stage metadata feeds; never edits curated records")
    collect_cmd.add_argument("--source", choices=[*SOURCES, "all"], required=True)
    collect_cmd.add_argument("--staging", type=Path, default=Path("data/staging"))
    endpoints_cmd = sub.add_parser("collect-endpoints", help="collect endpoint quotes for reviewed routes and exact catalog-matched IDs")
    endpoints_cmd.add_argument("--input", type=Path, default=Path("data/curated/dataset.json"))
    endpoints_cmd.add_argument("--staging", type=Path, default=Path("data/staging"))
    reconcile_cmd = sub.add_parser("reconcile", help="write review-only metadata proposal from staged feeds")
    reconcile_cmd.add_argument("--input", type=Path, default=Path("data/curated/dataset.json"))
    reconcile_cmd.add_argument("--staging", type=Path, default=Path("data/staging"))
    reconcile_cmd.add_argument("--output", type=Path, default=Path("data/staging/reconciliation-proposal.json"))
    args = parser.parse_args(argv)
    try:
        if args.command == "validate":
            dataset = load_dataset(args.input)
            print(f"Valid dataset: {len(dataset.models)} models, {len(dataset.observations)} observations")
        elif args.command == "build":
            dataset = load_dataset(args.input)
            feeds = None
            staging = Path("data/staging")
            if not args.offline and staging.exists():
                feeds = feed_health(staging)
            manifest = build(dataset, args.output, feeds)
            export_schema(Path.cwd())
            print(manifest["snapshot_id"])
        elif args.command == "schema":
            export_schema(args.root)
            print("Wrote schemas/dataset.schema.json and web/src/generated/dataset.ts")
        elif args.command == "collect":
            sources = list(SOURCES) if args.source == "all" else [args.source]
            failures = 0
            for source in sources:
                result = collect(source, args.staging)
                print(f"{source}: {result['status']}")
                failures += not discovery_ok(result)
            return 1 if failures else 0
        elif args.command == "collect-endpoints":
            ids = candidate_openrouter_ids(args.input, args.staging)
            if not ids:
                print("No reviewed route IDs or exact catalog-backed candidates exist.")
                return 1
            result = collect_openrouter_endpoints(ids, args.staging, retain_partial=True)
            print(f"{result['status']}: {len(result['endpoints'])} endpoint detail records")
            return 0 if endpoints_ok(result, args.staging) else 1
        elif args.command == "reconcile":
            result = write_reconciliation_proposal(args.input, args.staging, args.output)
            print(f"Wrote review-only proposal for {len(result['models'])} models and {len(result['labs'])} labs to {args.output}")
    except Exception as exc:
        print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
