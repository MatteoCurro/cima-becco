#!/usr/bin/env python3
"""Build an offline G0 SQLite/spatial index from a reference-complete Italy OSM extract.

SOURCE ONLY: no automatic entity merge, safety inference, G1/G2 promotion or SEO.
Requires pyosmium for PBF processing; core classification is standard-library only.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sqlite3
import zlib

SCHEMA = "cimabecco.osm-national-source-index.g0.v1"
LICENCE = "ODbL-1.0"
ATTRIBUTION = "© OpenStreetMap contributors; extract by Geofabrik"
BATCH_SIZE = 500


def classify(kind: str, tags: dict[str, str]) -> list[str]:
    """Independent source-observation categories; none imply a verified Atlas identity."""
    out: list[str] = []
    climbing = tags.get("climbing", "").lower()
    highway = tags.get("highway", "").lower()
    route = tags.get("route", "").lower()
    tourism = tags.get("tourism", "").lower()
    if kind == "relation" and route in {"via_ferrata", "ferrata"}:
        out.append("ferrata_route_relation")
    elif kind == "way" and (
        highway == "via_ferrata" or
        tags.get("via_ferrata") in {"yes", "designated"} or
        bool(tags.get("via_ferrata_scale"))
    ):
        out.append("ferrata_physical_candidate")
    if kind == "relation" and route in {"hiking", "foot"}:
        out.append("hiking_route_relation")
    if kind == "way" and (
        highway in {"path", "footway", "via_ferrata"} or
        bool(tags.get("sac_scale")) or bool(tags.get("trail_visibility"))
    ):
        out.append("trail_physical_candidate")
    if climbing == "route" or tags.get("climbing:route") == "yes":
        out.append("climbing_route_candidate")
    elif climbing in {"crag", "area", "sector", "boulder", "rock", "wall"}:
        out.append("climbing_site_candidate")
    elif tags.get("sport") == "climbing":
        out.append("climbing_site_unclassified")
    elif tags.get("natural") == "cliff":
        out.append("cliff_not_necessarily_climbing")
    if tourism in {"alpine_hut", "wilderness_hut"}:
        out.append("mountain_shelter_candidate")
    return out


def name_for(tags: dict[str, str]) -> str | None:
    return (tags.get("name:it") or tags.get("name") or tags.get("ref") or None)


def compress_json(value: object) -> bytes:
    return zlib.compress(json.dumps(
        value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), level=1)


def prepare_db(connection: sqlite3.Connection) -> None:
    connection.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        PRAGMA temp_store=MEMORY;
        PRAGMA cache_size=-128000;
        CREATE TABLE objects (
          kind TEXT NOT NULL CHECK(kind IN ('node','way','relation')),
          osm_id INTEGER NOT NULL,
          primary_category TEXT NOT NULL,
          categories_json TEXT NOT NULL,
          name TEXT,
          tags_json TEXT NOT NULL,
          version INTEGER,
          source_updated_at TEXT,
          bbox_min_lon REAL,
          bbox_max_lon REAL,
          bbox_min_lat REAL,
          bbox_max_lat REAL,
          geometry_zlib BLOB,
          osm_node_ids_zlib BLOB,
          geometry_complete INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (kind, osm_id)
        );
        CREATE TABLE relation_members (
          relation_osm_id INTEGER NOT NULL,
          ordinal INTEGER NOT NULL,
          member_kind TEXT NOT NULL,
          member_osm_id INTEGER NOT NULL,
          role TEXT NOT NULL,
          PRIMARY KEY (relation_osm_id, ordinal)
        );
        CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    """)


def iso_utc(value: object) -> str | None:
    try:
        return value.isoformat()
    except (AttributeError, ValueError):
        return None


def node_bbox(node: object) -> tuple[float, float, float, float] | None:
    if not node.location.valid():
        return None
    lon, lat = round(node.location.lon, 7), round(node.location.lat, 7)
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        return None
    return lon, lon, lat, lat


