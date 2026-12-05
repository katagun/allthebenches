from datetime import datetime, timezone
import hashlib
import json

import httpx
import pytest

from pipeline.freshness import build_report, load_deployed_prices, main


AS_OF = datetime(2026, 10, 17, 12, tzinfo=timezone.utc)


def _raw(price_time="2026-10-17T11:00:00Z", usage_as_of="2026-10-17T10:00:00Z"):
    return {
        "sources": [
            {"id": "market", "url": "https://example.test/market", "title": "Market",
             "publisher": "Example", "published_at": "2020-01-01T00:00:00Z"},
            {"id": "benchmark", "url": "https://example.test/bench", "title": "Paper",
             "publisher": "Lab", "published_at": "2020-01-01T00:00:00Z"},
        ],
        "prices": [{"id": "p1", "route_id": "r1", "source_id": "market", "observed_at": price_time}],
        "usage": [{"id": "u1", "platform": "example", "source_id": "market",
                   "period_end": "2026-10-17", "source_as_of": usage_as_of}],
        "observations": [{"id": "o1", "source_id": "benchmark"}],
    }


def test_recent_mutable_records_pass_and_historical_sources_are_age_only():
    report = build_report(_raw(), AS_OF)
    assert report["stale_count"] == 0
    assert report["missing_provenance_count"] == 0
    historical = report["historical_benchmark_sources"][0]
    assert historical["source_id"] == "benchmark"
    assert historical["age_days"] > 2000
    assert historical["expiry"] is None
    assert report["issues"] == []


def test_stale_price_and_usage_fail_independently():
    raw = _raw("2026-10-15T11:59:00Z", "2026-10-15T11:59:00Z")
    report = build_report(raw, AS_OF)
    assert report["stale_count"] == 2
    assert all(item["stale"] for item in report["mutable_data"]["prices"] + report["mutable_data"]["usage"])


def test_missing_source_metadata_and_timestamp_are_reported():
    raw = _raw()
    raw["sources"][0]["url"] = ""
    raw["prices"][0]["observed_at"] = None
    raw["usage"][0]["source_id"] = "unknown"
    report = build_report(raw, AS_OF)
    assert report["missing_provenance_count"] == 2
    assert {row["record_type"] for row in report["missing_provenance"]} == {"price", "usage"}
    assert all("reason" not in row for row in report["missing_provenance"])


def test_performance_window_and_future_timestamps_are_checked():
    raw = _raw()
    raw["performance"] = [
        {"id": "perf-old", "route_id": "r1", "source_id": "market",
         "observed_at": "2026-10-17T11:29:00Z", "metric": "latency", "percentile": "p50",
         "sample_window_seconds": 1800},
        {"id": "perf-future", "route_id": "r1", "source_id": "market",
         "observed_at": "2026-10-17T12:06:00Z", "metric": "latency", "percentile": "p50",
         "sample_window_seconds": 1800},
    ]
    report = build_report(raw, AS_OF)
    assert report["stale_count"] == 1
    assert report["future_count"] == 1
    assert {item["reason"] for item in report["issues"]} == {
        "missing or older than 30 minutes", "timestamp is more than five minutes in the future"
    }


def test_invalid_explicit_as_of_fails(tmp_path):
    data = tmp_path / "dataset.json"
    data.write_text("{}", encoding="utf-8")
    assert main(["--input", str(data), "--report", str(tmp_path / "report.json"), "--as-of", "not-a-date"]) == 1
    assert not (tmp_path / "report.json").exists()


def _deployed_files(raw):
    files = {
        "market.json": json.dumps({key: raw[key] for key in ("prices", "usage", "performance")}).encode(),
        "details.json": json.dumps({"sources": raw["sources"], "observations": raw["observations"]}).encode(),
    }
    files["manifest.json"] = json.dumps({
        "snapshot_id": "deployed-test-id",
        "files": {name: {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()} for name, data in files.items()},
    }).encode()
    return files


def test_deployed_mode_retries_a_mixed_snapshot_and_checks_only_prices(tmp_path, monkeypatch):
    raw = _raw(usage_as_of="2020-01-01T00:00:00Z")
    raw["performance"] = [{"id": "old-perf", "observed_at": "2020-01-01T00:00:00Z"}]
    files = _deployed_files(raw)
    requests = []

    def respond(request):
        filename = request.url.path.rsplit("/", 1)[-1]
        requests.append(filename)
        body = b'{"prices": []}' if requests == ["manifest.json", "market.json"] else files[filename]
        return httpx.Response(200, content=body)

    client = httpx.Client(transport=httpx.MockTransport(respond))
    monkeypatch.setattr("pipeline.freshness.httpx.Client", lambda **_: client)
    output = tmp_path / "report.json"
    assert main(["--deployed-data-url", "https://example.test/data/", "--report", str(output),
                 "--as-of", AS_OF.isoformat()]) == 0
    report = json.loads(output.read_text())
    assert requests == ["manifest.json", "market.json", "manifest.json", "market.json", "details.json"]
    assert report["deployed_snapshot"]["id"] == "deployed-test-id"
    assert report["deployed_snapshot"]["current_price_count"] == 1
    assert report["mutable_data"]["usage"] == report["mutable_data"]["performance"] == []


def test_deployed_prices_fail_if_provenance_snapshot_hash_never_matches():
    raw = _raw()
    raw["performance"] = []
    files = _deployed_files(raw)
    files["details.json"] += b" "

    def respond(request):
        return httpx.Response(200, content=files[request.url.path.rsplit("/", 1)[-1]])

    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        with pytest.raises(ValueError, match="Deployed details.json does not match manifest"):
            load_deployed_prices(client, "https://example.test/data/")


@pytest.mark.parametrize('active, archive, expected', [
    ('2026-10-17T11:00:00Z', '2026-10-15T12:00:00Z', 0),
    ('2026-10-15T12:00:00Z', '2026-10-15T11:59:00Z', 1),
    ('2026-10-17T11:00:00Z', '2026-10-17T11:00:00Z', 1),
])
def test_deployed_archive_keeps_expired_quotes_and_still_rejects_stale_active_prices(
    tmp_path, monkeypatch, active, archive, expected
):
    raw = _raw(active)
    raw['performance'] = []
    raw['last_known_prices'] = [raw['prices'][0] | {'id': 'historical', 'observed_at': archive}]
    files = _deployed_files(raw)
    market = json.loads(files['market.json'])
    files['market.json'] = json.dumps(market | {'last_known_prices': raw['last_known_prices']}).encode()
    manifest = json.loads(files['manifest.json'])
    manifest['files']['market.json'] = {
        'bytes': len(files['market.json']), 'sha256': hashlib.sha256(files['market.json']).hexdigest(),
    }
    files['manifest.json'] = json.dumps(manifest).encode()

    def respond(request):
        return httpx.Response(200, content=files[request.url.path.rsplit('/', 1)[-1]])

    client = httpx.Client(transport=httpx.MockTransport(respond))
    monkeypatch.setattr('pipeline.freshness.httpx.Client', lambda **_: client)
    output = tmp_path / 'report.json'
    assert main(['--deployed-data-url', 'https://example.test/data/', '--report', str(output),
                 '--as-of', AS_OF.isoformat()]) == expected
    report = json.loads(output.read_text())
    assert report['deployed_snapshot']['last_known_price_count'] == 1
    assert report['last_known_prices'][0]['observed_at'] == archive
