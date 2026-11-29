#!/usr/bin/env python3
"""National parking G0 source index from Geofabrik Italy OSM PBF.

Only amenity=parking objects are facilities. Parking entrances are independent.
No false 'open', 'free' or 'reachable' assertions and no routing.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3

SCHEMA = "cimabecco.osm-parking-source.g0.v1"
EXCLUDED_ACCESS = frozenset({
    "private", "no", "customers", "permit", "destination", "delivery",
    "agricultural", "forestry", "employees", "residents", "members",
})
PUBLIC_ACCESS = frozenset({"yes", "public"})
PERMISSIVE_ACCESS = frozenset({"permissive"})
# Unknown restrictions are not claims of permission.
SUPPORTED_ACCESS = PUBLIC_ACCESS | PERMISSIVE_ACCESS | frozenset({"", "unknown"})
BUFFER = 250


def classify_access(tags: dict[str, str]) -> str:
    restrictions = [
        str(tags.get(key, "")).strip().lower()
        for key in ("access", "motor_vehicle", "motorcar", "vehicle")
    ]
    if any(v in EXCLUDED_ACCESS for v in restrictions):
        return "restricted"
    if any(v and v not in SUPPORTED_ACCESS for v in restrictions):
        return "review"
    if any(v in PERMISSIVE_ACCESS for v in restrictions):
        return "permissive"
    if any(v in PUBLIC_ACCESS for v in restrictions):
        return "reported_public"
    return "unknown"


def safe_capacity(value: str | None) -> int | None:
    if not isinstance(value, str) or not value.isdigit():
        return None
    n = int(value)
    return n if 0 < n <= 100000 else None


def osm_coords(way) -> list[tuple[float, float]] | None:
    coords = []
    for n in way.nodes:
        if not n.location.valid():
            return None
        lon = float(n.location.lon)
        lat = float(n.location.lat)
        if not (6 <= lon <= 19 and 35 <= lat <= 48):
            return None
        coords.append((lon, lat))
    return coords if len(coords) >= 4 else None


def point_on_way(coords: list[tuple[float, float]] | None) -> tuple[float, float, str] | None:
    if not coords or coords[0] != coords[-1]:
        return None
    try:
        from shapely.geometry import Polygon
        polygon = Polygon(coords)
        if not polygon.is_valid or polygon.is_empty or polygon.area <= 0:
            return None
        representative = polygon.representative_point()
        return round(representative.y, 7), round(representative.x, 7), "polygon_interior_not_entrance"
    except (ImportError, ValueError, TypeError):
        # No arbitrary polygon centroid fallback: absence means unlocated G0.
        return None


def prepare(connection: sqlite3.Connection) -> None:
    connection.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        CREATE TABLE parking (
          kind TEXT NOT NULL CHECK(kind IN ('node','way','relation')),
          osm_id INTEGER NOT NULL,
          name TEXT, lat REAL, lon REAL, point_method TEXT,
          access_class TEXT NOT NULL, access_tag TEXT,
          parking_type TEXT, fee TEXT, capacity INTEGER,
          opening_hours TEXT, operator TEXT, source_updated_at TEXT,
          tags_json TEXT NOT NULL, PRIMARY KEY(kind,osm_id)
        );
        CREATE TABLE entrances (
          kind TEXT NOT NULL CHECK(kind IN ('node','way')),
          osm_id INTEGER NOT NULL, lat REAL, lon REAL,
          access_tag TEXT, tags_json TEXT NOT NULL,
          PRIMARY KEY(kind,osm_id)
        );
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    """)


def iso(value) -> str | None:
    try:
        return value.isoformat()
    except (ValueError, AttributeError):
        return None


