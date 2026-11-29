#!/usr/bin/env python3
"""Audit exact OSM source IDs from current CimaBecco catalogs against national G0 SQLite.

This is a read-only provenance audit: NOT deduplication by name, G1/G2 promotion,
entity merging, route verification or a frontend publication.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from datetime import datetime, timezone

SOURCE_ID = re.compile(r"^(?:osm[:/])?(node|way|relation)[/:]([1-9][0-9]*)$")
SOURCE_URL = re.compile(
    r"^https?://(?:www\.)?openstreetmap\.org/(node|way|relation)/([1-9][0-9]*)/?$"
)
OSM_KINDS = {"node", "way", "relation"}
CANDIDATE_PATHS = [
    "public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json",
    "public/data/atlas/climbing-openclimbing-routes-source-g0-v1.json",
    "public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json",
    "public/data/atlas/ferrata-dossiers-v1.json",
    "public/data/atlas/osm-day-hike-candidates-g0-v1.json",
    "public/data/atlas/trail-sat-verified-references-v1.json",
    "public/data/routes-manifest.json",
]


def parse_source_id(value: object) -> tuple[str, int] | None:
    if not isinstance(value, str):
        return None
    value = value.strip()
    match = SOURCE_ID.fullmatch(value) or SOURCE_URL.fullmatch(value)
    if match:
        return match.group(1), int(match.group(2))
    return None


def collect_exact_osm_references(data: object) -> set[tuple[str, int]]:
    """Only exact source keys/URLs and explicitly typed osmType/osmId pairs."""
    found: set[tuple[str, int]] = set()
    stack = [data]
    while stack:
        current = stack.pop()
        if isinstance(current, dict):
            kind = current.get("osmType")
            source_id = current.get("osmId")
            if kind in OSM_KINDS and (
                isinstance(source_id, int) or (
                    isinstance(source_id, str) and source_id.isdigit()
                )
            ):
                number = int(source_id)
                if number > 0:
                    found.add((kind, number))
            # CAI/other types: sourceIds.osm={type:'way',id:123}
            source_ids = current.get("sourceIds")
            if isinstance(source_ids, dict):
                osm = source_ids.get("osm")
                if isinstance(osm, dict):
                    kind = osm.get("type")
                    oid = osm.get("id")
                    if kind in OSM_KINDS and (
                        isinstance(oid, int) or (
                            isinstance(oid, str) and oid.isdigit()
                        )
                    ) and int(oid) > 0:
                        found.add((kind, int(oid)))
            stack.extend(current.values())
        elif isinstance(current, list):
            stack.extend(current)
        else:
            ref = parse_source_id(current)
            if ref:
                found.add(ref)
    return found


def audit(index: Path, inputs: list[Path], out: Path) -> dict:
    if out.exists():
        raise FileExistsError("Refusing to overwrite an audit report")
    if not index.is_file() or not inputs:
        raise ValueError("National index and source catalogs are required")
    if not all(p.is_file() for p in inputs):
        raise FileNotFoundError("An explicitly requested catalog is missing")
    connection = sqlite3.connect(f"file:{index.resolve()}?mode=ro", uri=True)
    try:
        source_hash_row = connection.execute(
            "SELECT value FROM metadata WHERE key='sourcePbfSha256'"
        ).fetchone()
        schema_row = connection.execute(
            "SELECT value FROM metadata WHERE key='schema'"
        ).fetchone()
        if (not source_hash_row or not schema_row or
            json.loads(schema_row[0]) != "cimabecco.osm-national-source-index.g0.v1"):
            raise ValueError("Unexpected national index schema")
        expected = json.loads(source_hash_row[0])
        sources = {}
        all_refs = set()
        first_seen = {}
        for path in inputs:
            blob = path.read_bytes()
            if not blob:
                raise ValueError(f"Empty source catalog: {path}")
            refs = collect_exact_osm_references(json.loads(blob))
            matches = Counter()
            present = 0
            absent = []
            for kind, ident in sorted(refs):
                row = connection.execute(
                    "SELECT categories_json FROM objects WHERE kind=? AND osm_id=?",
                    (kind, ident),
                ).fetchone()
                if row:
                    present += 1
                    for category in json.loads(row[0]):
                        matches[category] += 1
                else:
                    if len(absent) < 40:
                        absent.append(f"{kind}/{ident}")
                first_seen.setdefault((kind, ident), str(path))
            all_refs.update(refs)
            sources[str(path)] = {
                "catalogSha256": hashlib.sha256(blob).hexdigest(),
                "sourceReferencesUnique": len(refs),
                "foundInNationalIndex": present,
                "notIndexedByCurrentTagFilters": len(refs) - present,
                "categoriesAmongExactMatches": dict(sorted(matches.items())),
                "notIndexedExamples": absent,
            }
        present_total = 0
        for kind, ident in sorted(all_refs):
            if connection.execute(
                "SELECT 1 FROM objects WHERE kind=? AND osm_id=?", (kind, ident)
            ).fetchone():
                present_total += 1
        result = {
            "schema": "cimabecco.osm-national-crosswalk-audit.g0.v1",
            "sourceSnapshot": "20261129",
            "sourcePbfSha256": expected,
            "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
            "nationalIndex": index.name,
            "quality": {
                "gate": "G0", "sourceIdMatchOnly": True,
                "canonicalEntityMergePerformed": False, "seoIndexable": False,
                "routingAllowed": False, "physicalIdentityVerified": False,
            },
            "totals": {
                "catalogs": len(inputs),
                "sourceReferencesAcrossCatalogs": sum(
                    s["sourceReferencesUnique"] for s in sources.values()
                ),
                "uniqueOsmReferences": len(all_refs),
                "matchedExactSourceKeys": present_total,
                "notIndexedByCurrentTagFilters": len(all_refs) - present_total,
            },
            "catalogs": sources,
            "interpretation": [
                "An exact OSM ID match only confirms same source key, not a verified real-world identity",
                "Not indexed means not selected by this index filter, not that the source feature does not exist",
                "Multiple catalog references to the same OSM object are never counted as new sites",
                "No grade, climbing parent/sector, CAI status, routing or safety is inferred",
                "OpenClimbing is OSM-derived and must not be counted as an independent physical dataset",
            ],
        }
    finally:
        connection.close()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n",
                   encoding="utf-8")
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--inputs", type=Path, nargs="+",
                        default=[Path(p) for p in CANDIDATE_PATHS])
    args = parser.parse_args()
    print(json.dumps(audit(args.index, args.inputs, args.out)["totals"], indent=2))


if __name__ == "__main__":
    main()
