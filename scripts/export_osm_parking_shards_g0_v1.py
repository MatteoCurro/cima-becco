#!/usr/bin/env python3
"""Create countrywide 0.25-degree static parking shards from the verified G0 index.

This exports candidate POI coordinates, not permitted access, live availability,
parking-to-trailhead relationships or verified navigation destinations.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import json
from math import floor
from pathlib import Path
import sqlite3

SCHEMA = "cimabecco.osm-parking-public-projection.g0.v1"
CELL_DEGREES = 0.25
MAX_SHARD_BYTES = 1_200_000


def cell(lat: float, lng: float) -> str:
    return f"lat{floor(lat / CELL_DEGREES):+04d}_lon{floor(lng / CELL_DEGREES):+04d}"


def export(index: Path, directory: Path, max_shard_bytes: int = MAX_SHARD_BYTES) -> dict:
    if not 250 <= max_shard_bytes <= 1_500_000:
        raise ValueError('Shard limit outside safe bounds')
    if not index.is_file():
        raise FileNotFoundError("Missing parking source index")
    if directory.exists() and any(directory.iterdir()):
        raise FileExistsError("Never overwrite a prior projection")
    directory.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(f"file:{index.resolve()}?mode=ro", uri=True)
    try:
        meta = dict(connection.execute("SELECT key,value FROM metadata"))
        if json.loads(meta.get("schema", "null")) != "cimabecco.osm-parking-source.g0.v1":
            raise ValueError("Wrong parking index schema")
        snapshot = json.loads(meta["sourceSnapshot"])
        sha256 = json.loads(meta["sourcePbfSha256"])
        cells = defaultdict(list)
        cur = connection.execute("""
          SELECT p.kind,p.osm_id,p.name,p.lat,p.lon,p.point_method,p.access_class,
                 p.parking_type,p.fee,p.capacity,p.opening_hours
          FROM parking_rtree r JOIN parking p ON p.rowid=r.id
          ORDER BY p.kind,p.osm_id
        """)
        for kind, osm_id, name, lat, lng, method, access, typ, fee, cap, hours in cur:
            if access not in {"reported_public", "permissive", "unknown"}:
                raise ValueError("Restricted candidate in public projection")
            if method not in {"mapped_node_not_entrance", "polygon_interior_not_entrance"}:
                raise ValueError("Unvalidated map point in public projection")
            cells[cell(lat, lng)].append({
                "id": f"osm:{kind}:{osm_id}",
                "lat": lat, "lng": lng, "name": name,
                "pointMethod": method, "accessClass": access,
                "parkingType": typ, "feeReported": fee,
                "capacityReported": cap, "openingHoursReported": hours,
            })
        total = 0
        pages = []
        header = json.dumps({"schema": SCHEMA, "items": []},
                            separators=(",", ":"), ensure_ascii=False)
        overhead = len(header.encode("utf-8")) + 2
        for cell_id, rows in sorted(cells.items()):
            chunk = []
            byte_size = overhead
            part_number = 0

            def flush_chunk():
                nonlocal total, pages, part_number, chunk, byte_size
                if not chunk:
                    return
                filename = f"{cell_id}.part-{part_number:03d}.json"
                content = json.dumps({"schema": SCHEMA, "items": chunk},
                                     separators=(",", ":"), ensure_ascii=False) + "\n"
                actual = len(content.encode("utf-8"))
                if actual > 1_500_000:
                    raise ValueError(f"Oversized parking shard {filename}: {actual}")
                (directory / filename).write_text(content, encoding="utf-8")
                total += len(chunk)
                pages.append({"cell": cell_id, "file": filename,
                              "count": len(chunk), "sizeBytes": actual})
                part_number += 1
                chunk = []
                byte_size = overhead

            for row in rows:
                item_size = len(json.dumps(
                    row, separators=(",", ":"), ensure_ascii=False
                ).encode("utf-8")) + 1
                if item_size + overhead > max_shard_bytes:
                    raise ValueError(f"One parking row too large for shard {cell_id}")
                if chunk and byte_size + item_size > max_shard_bytes:
                    flush_chunk()
                chunk.append(row)
                byte_size += item_size
            flush_chunk()
        if not total:
            raise ValueError("Empty public projection")
        report = {
            "schema": SCHEMA,
            "sourceSnapshot": snapshot,
            "sourcePbfSha256": sha256,
            "qualityGate": "G0",
            "seoIndexable": False, "sourceOnly": True,
            "verifiedParkingToTrailheadLinks": 0,
            "spatialMethod": "same-cell/neighboring-cells then haversine; distance straight line",
            "cellDegrees": CELL_DEGREES,
            "totalCandidatePoints": total,
            "cellCount": len(cells),
            "shardCount": len(pages),
            "largestShardBytes": max((p["sizeBytes"] for p in pages),default=0),
            "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
            "attribution": "© OpenStreetMap contributors — ODbL; extract Geofabrik",
            "cells": pages,
        }
        (directory / "manifest.json").write_text(
            json.dumps(report, separators=(",", ":"), ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        return report
    finally:
        connection.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    report = export(args.index, args.out_dir)
    print(json.dumps({
        "totalCandidatePoints": report["totalCandidatePoints"],
        "cellCount": report["cellCount"],
        "shardCount": report["shardCount"],
    }, indent=2))


if __name__ == "__main__":
    main()
