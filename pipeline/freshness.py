"""Read-only freshness and provenance reports for curated data, published prices and usage."""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timedelta, timezone
import hashlib
import json
from pathlib import Path
import sys
from typing import Any

import httpx

PRICE_MAX_AGE = timedelta(hours=48)
USAGE_MAX_AGE = timedelta(hours=48)
PERFORMANCE_MAX_AGE = timedelta(minutes=30)
FUTURE_TOLERANCE = timedelta(minutes=5)
DEFAULT_DATASET = Path("data/curated/dataset.json")
DEFAULT_REPORT = Path("freshness-report.json")


def _as_datetime(value: str | datetime | date | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        result = value
    elif isinstance(value, date):
        result = datetime.combine(value, time.min)
    else:
        try:
            result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if result.tzinfo is None:
        result = result.replace(tzinfo=timezone.utc)
    return result.astimezone(timezone.utc)


def price_quote_expired(observed_at: datetime, as_of: datetime) -> bool:
    """Use the same 48-hour boundary as the comparison UI."""
    observed = _as_datetime(observed_at)
    moment = _as_datetime(as_of)
    assert observed is not None and moment is not None
    return moment - observed >= PRICE_MAX_AGE


def build_report(raw: dict[str, Any], as_of: datetime) -> dict[str, Any]:
    """Analyze a dataset-shaped object; ``as_of`` makes checks deterministic."""
    now = _as_datetime(as_of)
    assert now is not None
    sources = {item.get("id"): item for item in raw.get("sources", []) if item.get("id")}
    missing_provenance: list[dict[str, str]] = []
    issues: list[dict[str, str]] = []
    price_rows = raw.get("prices", [])
    usage_rows = raw.get("usage", [])

    def provenance(kind: str, row: dict[str, Any], required_time: str) -> None:
        row_id = str(row.get("id", "<missing id>"))
        source_id = row.get("source_id")
        source = sources.get(source_id)
        missing = []
        if not source_id:
            missing.append("source_id")
        elif source is None:
            missing.append(f"source record {source_id!r}")
        else:
            for field in ("url", "title", "publisher"):
                if not source.get(field):
                    missing.append(f"source.{field}")
        if not row.get(required_time):
            missing.append(required_time)
        if missing:
            missing_provenance.append({"record_type": kind, "record_id": row_id,
                                       "missing": ", ".join(missing)})

    stale_count = 0
    future_count = 0

    def current_record(kind: str, row: dict[str, Any], timestamp: datetime | None,
                       max_age: timedelta) -> dict[str, Any]:
        nonlocal stale_count, future_count
        age = now - timestamp if timestamp else None
        future = age is not None and age < -FUTURE_TOLERANCE
        stale = age is None or age > max_age or (kind == "price" and age == max_age)
        stale_count += stale
        future_count += future
        if stale:
            issues.append({"record_type": kind, "record_id": str(row.get("id", "<missing id>")),
                           "reason": f"missing or older than {int(max_age.total_seconds() / 60)} minutes"
                           if max_age < timedelta(hours=1) else "missing or older than 48 hours"})
        if future:
            issues.append({"record_type": kind, "record_id": str(row.get("id", "<missing id>")),
                           "reason": "timestamp is more than five minutes in the future"})
        return {"id": row.get("id"), "age_minutes": round(age.total_seconds() / 60, 2) if age is not None else None,
                "stale": stale, "future": future}

    prices = []
    for row in price_rows:
        provenance("price", row, "observed_at")
        item = current_record("price", row, _as_datetime(row.get("observed_at")), PRICE_MAX_AGE)
        item["route_id"] = row.get("route_id")
        prices.append(item)

    last_known_prices = []
    for row in raw.get("last_known_prices", []):
        provenance("last_known_price", row, "observed_at")
        observed = _as_datetime(row.get("observed_at"))
        if observed is None or not price_quote_expired(observed, now):
            issues.append({"record_type": "last_known_price", "record_id": row["id"],
                           "reason": "last-known quote must have an observation at least 48 hours old"})
        last_known_prices.append({"id": row["id"], "route_id": row.get("route_id"), "observed_at": row.get("observed_at")})

    usage = []
    for row in usage_rows:
        provenance("usage", row, "period_end")
        observed = _as_datetime(row.get("source_as_of")) or _as_datetime(row.get("period_end"))
        item = current_record("usage", row, observed, USAGE_MAX_AGE)
        item["platform"] = row.get("platform")
        usage.append(item)

    performance = []
    for row in raw.get("performance", []):
        provenance("performance", row, "observed_at")
        item = current_record("performance", row, _as_datetime(row.get("observed_at")), PERFORMANCE_MAX_AGE)
        item.update({"route_id": row.get("route_id"), "metric": row.get("metric"),
                     "percentile": row.get("percentile"), "sample_window_seconds": row.get("sample_window_seconds")})
        performance.append(item)

    observation_sources = {row.get("source_id") for row in raw.get("observations", []) if row.get("source_id")}
    history = []
    for source_id in sorted(observation_sources):
        source = sources.get(source_id, {})
        source_date = _as_datetime(source.get("published_at")) or _as_datetime(source.get("retrieved_at"))
        history.append({"source_id": source_id,
                        "age_days": round((now - source_date).total_seconds() / 86400, 2) if source_date else None,
                        "as_of": source_date.isoformat().replace("+00:00", "Z") if source_date else None,
                        "expiry": None})
    return {
        "as_of": now.isoformat().replace("+00:00", "Z"),
        "policy": {"price_max_age_hours": 48, "usage_max_age_hours": 48,
                   "performance_max_age_minutes": 30, "future_tolerance_minutes": 5},
        "mutable_data": {"prices": prices, "usage": usage, "performance": performance},
        "last_known_prices": last_known_prices,
        "issues": issues,
        "missing_provenance": missing_provenance,
        "historical_benchmark_sources": history,
        "stale_count": stale_count,
        "future_count": future_count,
        "missing_provenance_count": len(missing_provenance),
    }


def published_prices(market: dict, sources: list) -> dict:
    prices = market["prices"]
    last_known = market.get("last_known_prices", [])
    if not isinstance(prices, list) or not prices or not isinstance(last_known, list) or not isinstance(sources, list):
        raise ValueError("Published snapshot has no current price records or an invalid price archive or source list")
    ids = [row["id"] for row in prices + last_known]
    if len(set(ids)) != len(ids):
        raise ValueError("Published price observations must appear exactly once")
    return {"prices": prices, "last_known_prices": last_known, "sources": sources, "usage": market.get("usage", [])}


def check_published_prices(market: dict, sources: list, as_of: datetime) -> dict:
    return build_report(published_prices(market, sources), as_of)


def load_deployed_prices(client: httpx.Client, data_url: str) -> tuple[dict, str]:
    base = data_url.rstrip("/")

    def fetch(name: str) -> httpx.Response:
        response = client.get(f"{base}/{name}", headers={"Cache-Control": "no-cache"})
        response.raise_for_status()
        return response

    # A deployment can replace the files after we read the manifest. Retry the
    # whole snapshot, and only report prices, usage and provenance from matching bytes.
    for attempt in range(2):
        try:
            manifest = fetch("manifest.json").json()
            snapshot_id = manifest["snapshot_id"]
            if not isinstance(snapshot_id, str) or not snapshot_id:
                raise ValueError("Deployed manifest has no snapshot ID")
            payloads = {}
            for filename in ("market.json", "details.json"):
                response = fetch(filename)
                expected = manifest["files"][filename]
                if (len(response.content) != expected["bytes"]
                        or hashlib.sha256(response.content).hexdigest() != expected["sha256"]):
                    raise ValueError(f"Deployed {filename} does not match manifest {snapshot_id}")
                payloads[filename] = response.json()
            return published_prices(payloads["market.json"], payloads["details.json"]["sources"]), snapshot_id
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            if attempt == 1:
                raise
    raise AssertionError("unreachable")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--input", type=Path, default=DEFAULT_DATASET)
    inputs.add_argument("--deployed-data-url", help="Published data directory to check for price and usage freshness")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--as-of", help="UTC instant for deterministic checks (ISO 8601)")
    args = parser.parse_args(argv)
    try:
        if args.as_of:
            moment = _as_datetime(args.as_of)
            if moment is None:
                raise ValueError(f"invalid --as-of ISO 8601 datetime: {args.as_of}")
        else:
            moment = datetime.now(timezone.utc)
        if args.deployed_data_url:
            with httpx.Client(timeout=30, follow_redirects=True) as client:
                raw, snapshot_id = load_deployed_prices(client, args.deployed_data_url)
        else:
            raw = json.loads(args.input.read_text(encoding="utf-8"))
        report = build_report(raw, moment)
    except Exception as exc:
        print(f"Freshness check failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    if args.deployed_data_url:
        prices = report["mutable_data"]["prices"]
        current = sum(not item["stale"] and not item["future"] for item in prices)
        report["deployed_snapshot"] = {"id": snapshot_id, "data_url": args.deployed_data_url,
                                       "price_count": len(prices), "current_price_count": current,
                                       "last_known_price_count": len(report["last_known_prices"])}
        print(f"Deployed snapshot {snapshot_id}: {current}/{len(prices)} published price records within the freshness window")
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Freshness report: {args.report}; stale mutable records={report['stale_count']}; future timestamps={report['future_count']}; missing provenance={report['missing_provenance_count']}")
    return 1 if report["issues"] or report["missing_provenance_count"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
