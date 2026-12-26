"""Refresh only explicitly reviewed models.dev provider listings."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path

import httpx

from .collectors import SOURCES, response_payload

URL = SOURCES["models.dev"][1]
MAPPINGS = json.loads((Path(__file__).resolve().parents[1] / "data/mappings/models_dev_prices.json").read_text())


def listing(data: dict, mapping: dict) -> dict:
    provider = data[mapping["provider"]]
    model = provider["models"][mapping["upstream"]]
    if (provider["id"] != mapping["provider"] or provider["name"] != mapping["provider_name"]
            or any(model[k] != v for k, v in mapping["identity"].items())
            or model["limit"]["context"] != mapping["context"] or model.get("status") is not None):
        raise ValueError("Changed provider, model or context")
    cost = model["cost"]
    if (not isinstance(cost, dict) or not {"input", "output"} <= cost.keys()
            or cost.keys() - {"input", "output", "cache_read", "cache_write"}
            or any(type(v) not in (int, float) or not math.isfinite(v) or v <= 0 for v in cost.values())):
        raise ValueError("Unexpected price value or tiers")
    return {"id": provider["id"], "name": provider["name"], "models": {mapping["upstream"]: model}}


def apply_listing(dataset: dict, mid: str, evidence: dict) -> None:
    mapping = MAPPINGS[mid]
    provider, upstream = mapping["provider"], mapping["upstream"]
    rid = f"modelsdev:{provider}:{upstream}"
    route = next(r for r in dataset["routes"] if r["id"] == rid)
    quote = next(q for q in dataset["prices"] if q.get("route_id") == rid)
    source = next(s for s in dataset["sources"] if s["id"] == quote["source_id"])
    if (route["model_id"] != mid or route["upstream_model_id"] != upstream
            or route["provider"] != mapping["provider_name"] or source["id"] not in route["source_ids"]
            or source["url"] != URL or evidence["url"] != URL):
        raise ValueError("Unreviewed price identity")
    cost = listing(evidence["data"], mapping)["models"][upstream]["cost"]
    observed = evidence["retrieved_at"]
    if datetime.fromisoformat(observed) < datetime.fromisoformat(quote["observed_at"]):
        return
    for key in ("input", "output", "cache_read", "cache_write"):
        quote[f"{key}_price"] = str(cost[key]) if key in cost else None
    quote["observed_at"] = observed
    source.update(retrieved_at=observed, content_sha256=evidence["sha256"])


def refresh_listings(dataset: dict, staging: Path, client: httpx.Client | None) -> dict:
    # Cache each accepted extract separately so a partial response cannot redate another listing.
    path = staging / "models-dev-evidence.json"
    cache = json.loads(path.read_text()) if path.exists() else {}
    attempted = datetime.now(timezone.utc).isoformat()
    data = {}
    try:
        response = client.get(URL) if client else httpx.get(URL, timeout=30, follow_redirects=True)
        data, _ = response_payload(response, URL)
        digest = hashlib.sha256(response.content).hexdigest()
    except (httpx.HTTPError, ValueError):
        pass
    accepted = []
    for mid, mapping in MAPPINGS.items():
        if mid in cache:
            apply_listing(dataset, mid, cache[mid])
        try:
            row = listing(data, mapping)
        except (ValueError, KeyError, TypeError, OverflowError):
            continue
        evidence = {"url": URL, "retrieved_at": attempted, "sha256": digest, "data": {mapping["provider"]: row}}
        apply_listing(dataset, mid, evidence)
        cache[mid] = evidence
        accepted.append(mid)
    path.write_text(json.dumps(cache))
    status = "ok" if len(accepted) == len(MAPPINGS) else "partial" if accepted else "stale"
    feed = {"status": status, "attempted_at": attempted, "url": URL, "record_count": len(accepted),
            "retrieved_at": attempted if accepted else max((e["retrieved_at"] for e in cache.values()), default=None)}
    (staging / "models-dev-prices.json").write_text(json.dumps({"feeds": [feed]}))
    return {"status": status, "accepted": accepted, "missing": sorted(MAPPINGS.keys() - set(accepted))}
