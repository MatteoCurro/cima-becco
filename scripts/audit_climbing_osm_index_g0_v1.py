#!/usr/bin/env python3
"""G0 only: why national OSM index misses existing climbing source IDs and parents.

No mutation, no inferred parent/sector, no merge, no publication. Reuse the
already released 20261129 national SQLite; avoid re-downloading the PBF.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

SOURCE_ID = re.compile(r"^osm:(node|way|relation):([1-9]\d*)$")
MEMBER_KIND = {"node": "n", "way": "w", "relation": "r"}
PARENT_CLIMBING = {"area", "crag", "sector"}
KNOWN_KINDS = {"area", "crag", "route", "route_top"}


def source_id(row):
    match = SOURCE_ID.fullmatch(row.get("id") or "")
    if not match:
        raise ValueError("Unexpected OSM source ID")
    return match.group(1), int(match.group(2))


def checked_inventory(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ValueError("Not an OpenClimbing G0 inventory")
    if payload.get("releaseChannel") != "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1":
        raise ValueError("Unexpected OpenClimbing inventory channel")
    records = payload["records"]
    if payload.get("recordCount") != len(records) or len(records) == 0:
        raise ValueError("Incomplete inventory")
    ids = set()
    for row in records:
        if not isinstance(row, dict) or row.get("sourceKind") not in KNOWN_KINDS:
            raise ValueError("Unexpected climbing record")
        kind, oid = source_id(row)
        if (kind, oid) in ids or row.get("qualityGate") != "G0":
            raise ValueError("Duplicate/non-G0 OSM climbing record")
        ids.add((kind, oid))
    return records


def index_row(con, kind, osm_id):
    return con.execute(
        "SELECT categories_json,tags_json FROM objects WHERE kind=? AND osm_id=?",
        (kind, osm_id),
    ).fetchone()


def inbound_parents(con, kind, osm_id):
    """Actual OSM membership evidence, never a inferred parent relationship."""
    matches = con.execute(
        """SELECT o.osm_id, o.tags_json
           FROM relation_members m JOIN objects o
             ON o.kind='relation' AND o.osm_id=m.relation_osm_id
           WHERE m.member_kind=? AND m.member_osm_id=?
           ORDER BY o.osm_id LIMIT 100""",
        (MEMBER_KIND[kind], osm_id),
    ).fetchall()
    found = []
    for parent_id, raw_tags in matches:
        tags = json.loads(raw_tags)
        if tags.get("climbing") in PARENT_CLIMBING:
            found.append({
                "id": f"osm:relation:{parent_id}",
                "reportedClimbing": tags.get("climbing"),
                "reportedType": tags.get("type"),
                "reportedSite": tags.get("site"),
            })
    return found


def audit(con, inventory):
    records = checked_inventory(inventory)
    meta = dict(con.execute("SELECT key,value FROM metadata").fetchall())
    if json.loads(meta.get("schema", "null")) != "cimabecco.osm-national-source-index.g0.v1":
        raise ValueError("Wrong national SQLite schema")
    original_sha = json.loads(meta.get("sourcePbfSha256", "null"))
    if not isinstance(original_sha, str) or len(original_sha) != 64:
        raise ValueError("Invalid original PBF identity")
    found_kind = Counter()
    missing_kind = Counter()
    sources = Counter()
    routes_missing_tags = Counter()
    routes_found_tags = Counter()
    found_categories = Counter()
    unresolved = Counter()
    incoming_examples = []
    missing_examples = []
    known_parent_links = 0
    new_parent_candidates = 0
    ambiguous_candidates = 0
    unique_added = set()
    for record in records:
        skind = record["sourceKind"]
        kind, oid = source_id(record)
        sources[skind] += 1
        matched = index_row(con, kind, oid)
        original_tags = record.get("originalSourceTags") or {}
        if matched:
            found_kind[skind] += 1
            categories = json.loads(matched[0])
            for label in categories:
                found_categories[(skind, label)] += 1
            if skind == "route":
                route_tags = json.loads(matched[1])
                routes_found_tags[route_tags.get("climbing") or "NO_CLIMBING_TAG"] += 1
        else:
            missing_kind[skind] += 1
            if skind == "route":
                routes_missing_tags[original_tags.get("climbing") or "NO_CLIMBING_TAG"] += 1
            if len(missing_examples) < 36:
                missing_examples.append({
                    "id": record["id"], "sourceKind": skind,
                    "name": record.get("name"),
                    "sourceClimbingTag": original_tags.get("climbing"),
                })
        if skind != "route":
            continue
        resolved = record.get("uniqueCragParentSourceIds") or []
        if resolved:
            known_parent_links += 1
            continue
        # No spatial or name matching; only genuine membership from OSM index.
        parents = inbound_parents(con, kind, oid)
        already = set(record.get("uniqueParentSourceIds") or [])
        novel = [p for p in parents if p["id"] not in already]
        if len(novel) == 1:
            new_parent_candidates += 1
            unique_added.add(record["id"])
        elif len(novel) > 1:
            ambiguous_candidates += 1
            unique_added.add(record["id"])
        if novel and len(incoming_examples) < 30:
            incoming_examples.append({
                "routeId": record["id"],
                "name": record.get("name"),
                "indexFound": bool(matched),
                "parentsInNationalIndexNotInExport": novel,
                "sourceExistingParents": sorted(already),
                "needsReview": True,
            })
        if not matched:
            unresolved["orphanSourceIdAbsentFromIndex"] += 1
        elif not parents:
            unresolved["noDirectIndexedClimbingParent"] += 1
        else:
            unresolved["indexedParentsAlreadyRepresentedOrDifferent"] += 1
    total = len(records)
    matched_total = sum(found_kind.values())
    result = {
        "schema": "cimabecco.climbing-osm-index-coverage-audit.g0.v1",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sourcePbfSha256": original_sha,
        "sourceInventoryTotal": total,
        "indexExactSourceMatches": matched_total,
        "notPresentInIndexedObjects": total - matched_total,
        "byClimbingSourceKind": {
            k: {
                "source": sources[k], "indexed": found_kind[k],
                "notIndexed": missing_kind[k],
            } for k in sorted(sources)
        },
        "indexCategoriesOnExactMatches": {
            f"{kind}/{category}": count
            for (kind, category), count in sorted(found_categories.items())
        },
        "routeClimbingTagOnIndexedObjects": dict(sorted(routes_found_tags.items())),
        "routeClimbingTagFromSourceOnNotIndexedObjects": dict(sorted(routes_missing_tags.items())),
        "routesWithPreviouslyDeclaredCragParent": known_parent_links,
        "routesNewExplicitParentCandidates": new_parent_candidates,
        "routesAmbiguousAdditionalParentCandidates": ambiguous_candidates,
        "unresolvedRouteDiagnostics": dict(sorted(unresolved.items())),
        "missingSourceExamples": missing_examples,
        "explicitParentCandidatesForReview": incoming_examples,
        "quality": {
            "gate": "G0", "readOnly": True,
            "sourceIDsImmutable": True,
            "crossSourceMerges": 0,
            "canonicalParentsAdded": 0,
            "newPages": 0,
            "seoIndexable": False,
            "geographicalClusteringAsIdentity": False,
        },
        "interpretation": [
            "An index source miss is NOT evidence that the OSM object does not exist.",
            "OpenClimbing and the national PBF are OSM-derived snapshots with potentially different dates.",
            "Climbing=route_bottom and climbing=route_top must be retained as distinct source types.",
            "New direct membership evidence must pass type and semantics checks before promotion.",
        ],
    }
    assert sum(sources.values()) == total
    assert matched_total + sum(missing_kind.values()) == total
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, required=True)
    parser.add_argument("--inventory", type=Path, default=Path(
        "public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json"))
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists():
        parser.error("Output already exists; do not silently overwrite audits")
    source = json.loads(args.inventory.read_text(encoding="utf-8"))
    with sqlite3.connect(f"file:{args.index.resolve()}?mode=ro", uri=True) as con:
        report = audit(con, source)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2) + "\n")
    print(json.dumps({k: report[k] for k in (
        "sourceInventoryTotal", "indexExactSourceMatches",
        "notPresentInIndexedObjects", "byClimbingSourceKind",
        "indexCategoriesOnExactMatches",
        "routeClimbingTagOnIndexedObjects",
        "unresolvedRouteDiagnostics",
        "routeClimbingTagFromSourceOnNotIndexedObjects",
        "routesNewExplicitParentCandidates",
        "routesAmbiguousAdditionalParentCandidates"
    )}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
