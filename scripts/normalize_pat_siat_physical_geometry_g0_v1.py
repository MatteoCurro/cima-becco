#!/usr/bin/env python3
"""PAT Tracciati alpini: normalize original SHP+DBF into source-only G0 geometry.

Preserves OBJECTID, NUMERO, DATAAGG/DATAFINE and native EPSG:25832 geometry.
An exact endpoint coincidence is an audit candidate, not a verified connection.
No canonical itineraries, ferrata classification, SAT/OSM crosswalk or publication.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gzip
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

from pilot_pat_siat_alpine_source_v1 import (
    inspect_archive, SOURCE_ID, SOURCE_URL, SOURCE_REVISION,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/trail-pat-siat-g0-geometry"
CHANNEL = "PAT_SIAT_ALPINE_PHYSICAL_GEOMETRY_G0_V1"
FIELDS = ("objectid", "classid", "numero", "competenza",
          "difficolta", "dataagg", "datafine")


def original_dbf_rows(raw: bytes, table: dict):
    """Read the full bounded, audited DBF, retaining row alignment with SHP."""
    fields = table["originalFields"]
    offsets = {}
    offset = 1
    for field in fields:
        offsets[field["originalName"]] = (offset, field["widthBytes"])
        offset += field["widthBytes"]
    if not set(FIELDS).issubset(offsets):
        raise ValueError("PAT source mandatory DBF fields missing")
    start = table["originalHeaderLengthBytes"]
    size = table["originalRecordLengthBytes"]
    count = table["recordCountReportedByOriginalHeader"]
    if len(raw) < start + count * size:
        raise ValueError("Truncated DBF")
    for index in range(count):
        row = raw[start + index * size:start + (index + 1) * size]
        if row[:1] not in (b" ", b"*"):
            raise ValueError("Invalid DBF record status")
        if row[:1] == b"*":
            yield None
            continue
        values = {}
        for name in FIELDS:
            pos, width = offsets[name]
            values[name] = row[pos:pos + width].strip(b" \x00").decode("utf-8", "replace")
        yield values


def original_shp_geometries(raw: bytes):
    """Validate physical Shapefile PolyLine records, no fabricated intersections."""
    if len(raw) < 100 or struct.unpack_from(">I", raw, 0)[0] != 9994:
        raise ValueError("Invalid SHP signature")
    if struct.unpack_from("<II", raw, 28) != (1000, 3):
        raise ValueError("Expected original SHP PolyLine type 3")
    if struct.unpack_from(">I", raw, 24)[0] * 2 != len(raw):
        raise ValueError("SHP original declared length mismatch")
    cursor, record_number = 100, 0
    while cursor < len(raw):
        if cursor + 8 > len(raw):
            raise ValueError("Truncated SHP record header")
        number, words = struct.unpack_from(">II", raw, cursor)
        cursor += 8
        size = words * 2
        if size < 4 or cursor + size > len(raw):
            raise ValueError("Truncated or invalid SHP record")
        if number != record_number + 1:
            raise ValueError("SHP record order mismatch")
        record_number = number
        geom = memoryview(raw)[cursor:cursor + size]
        cursor += size
        kind = struct.unpack_from("<I", geom, 0)[0]
        if kind == 0:
            if size != 4:
                raise ValueError("Invalid NullShape length")
            yield None
            continue
        if kind != 3 or size < 44:
            raise ValueError("Unexpected SHP geometry type")
        parts_count, points_count = struct.unpack_from("<II", geom, 36)
        if (parts_count < 1 or points_count < 2 or
            parts_count > points_count or
            44 + parts_count * 4 + points_count * 16 != size):
            raise ValueError("Invalid PolyLine offsets/point count")
        indices = list(struct.unpack_from("<" + "I" * parts_count, geom, 44))
        if indices[0] != 0 or indices != sorted(set(indices)):
            raise ValueError("Invalid SHP part indexes")
        indices.append(points_count)
        xy_offset = 44 + parts_count * 4
        points = []
        for j in range(points_count):
            x, y = struct.unpack_from("<dd", geom, xy_offset + j * 16)
            if not (math.isfinite(x) and math.isfinite(y) and
                    100000 <= x <= 900000 and 4000000 <= y <= 6000000):
                raise ValueError("PAT source coordinates outside EPSG:25832 bounds")
            points.append([x, y])
        lines = [points[a:b] for a, b in zip(indices, indices[1:])]
        if any(len(line) < 2 for line in lines):
            raise ValueError("PolyLine source part contains fewer than two points")
        yield lines
    if cursor != len(raw):
        raise ValueError("SHP trailing byte mismatch")


def normalize_archive(original: bytes, *, retrieved_at: str):
    """One auditable PAT source record per DBF/SHP row; never one new sentiero per row."""
    probe = inspect_archive(original)
    tables = probe["sourceDbfTables"]
    if len(tables) != 1:
        raise ValueError("PAT source requires exactly one identifiable DBF table")
    table = tables[0]
    profile = table["fullSourceTemporalProfile"]
    if (not profile.get("profilingAvailable") or
        not profile.get("originalDbfObjectIdUnique") or
        probe["sourceGeometryNativeCrs"] != "EPSG:25832"):
        raise ValueError("Original source identity/CRS profile gate failed")
    with ZipFile(BytesIO(original)) as archive:
        dbf_name = table["originalDbfFilename"]
        shp_names = [name for name in archive.namelist() if name.lower().endswith(".shp")]
        if (len(shp_names) != 1 or
            shp_names[0].rsplit(".", 1)[0].casefold() !=
            dbf_name.rsplit(".", 1)[0].casefold()):
            raise ValueError("PAT SHP/DBF original basename mismatch")
        rows = original_dbf_rows(archive.read(dbf_name), table)
        geoms = original_shp_geometries(archive.read(shp_names[0]))
        from itertools import zip_longest
        records = []
        counts = Counter()
        endpoints = defaultdict(set)
        seen_ids = set()
        for row_index, (row, lines) in enumerate(zip_longest(rows, geoms, fillvalue="MISSING"), 1):
            if row == "MISSING" or lines == "MISSING":
                raise ValueError("SHP geometry and DBF record counts differ")
            if row is None:
                counts["deletedSourceRows"] += 1
                continue
            ident = row["objectid"]
            if not ident.isdecimal() or ident in seen_ids:
                raise ValueError("PAT OBJECTID missing/duplicated in geometry normalization")
            seen_ids.add(ident)
            counts["sourceRows"] += 1
            has_number = bool(row["numero"])
            has_end_date = bool(row["datafine"])
            counts["withNumero" if has_number else "withoutNumero"] += 1
            counts["withDataFine" if has_end_date else "withoutDataFine"] += 1
            if has_number and not has_end_date:
                counts["withNumeroWithoutDataFine"] += 1
            if not has_number and not has_end_date:
                counts["withoutNumeroWithoutDataFine"] += 1
            if lines is None:
                counts["nullShapes"] += 1
            parts = lines or []
            counts["geometryParts"] += len(parts)
            length_m = sum(math.hypot(b[0]-a[0], b[1]-a[1])
                           for line in parts for a, b in zip(line, line[1:]))
            if parts and length_m == 0:
                counts["zeroLengthSourceGeometries"] += 1
            for part_index, line in enumerate(parts):
                for coordinate in (line[0], line[-1]):
                    endpoints[tuple(coordinate)].add((ident, part_index))
            records.append({
                "sourceRecordId": f"pat-siat:objectid/{ident}",
                "sourceRowIndex": row_index,
                "kind": "physical_trail_source_record",
                "sourceIds": {"patObjectId": ident, "patClassId": row["classid"] or None,
                              "patNumero": row["numero"] or None},
                "originalFields": {key: row[key] or None for key in FIELDS},
                "originalTemporal": {
                    "dataagg": row["dataagg"] or None,
                    "datafine": row["datafine"] or None,
                    "hasDataFine": has_end_date,
                    "currentValidityVerified": False,
                },
                "geo": {
                    "geometry": ({"type": "MultiLineString", "coordinates": parts}
                                 if len(parts) > 1 else
                                 {"type": "LineString", "coordinates": parts[0]}
                                 if parts else None),
                    "crs": "EPSG:25832", "method": "original_shapefile_vertices",
                    "sourceId": SOURCE_ID, "sourceUrl": SOURCE_URL,
                    "licence": "CC0 1.0",
                },
                "lengthProjectedM": {
                    "value": round(length_m, 2), "unit": "m",
                    "method": "derived_from_projected_source_geometry",
                    "sourceId": SOURCE_ID, "retrievedAt": retrieved_at,
                } if parts else None,
                "quality": {
                    "gate": "G0", "seoIndexable": False,
                    "sourceRecordNotCanonicalTrail": True,
                    "currentOfficialCategoryVerified": False,
                    "physicalConnectivityVerified": False,
                    "safetyVerified": False, "routingAllowed": False,
                },
            })
        if counts["sourceRows"] != profile["sourceCounts"]["originalSourceRows"]:
            raise ValueError("PAT full profile and normalized rows disagree")
        if counts["sourceRows"] != len(records):
            raise ValueError("Missing normalized source records")
        shared = [(point, sorted(value)) for point, value in endpoints.items()
                  if len({obj for obj, _ in value}) > 1]
        counts["distinctOriginalEndpoints"] = len(endpoints)
        counts["exactEndpointCandidatesAcrossObjects"] = len(shared)
        counts["candidateObjectsAtSharedEndpoints"] = sum(
            len({obj for obj, _ in value}) for _, value in shared)
        report = {
            "schemaVersion": "1.0", "releaseChannel": CHANNEL,
            "isPublished": False, "seoIndexable": False,
            "routeCatalogueModified": False,
            "source": {"datasetId": SOURCE_ID, "url": SOURCE_URL,
                       "metadataRevisionDate": SOURCE_REVISION,
                       "nativeCrs": "EPSG:25832",
                       "licence": "CC0 1.0",
                       "originalArchiveSha256": probe["sourceArchiveSha256"],
                       "retrievedAt": retrieved_at},
            "counts": dict(sorted(counts.items())),
            "exactEndpointCandidateExamples": [
                {"xyEPSG25832": list(point),
                 "sourceObjectIds": sorted({obj for obj, _ in values})}
                for point, values in shared[:40]],
            "quality": {"gate": "G0", "objectIdUniqueInSource": True,
                        "sourceDatesPreservedWithoutValidityInference": True,
                        "OSMNodeIdentityVerified": False,
                        "SATCrosswalkVerified": False,
                        "currentSA_SAA_VFVerified": False,
                        "candidateEndpointsAreVerifiedConnections": False,
                        "routingAllowed": False, "safetyVerified": False,
                        "publicationAllowed": False},
        }
        return report, records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, required=True,
                        help="Original ZIP, ideally saved by PAT source pilot")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    original = args.zip.read_bytes()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    audit, records = normalize_archive(original, retrieved_at=now)
    args.out.mkdir(parents=True, exist_ok=True)
    with gzip.open(args.out / "pat-source-geometries-g0.json.gz", "wt",
                   encoding="utf-8") as output:
        json.dump({"releaseChannel": CHANNEL, "isPublished": False,
                   "source": audit["source"], "records": records},
                  output, ensure_ascii=False, separators=(",", ":"))
    (args.out / "pat-physical-geometry-audit-g0.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(audit["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, struct.error) as exc:
        sys.exit(str(exc))