def way_evidence(way: object) -> tuple[tuple | None, bytes | None, bytes, bool]:
    ids = []
    pts = []
    complete = True
    for node in way.nodes:
        ids.append(int(node.ref))
        if not node.location.valid():
            complete = False
            continue
        pts.append([round(node.location.lon, 7), round(node.location.lat, 7)])
    geom = compress_json(pts) if complete and len(pts) >= 2 else None
    bbox = (
        min(p[0] for p in pts), max(p[0] for p in pts),
        min(p[1] for p in pts), max(p[1] for p in pts),
    ) if geom is not None else None
    return bbox, geom, compress_json(ids), geom is not None


def make_handler(connection: sqlite3.Connection):
    import osmium

    class Handler(osmium.SimpleHandler):
        def __init__(self):
            super().__init__()
            self.pending: list[tuple] = []
            self.members: list[tuple] = []
            self.counts = Counter()
            self.geometry_counts = Counter()
            self.all_count = 0

        def _insert(self, kind, obj, tags, categories, bbox=None,
                    geom=None, node_ids=None, complete=False):
            primary = categories[0] if categories else "route_member_way"
            if not categories and kind != "way":
                return
            self.pending.append((
                kind, int(obj.id), primary,
                json.dumps(categories, ensure_ascii=False, separators=(",", ":")),
                name_for(tags),
                json.dumps(tags, ensure_ascii=False, sort_keys=True, separators=(",", ":")),
                int(obj.version), iso_utc(obj.timestamp),
                *(bbox if bbox is not None else (None, None, None, None)),
                geom, node_ids, 1 if complete else 0,
            ))
            self.all_count += 1
            self.counts["objects." + kind] += 1
            for category in categories:
                self.counts["category." + category] += 1
            if not categories:
                self.counts["uncategorized_relation_member_ways"] += 1
            if geom is not None:
                self.geometry_counts["complete"] += 1
            elif kind == "way":
                self.geometry_counts["missing_or_incomplete"] += 1
            if len(self.pending) >= BATCH_SIZE:
                self.flush()

        def flush(self):
            if not self.pending and not self.members:
                return
            if self.pending:
                connection.executemany(
                    """INSERT INTO objects VALUES (
                    ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    self.pending,
                )
                self.pending.clear()
            if self.members:
                connection.executemany(
                    "INSERT INTO relation_members VALUES (?,?,?,?,?)", self.members)
                self.members.clear()
            connection.commit()

        def node(self, node):
            if not len(node.tags):
                return
            tags = dict(node.tags)
            categories = classify("node", tags)
            if categories:
                self._insert("node", node, tags, categories, node_bbox(node),
                             complete=node.location.valid())

        def way(self, way):
            tags = dict(way.tags)
            categories = classify("way", tags)
            bbox, geom, ids, complete = way_evidence(way)
            self._insert("way", way, tags, categories, bbox, geom, ids, complete)

        def relation(self, relation):
            tags = dict(relation.tags)
            categories = classify("relation", tags)
            if not categories:
                return
            self._insert("relation", relation, tags, categories)
            for i, member in enumerate(relation.members):
                self.members.append((
                    int(relation.id), i, str(member.type)[0],
                    int(member.ref), str(member.role or ""),
                ))
                if len(self.members) >= 20000:
                    self.flush()
                self.counts["relation_members"] += 1

    return Handler()


def build_index(source: Path, out: Path, report_path: Path,
                source_sha256: str, snapshot: str) -> dict:
    if not source.is_file() or source.stat().st_size <= 0:
        raise ValueError("Missing/empty reference-complete source PBF/XML")
    if not snapshot.isdigit() or len(snapshot) != 8:
        raise ValueError("Invalid source snapshot date")
    if not out.parent.exists():
        out.parent.mkdir(parents=True)
    if out.exists() or report_path.exists():
        raise FileExistsError("Refusing to overwrite national index or report")
    temp = out.with_suffix(out.suffix + ".incomplete")
    if temp.exists():
        raise FileExistsError("An incomplete index already exists")
    connection = sqlite3.connect(temp)
    try:
        prepare_db(connection)
        handler = make_handler(connection)
        # Filtered extract includes referenced nodes; geometry is computed from
        # *exact* OSM node refs, never stitched by proximity or spatial heuristics.
        handler.apply_file(str(source), locations=True, idx="flex_mem")
        handler.flush()
        if not handler.all_count:
            raise ValueError("Empty national index: refuse publication")
        connection.execute(
            "CREATE VIRTUAL TABLE object_rtree USING rtree(id,minlon,maxlon,minlat,maxlat)"
        )
        connection.execute("""
            INSERT INTO object_rtree
            SELECT rowid,bbox_min_lon,bbox_max_lon,bbox_min_lat,bbox_max_lat
            FROM objects WHERE bbox_min_lon IS NOT NULL
        """)
        connection.executescript("""
            CREATE INDEX objects_category_idx ON objects(primary_category);
            CREATE INDEX objects_name_idx ON objects(name);
            CREATE INDEX objects_osm_kind_idx ON objects(kind,osm_id);
            CREATE INDEX members_target_idx ON relation_members(member_kind,member_osm_id);
        """)
        missing = connection.execute("""
            SELECT COUNT(*) FROM relation_members m
            LEFT JOIN objects o ON o.kind=CASE m.member_kind
                WHEN 'n' THEN 'node' WHEN 'w' THEN 'way'
                WHEN 'r' THEN 'relation' ELSE '?' END
                AND o.osm_id=m.member_osm_id
            WHERE o.osm_id IS NULL
        """).fetchone()[0]
        meta = {
            "schema": SCHEMA,
            "sourceSnapshot": snapshot,
            "sourcePbfSha256": source_sha256,
            "stage": "G0",
            "indexableForSeo": False,
            "publishable": False,
            "licence": LICENCE,
            "attribution": ATTRIBUTION,
            "identityMethod": "Exact OSM kind+id only; no source crosswalk",
        }
        connection.executemany(
            "INSERT INTO metadata VALUES (?,?)",
            [(k, json.dumps(v, ensure_ascii=False)) for k, v in meta.items()],
        )
        row_count = connection.execute("SELECT COUNT(*) FROM objects").fetchone()[0]
        rtree_count = connection.execute(
            "SELECT COUNT(*) FROM object_rtree").fetchone()[0]
        member_count = connection.execute(
            "SELECT COUNT(*) FROM relation_members").fetchone()[0]
        connection.commit()
        if row_count != handler.all_count or member_count != handler.counts["relation_members"]:
            raise ValueError("Lost objects or relation members during indexing")
        report = {
            **meta, "createdAtUtc": datetime.now(timezone.utc).isoformat(),
            "objectCount": row_count,
            "spatialObjectCount": rtree_count,
            "relationMemberCount": member_count,
            "referencedMembersNotIndexedAsAtlasCandidates": missing,
            "counts": dict(sorted(handler.counts.items())),
            "geometry": dict(sorted(handler.geometry_counts.items())),
            "databaseFile": out.name,
            "notes": [
                "Unclassified ways are retained only as source geometry candidates, not trails",
                "Relation membership preserves source order and roles; no route continuity inferred",
                "RTree bounding boxes are geometric evidence, not access or safety assessments",
                "OSM-derived OpenClimbing records are not independent entities",
            ],
        }
    except BaseException:
        connection.close()
        temp.unlink(missing_ok=True)
        raise
    connection.close()
    temp.replace(out)
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--snapshot", required=True)
    parser.add_argument("--source-sha256", required=True)
    args = parser.parse_args()
    if len(args.source_sha256) != 64 or any(
            ch not in "0123456789abcdef" for ch in args.source_sha256.lower()):
        parser.error("Source SHA256 must be 64 hex digits")
    print(json.dumps(
        build_index(args.input, args.out, args.report,
                    args.source_sha256, args.snapshot),
        ensure_ascii=False, indent=2,
    ))


if __name__ == "__main__":
    main()
