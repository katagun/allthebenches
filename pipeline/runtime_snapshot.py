"""Compact comparison payload; full provenance remains available on demand."""
import hashlib
import json
from pathlib import Path


def write_runtime_snapshot(output: Path, payloads: dict, manifest: dict) -> None:
    def compact(value):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()

    details = payloads['details.json']
    # Performance is used only on model detail pages, which already load evidence.
    evidence = compact({**details, "route_performance": payloads["market.json"]["performance"]})
    filename = f"evidence-{hashlib.sha256(evidence).hexdigest()[:16]}.json"
    for old in output.glob('evidence-*.json'):
        if old.name != filename:
            old.unlink()
    (output / filename).write_bytes(evidence)
    catalog = dict(payloads['catalog.json'])
    # Per-model saturation evidence is archival; the UI uses the assessment summary.
    catalog['saturation'] = [{**assessment, 'evidence': []} for assessment in catalog['saturation']]
    # Adjacent series IDs share long prefixes. Assessments are looked up by
    # benchmark and series, so grouping them saves space without changing order in the catalog file.
    catalog['saturation'].sort(key=lambda row: row.get('series_id') or '')

    def positions(records):
        return {record['id']: index for index, record in enumerate(records)}

    configurations = positions(catalog['configurations'])
    benchmarks = positions(catalog['benchmarks'])
    series = positions(details['series'])
    observation_positions = positions(details['observations'])
    units = {}
    setups = {}

    def references(record):
        series_id = record.get('series_id')
        return (configurations[record['configuration_id']], benchmarks[record['benchmark_id']],
                series[series_id] if series_id is not None else None)

    def unit_position(unit):
        return units.setdefault(unit, len(units)) if unit is not None else None

    # Column order matches IndexedObservation in web/src/data/snapshots.ts.
    # Keeping similar values together makes the startup file compress well.
    columns = [[] for _ in range(9)]
    suffixes = {}
    for record in details['observations']:
        # Keep every key and unknown marker for completeness and evidence filtering.
        setup = compact({
            key: value if value is None or isinstance(value, str) and value in ('unknown', 'not reported', 'not stated')
            else True for key, value in record.get('setup', {}).items()
        })
        # Many report IDs repeat the full benchmark and configuration keys.
        # Encode only exact matches. Literal strings need no escaping.
        prefix = f"o_{record['benchmark_id']}_{record['configuration_id']}"
        report_id = record['id']
        if report_id.startswith(prefix):
            report_id = suffixes.setdefault(report_id[len(prefix):], len(suffixes))
        row = (report_id, *references(record), record.get('review_state'), record['reporting_relationship'],
               setups.setdefault(setup, len(setups)), record['value'], unit_position(record['unit']))
        for column, value in zip(columns, row, strict=True):
            column.append(value)
    # A reviewed report is its own display cell unless it belongs to a group.
    # Transmit only exceptions. Preserve explicit agreed and disputed decisions.
    cells = []
    for cell in payloads['results.json']['cells']:
        if cell['state'] != 'selected':
            reports = [observation_positions[oid] for oid in cell['observation_ids']]
            cells.append([*references(cell), cell['state'], cell['value'], unit_position(cell['unit']), reports])

    runtime = {
        'format': 3, 'catalog': catalog, 'cells': cells, 'columns': columns, 'id_suffixes': list(suffixes),
        'setups': [json.loads(setup) for setup in setups], 'units': list(units), 'series': details['series'],
        'market': {**payloads['market.json'], 'performance': []}, 'manifest': manifest, 'evidence_file': filename,
    }
    (output / 'comparison.json').write_bytes(compact(runtime))
