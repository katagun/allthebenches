"""Distinguish captures of reused OpenRouter endpoint IDs."""
from datetime import datetime, timezone

MISTRAL_LARGE_4 = "mistralai/mistral-large-4-0"


def route_prefix(upstream: str, envelope: dict) -> str:
    """Only the reviewed October archive can address the retired preview."""
    if upstream != MISTRAL_LARGE_4 or envelope.get("status") != "ok":
        return ""
    captured = datetime.fromisoformat(envelope["retrieved_at"])
    if captured.tzinfo is None:
        raise ValueError("Expected a dated Mistral endpoint capture")
    if (captured == datetime.fromisoformat("2026-10-24T17:33:41.343130+00:00")
            and envelope.get("sha256") == "80c56a5bde96fcaa9325bb176ce501651c91318ff3fd9d41f6ed04e4c2eba727"):
        return "preview:"
    # Neither a day-only transition date nor a reused slug identifies the release on October 29.
    if captured < datetime(2026, 10, 30, tzinfo=timezone.utc):
        raise ValueError("Unreviewed Mistral preview or transition capture")
    return ""