def handler_for(connection: sqlite3.Connection):
    import osmium

    class ParkingHandler(osmium.SimpleHandler):
        def __init__(self):
            super().__init__()
            self.lots = []
            self.entrances = []
            self.counts = Counter()

        def flush(self):
            if self.lots:
                connection.executemany(
                    "INSERT INTO parking VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    self.lots,
                )
                self.lots.clear()
            if self.entrances:
                connection.executemany("INSERT INTO entrances VALUES (?,?,?,?,?,?)",
                                       self.entrances)
                self.entrances.clear()
            connection.commit()

        def collect(self, kind, item, coords=None):
            tags = dict(item.tags)
            if tags.get("amenity") not in ("parking", "parking_entrance"):
                return
            point = None
            if kind == "node" and item.location.valid():
                point = (round(float(item.location.lat), 7),
                         round(float(item.location.lon), 7), "mapped_node_not_entrance")
            elif kind == "way":
                point = point_on_way(coords)
            if point and not (35 <= point[0] <= 48 and 6 <= point[1] <= 19):
                point = None
            blob = json.dumps(tags, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
            if tags["amenity"] == "parking_entrance":
                if kind != "relation":
                    self.entrances.append((
                        kind, int(item.id), point[0] if point else None,
                        point[1] if point else None, tags.get("access"), blob,
                    ))
                self.counts["entrances"] += 1
            else:
                access_class = classify_access(tags)
                self.lots.append((
                    kind, int(item.id), tags.get("name"),
                    point[0] if point else None, point[1] if point else None,
                    point[2] if point else None,
                    access_class, tags.get("access"), tags.get("parking"),
                    tags.get("fee"), safe_capacity(tags.get("capacity")),
                    tags.get("opening_hours"), tags.get("operator"), iso(item.timestamp), blob,
                ))
                self.counts["lots"] += 1
                self.counts["access_" + access_class] += 1
                if point:
                    self.counts["located_lots"] += 1
                    if access_class in ("reported_public", "permissive", "unknown"):
                        self.counts["mappable_lots_not_verified_access"] += 1
                else:
                    self.counts["unlocated_lots"] += 1
                self.counts["lots_" + kind] += 1
            if len(self.lots) + len(self.entrances) >= BUFFER:
                self.flush()

        def node(self, item):
            if len(item.tags):
                self.collect("node", item)

        def way(self, item):
            if len(item.tags):
                tags = dict(item.tags)
                if tags.get("amenity") in ("parking", "parking_entrance"):
                    self.collect("way", item, osm_coords(item))

        def relation(self, item):
            if len(item.tags):
                self.collect("relation", item)

    return ParkingHandler()


def build(source: Path, output: Path, report_file: Path, snapshot: str, source_sha256: str) -> dict:
    if not source.is_file() or not source.stat().st_size:
        raise ValueError("Missing OSM source")
    if output.exists() or report_file.exists():
        raise FileExistsError("Output already exists")
    if len(snapshot) != 8 or not snapshot.isdigit():
        raise ValueError("Invalid source snapshot")
    if len(source_sha256) != 64:
        raise ValueError("Source SHA256 required")
    output.parent.mkdir(parents=True, exist_ok=True)
    temp = output.with_suffix(".incomplete")
    if temp.exists():
        raise FileExistsError("Incomplete parking file already exists")
    connection = sqlite3.connect(temp)
    try:
        prepare(connection)
        h = handler_for(connection)
        h.apply_file(str(source), locations=True, idx="flex_mem")
        h.flush()
        if not h.counts["lots"]:
            raise ValueError("No parking source objects: refuse empty result")
        connection.execute(
            "CREATE VIRTUAL TABLE parking_rtree USING rtree(id,minlon,maxlon,minlat,maxlat)"
        )
        connection.execute("""
          INSERT INTO parking_rtree
          SELECT rowid, lon, lon, lat, lat FROM parking
          WHERE lat IS NOT NULL AND lon IS NOT NULL
            AND access_class IN ('reported_public','permissive','unknown')
        """)
        connection.execute(
            "CREATE INDEX parking_access_idx ON parking(access_class)"
        )
        metadata = {
            "schema": SCHEMA, "sourceSnapshot": snapshot,
            "sourcePbfSha256": source_sha256,
            "stage": "G0", "licence": "ODbL-1.0",
            "attribution": "© OpenStreetMap contributors; extract by Geofabrik",
            "publicAccessVerified": False,
            "routeAccessVerified": False, "seoIndexable": False,
        }
        connection.executemany(
            "INSERT INTO metadata VALUES (?,?)",
            [(k, json.dumps(v, ensure_ascii=False)) for k, v in metadata.items()],
        )
        actual_lots = connection.execute("SELECT COUNT(*) FROM parking").fetchone()[0]
        actual_spatial = connection.execute("SELECT COUNT(*) FROM parking_rtree").fetchone()[0]
        if actual_lots != h.counts["lots"] or actual_spatial != h.counts["mappable_lots_not_verified_access"]:
            raise ValueError("Lost parking rows or RTree candidates")
        connection.commit()
        report = {
            **metadata, "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
            "parkingSourceObjects": actual_lots,
            "candidatePoints": actual_spatial,
            "entranceSourceObjects": h.counts["entrances"],
            "counts": dict(sorted(h.counts.items())),
            "notes": [
                "Distance to any POI is only straight-line; no driving or walking route verified",
                "Parking polygons use a representative interior point, NOT vehicle entrance",
                "Unlocated relations retained raw for further geometry review",
                "Parking entrances are independent from parking facilities unless parent is proven",
                "Missing access/fee/opening_hours are unknown; no real-time availability",
            ],
        }
    except BaseException:
        connection.close()
        temp.unlink(missing_ok=True)
        raise
    connection.close()
    temp.replace(output)
    report_file.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


def nearest(connection: sqlite3.Connection, lat: float, lon: float,
            limit: int = 3, max_km: float = 10) -> list[dict]:
    """Read-only geographically nearest candidates; never a route/official access."""
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid anchor")
    if not (1 <= limit <= 20 and 0 < max_km <= 100):
        raise ValueError("Invalid nearest query")
    # Conservative bbox envelope with latitude-corrected longitude.
    lat_delta = max_km / 110.5
    lon_delta = max_km / (111.2 * max(.1, math.cos(math.radians(lat))))
    rows = connection.execute("""
      SELECT p.kind,p.osm_id,p.name,p.lat,p.lon,p.point_method,
             p.access_class,p.parking_type,p.fee,p.capacity,p.opening_hours
      FROM parking_rtree r JOIN parking p ON r.id=p.rowid
      WHERE r.maxlat>=? AND r.minlat<=? AND r.maxlon>=? AND r.minlon<=?
    """, (lat-lat_delta, lat+lat_delta, lon-lon_delta, lon+lon_delta))
    results = []
    for kind, osm_id, name, plat, plon, method, access, typ, fee, cap, hours in rows:
        a = math.radians(lat)
        b = math.radians(plat)
        da = b-a
        dl = math.radians(plon-lon)
        h = math.sin(da/2)**2 + math.cos(a)*math.cos(b)*math.sin(dl/2)**2
        distance = 12742000 * math.asin(min(1, math.sqrt(h)))
        if distance <= max_km * 1000:
            results.append({
                "sourceId": f"osm:{kind}:{osm_id}",
                "name": name, "lat": plat, "lng": plon,
                "distanceStraightLineM": round(distance),
                "pointMethod": method, "accessClass": access,
                "parkingType": typ, "fee": fee,
                "capacityReported": cap, "openingHoursReported": hours,
            })
    return sorted(results, key=lambda r: (r["distanceStraightLineM"], r["sourceId"]))[:limit]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--snapshot", required=True)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    print(json.dumps(build(args.input, args.out, args.report, args.snapshot, args.sha256),
                     indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
