"""Corroborate two exact AIHubMix gateway listings with their USD unit guides."""
from datetime import datetime, timezone
from decimal import Decimal
import hashlib
import json
from pathlib import Path
import re

import httpx

CATALOG = "https://aihubmix.com/api/v1/models?type=llm&sort_by=order"
MODELS = {
    "llama31_405b_instruct": ("llama-3.1-405b-instruct", "Llama 3.1 405B Instruct", "Meta", 11),
    "deepseek_r1_distill_qwen_7b": ("deepseek-ai/DeepSeek-R1-Distill-Qwen-7B", "DeepSeek R1 Distill Qwen 7B", "DeepSeek", 7),
}


def guide_url(upstream: str) -> str:
    return f"https://aihubmix.com/model/{upstream}/llms.txt"


def rates(mid: str, listing: dict, guide: str) -> dict:
    upstream, name, developer, developer_id = MODELS[mid]
    expected = {"model_id": upstream, "model_name": name, "developer_id": developer_id,
                "types": "llm", "retire_stage": "active", "pricing_source": "legacy_ratio"}
    if any(listing.get(k) != v for k, v in expected.items()) or set(listing["pricing"]) != {"input", "output"}:
        raise ValueError("Listing or billing structure changed")
    lines = guide.splitlines()
    if f"Model id on AIHubMix: `{upstream}`" not in lines or f"- Developer: {developer}" not in lines:
        raise ValueError("Guide identity changed")
    line, = [s for s in lines if s.startswith("- Pricing")]
    match = re.fullmatch(r"- Pricing \(USD per 1M tokens\): \$(\d+(?:\.\d+)?) input, \$(\d+(?:\.\d+)?) output", line)
    if not match:
        raise ValueError("Unexpected billing unit")
    prices = {}
    for key, value in zip(("input", "output"), match.groups(), strict=True):
        listed = listing["pricing"][key]
        if type(listed) not in (int, float) or Decimal(value) <= 0 or Decimal(str(listed)) != Decimal(value):
            raise ValueError("Mismatched gateway rate")
        prices[key + "_price"] = value
    return prices


def refresh_gateway(dataset: dict, staging: Path, client: httpx.Client | None) -> dict:
    path = staging / "aihubmix-evidence.json"
    cache = json.loads(path.read_text()) if path.exists() else {}
    attempted = datetime.now(timezone.utc).isoformat()

    def get(url):
        response = client.get(url) if client else httpx.get(url, timeout=30)
        response.raise_for_status()
        return response

    rows = []
    try:
        response = get(CATALOG)
        data = response.json()
        if isinstance(data, dict) and data.get("success") is True and isinstance(data.get("data"), list):
            rows = data["data"]
    except (httpx.HTTPError, ValueError):
        pass
    accepted = []
    blocked = set(cache.pop("blocked", []))
    for mid, (upstream, *_) in MODELS.items():
        rid = "aihubmix:" + upstream
        route, = [r for r in dataset["routes"] if r["id"] == rid]
        quote, = [q for q in dataset["prices"] if q.get("route_id") == rid]
        source, = [s for s in dataset["sources"] if s["id"] == quote["source_id"]]
        url = guide_url(upstream)
        if (route["model_id"] != mid or route["upstream_model_id"] != upstream or route["provider"] != "AIHubMix"
                or source["id"] not in route["source_ids"] or source["url"] != url):
            raise ValueError("Unreviewed gateway route")
        matches = [r for r in rows if isinstance(r, dict) and r.get("model_id") == upstream]
        if rows:
            blocked.add(mid)
        try:
            row, = matches
            guide = get(url).content.decode("utf-8")
            rates(mid, row, guide)
            cache[mid] = {"listing": row, "guide": guide, "retrieved_at": attempted}
            accepted.append(mid)
            blocked.discard(mid)
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            # A changed or absent listing cannot establish a current offer.
            # Retain the prior timestamp and remember withdrawals across outages.
            pass
        route["availability"] = "unknown" if mid in blocked else "listed"
        if mid in cache:
            evidence = cache[mid]
            stamp = evidence["retrieved_at"]
            if datetime.fromisoformat(stamp) >= datetime.fromisoformat(quote["observed_at"]):
                quote.update(rates(mid, evidence["listing"], evidence["guide"]), observed_at=stamp)
                source.update(retrieved_at=stamp, content_sha256=hashlib.sha256(evidence["guide"].encode()).hexdigest())
    path.write_text(json.dumps({**cache, "blocked": sorted(blocked)}))
    status = "ok" if len(accepted) == len(MODELS) else "partial" if accepted else "stale"
    feed = {"status": status, "attempted_at": attempted, "url": CATALOG, "record_count": len(accepted),
            "retrieved_at": max((e["retrieved_at"] for e in cache.values()), default=None)}
    (staging / "aihubmix.json").write_text(json.dumps({"feeds": [feed]}))
    return {"status": status, "accepted": accepted, "missing": sorted(MODELS.keys() - set(accepted))}
