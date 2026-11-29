#!/usr/bin/env python3
"""Extract original Italian OSM ferrata way geometries from the existing SQLite.

No extra source download: use the SAME openclimbing.sqlite as the climbing
pipeline. Verify every way line digest against the already released G0
national census. Source-only GeoJSON in build/: NOT a technical itinerary,
official match, GPX, equipment inspection, opening state or navigable route.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import sqlite3

from import_ferrata_openclimbing_italy_g0_v1 import technical_line_evidence
from import_openclimbing_sqlite_routes_v1 import REQUIRED, SQLITE_HEADER, safe_json

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json"
OUT = ROOT / "build/rich-climbing/ferrata-technical-source-lines-g0-v1.geojson"
AUDIT = ROOT / "build/rich-climbing/ferrata-technical-source-lines-audit-g0-v1.json"
CHANNEL = "FERRATA_ORIGINAL_OSM_PHYSICAL_WAY_LINES_G0_V1"


def length_m(coords):
    """Approximate two-dimensional mapped length, NEVER cable development."""
    total = 0.0
    for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
        lat1, lat2 = math.radians(y1), math.radians(y2)
        dl = math.radians(x2 - x1)
        dp = lat2 - lat1
        h = math.sin(dp / 2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dl / 2)**2
        total += 2 * 6371008.8 * math.asin(min(1, math.sqrt(h)))
    return int(round(total))


def build(db, inventory, *, checked_at="2026-11-29T00:00:00Z"):
    """Fail closed on source-line disappearance, digest mismatch or hidden joins."""
    if inventory.get("releaseChannel") != "FERRATA_OPENCLIMBING_ITALY_OSM_SOURCE_CENSUS_G0_V1":
        raise ValueError("Unsupported nationwide ferrata source inventory")
    if inventory.get("qualityGate") != "G0" or inventory.get("seoIndexable") is not False:
        raise ValueError("Inventory must be nonpublic G0")
    rows = inventory["records"]
    if len(rows) != inventory["recordCount"]:
        raise ValueError("National OSM source count mismatch")
    expected = {}
    for row in rows:
        if row["osmType"] != "way":
            continue
        sid = row["id"]
        if sid in expected:
            raise ValueError("Duplicate original way source ID")
        expected[sid] = row
    cols = {col[1] for col in db.execute("PRAGMA table_info(climbing_features)")}
    if not {"osmId", "osmType", "line", "tags", "countryCode", "type"}.issubset(cols):
        raise ValueError("Source SQLite schema lacks geometric columns")
    db.row_factory = sqlite3.Row
    objects = db.execute(
        "SELECT osmId,osmType,line,tags FROM climbing_features "
        "WHERE lower(countryCode)='it' AND type='ferrata' AND osmType='way' "
        "ORDER BY osmId"
    ).fetchall()
    if len(objects) != len(expected):
        raise ValueError("National physical way count disagrees with source inventory")
    features = []
    seen = set()
    no_line = 0
    for obj in objects:
        sid = f"osm:way:{obj['osmId']}"
        if sid not in expected or sid in seen:
            raise ValueError("Unknown or repeated source OSM way")
        seen.add(sid)
        row = expected[sid]
        tags = safe_json(obj["tags"], dict)
        proof = technical_line_evidence(obj, tags)
        if (proof["sourceLinePresent"] is not row["sourceLinePresent"] or
                proof["sourceLineSha256"] != row["sourceLineSha256"] or
                proof["sourceLineVertexCount"] != row["sourceLineVertexCount"]):
            raise ValueError("OSM line digest/vertex verification mismatch: " + sid)
        if not proof["sourceLinePresent"]:
            no_line += 1
            continue
        coords = [[p[0],p[1]] for p in safe_json(obj["line"], list)]
        if any(not all(math.isfinite(z) for z in p) for p in coords):
            raise ValueError("Non-finite source geometry")
        features.append({
            "type": "Feature", "id": sid,
            "properties": {
                "sourceId": sid,
                "sourceUrl": row["sourceUrl"],
                "nameOriginal": row["nameOriginal"],
                "gradeOriginal": row["originalGradeValue"],
                "gradeSystemOriginal": row["originalGradeSystem"],
                "sourceLineSha256": row["sourceLineSha256"],
                "sourceParentRelationCandidates": row["sourceParentRelationCandidates"],
                "mappedLineLengthM": length_m(coords),
                "lengthMeaning": "2d_mapped_osm_way_length_not_cable_or_ferrata_development",
                "geometryRole": "original_osm_way_ferrata_tag_source_only",
                "sourceLicence": "ODbL 1.0",
                "qualityGate": "G0", "atlasIdentityVerified": False,
                "technicalEntryExitVerified": False,
                "routingAllowed": False, "gpxDownloadAllowed": False,
                "safetyVerified": False,
            },
            "geometry": {"type": "LineString", "coordinates": coords},
        })
    if len(seen) != len(expected):
        raise ValueError("Not all source way IDs were processed")
    if len(features) != sum(x["sourceLinePresent"] for x in expected.values()):
        raise ValueError("Source line coverage lost")
    features.sort(key=lambda f:f["id"])
    geojson = {
        "type": "FeatureCollection",
        "properties": {
            "releaseChannel": CHANNEL, "qualityGate": "G0",
            "isPublished": False, "seoIndexable": False,
            "routingAllowed": False, "sourceLicence": "ODbL 1.0",
            "checkedAt": checked_at,
            "note": "Original mapped OSM physical ways only, not a connected ferrata route",
        },
        "features": features,
    }
    audit = {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "routingAllowed": False,
        "checkedAt": checked_at,
        "counts": {
            "nationwideWayIdsVerified": len(expected),
            "technicalWayLinesVerbatimVerified": len(features),
            "wayWithoutVerifiedLine": no_line,
            "lineVerticesVerified": sum(len(x["geometry"]["coordinates"]) for x in features),
            "routesReconstructed": 0, "gpxReleased": 0,
            "atlasSameAsPromoted": 0, "technicalEntryExitVerified": 0,
        },
        "sourceSnapshotSha256": sha256(
            json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()).hexdigest(),
        "geometryRole": "source_only_original_way_components_no_topological_stitching",
        "interpretation": "Every emitted source line SHA matches the national OSM G0 inventory; no route continuity or technical identity follows from adjacency.",
    }
    return geojson, audit


def run(sqlite_path, *, inventory_path=SOURCE, output=OUT, audit_path=AUDIT):
    output, audit_path = Path(output).resolve(), Path(audit_path).resolve()
    build_root = (ROOT / "build").resolve()
    if not output.is_relative_to(build_root) or not audit_path.is_relative_to(build_root):
        raise ValueError("Ferrata source geometries must stay in build/ G0")
    sqlite_path = Path(sqlite_path).resolve()
    if sqlite_path.open("rb").read(16) != SQLITE_HEADER:
        raise ValueError("Invalid source SQLite signature")
    inventory = json.loads(Path(inventory_path).read_text(encoding="utf-8"))
    db = sqlite3.connect(f"file:{sqlite_path}?mode=ro&immutable=1", uri=True)
    try:
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("Corrupt source SQLite")
        geojson, audit = build(
            db, inventory, checked_at=datetime.now(timezone.utc).isoformat())
    finally:
        db.close()
    output.parent.mkdir(parents=True, exist_ok=True)
    audit_path.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(geojson, ensure_ascii=False,
                                 sort_keys=True, separators=(",", ":")) + "\n",
                      encoding="utf-8")
    audit_path.write_text(json.dumps(audit, ensure_ascii=False,
                                     sort_keys=True, indent=2) + "\n", encoding="utf-8")
    return audit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite", type=Path, required=True)
    parser.add_argument("--inventory", type=Path, default=SOURCE)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--audit", type=Path, default=AUDIT)
    args = parser.parse_args()
    print(json.dumps(run(args.sqlite, inventory_path=args.inventory,
                         output=args.out, audit_path=args.audit)["counts"], sort_keys=True))


if __name__ == "__main__":
    main()
