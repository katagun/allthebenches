"""Compact publication metadata; raw discovery payloads stay in staging."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .collectors import SOURCES


def feed_health(staging: Path) -> list[dict[str, Any]]:
    rows = []
    extras = [s for s in ("alibaba", "models-dev-prices", "aihubmix") if (staging / f"{s}.json").exists()]
    for source in [*SOURCES, "openrouter-endpoints", *extras]:
        path = staging / f"{source}.json"
        if not path.exists():
            rows.append({"source_id": source, "status": "unknown"})
            continue
        try:
            envelope = json.loads(path.read_text())
            if source == "openrouter-endpoints":
                partial = envelope.get("partial_endpoints", {})
                feeds = []
                for model, feed in envelope.get("endpoints", {}).items():
                    latest = partial.get(model)
                    if latest and latest.get("attempted_at") == feed.get("attempted_at"):
                        feed = {**latest, "status": "partial"}
                    feeds.append(feed)
            else:
                feeds = envelope["feeds"]
            if not feeds:
                raise ValueError("empty envelope")
            for feed in feeds:
                status = feed.get("status", "unknown")
                # Legacy envelopes can retain ok children after a failed attempt.
                if envelope.get("status") == "stale" and status == "ok":
                    status = "stale"
                rows.append({"source_id": source, "url": feed.get("url"), "status": status,
                             "as_of": feed.get("retrieved_at") or envelope.get("retrieved_at"),
                             "attempted_at": feed.get("attempted_at") or envelope.get("attempted_at") or envelope.get("last_attempt_at"),
                             "record_count": feed.get("record_count"),
                             "error": "Refresh rejected or failed; last accepted data retained." if status == "stale"
                             else "Only verified listings in the partial response were refreshed." if status == "partial"
                             else "Collection failed." if status == "error" else None})
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            rows.append({"source_id": source, "status": "error", "error": "Invalid staging envelope."})
    return rows
