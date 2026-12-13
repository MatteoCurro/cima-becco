#!/usr/bin/env python3
"""Read-only topology triage of the nationwide OSM G0 relation archive."""
import argparse
from collections import Counter
from contextlib import closing
from functools import lru_cache
from itertools import groupby
import json
from pathlib import Path
import sqlite3
import time
import zlib

from audit_trail_region_relation_identity_v1 import components, edge

SCHEMA = "cimabecco.osm-national-source-index.g0.v1"
CATEGORIES = ("hiking_route_relation", "ferrata_route_relation")


def classify(members, read_nodes):
    if not members:
        return "empty_members"
    ways, roles = [], set()
    for kind, ref, role in members:
        if kind == "r":
            return "nested_relation"
        if kind != "w":
            continue
        if role:
            roles.add(role)
        ways.append(ref)
    if not ways:
        return "no_ways"
    if len(ways) != len(set(ways)):
        return "repeated_ways"
    if roles:
        return "explicit_way_roles"
    edges, seq = set(), []
    for ref in ways:
        nodes = read_nodes(ref)
        if not nodes or len(nodes) < 2:
            return "missing_way_geometry"
        if any(a == b for a, b in zip(nodes, nodes[1:])):
            return "duplicate_consecutive_nodes"
        for a, b in zip(nodes, nodes[1:]):
            k = edge(a, b)
            if k in edges:
                return "repeated_edges"
            edges.add(k)
        seq.append(nodes)
    sizes, ends, branches = components(edges)
    if len(sizes) != 1:
        return "disconnected"
    if branches or ends not in (0, 2):
        return "branched"
    current = {seq[0][-1], seq[0][0]}
    for nodes in seq[1:]:
        a, b = nodes[0], nodes[-1]
        current = ({b} if a in current else set()) | ({a} if b in current else set())
        if not current:
            return "connected_unordered"
    return "continuous_loop_candidate" if ends == 0 else "continuous_path_candidate"


def audit(db, limit=None):
    meta = {k: json.loads(v) for k, v in db.execute("SELECT key,value FROM metadata")}
    if meta.get("schema") != SCHEMA or meta.get("stage") != "G0" or meta.get("publishable") is not False:
        raise ValueError("Expected read-only G0 source archive")

    @lru_cache(maxsize=16384)
    def read_nodes(ref):
        row = db.execute(
            "SELECT geometry_complete,osm_node_ids_zlib FROM objects WHERE kind='way' AND osm_id=?",
            (ref,),
        ).fetchone()
        if row and row[0] and row[1]:
            return json.loads(zlib.decompress(row[1]))
        return None

    stats, rows = {k: Counter() for k in CATEGORIES}, []
    started = time.monotonic()
    rels = db.execute(
        "SELECT osm_id,primary_category FROM objects WHERE kind='relation' "
        "AND primary_category IN (?,?) ORDER BY osm_id LIMIT ?",
        (*CATEGORIES, -1 if limit is None else limit),
    )
    for ident, category in rels:
        members = db.execute(
            "SELECT member_kind,member_osm_id,role FROM relation_members "
            "WHERE relation_osm_id=? ORDER BY ordinal", (ident,),
        ).fetchall()
        status = classify(members, read_nodes)
        stats[category][status] += 1
        rows.append([ident, category, status])
    return {"schema": "cimabecco.trail-relation-triage.g0.v1",
            "sourceSnapshot": meta.get("sourceSnapshot"),
            "limit": limit, "elapsedSeconds": round(time.monotonic() - started, 2),
            "isPublished": False, "accessVerified": False, "nationalCoverageVerified": False,
            "columns": ["osmRelationId", "sourceCategory", "status"],
            "counts": {cat: dict(counter) for cat, counter in stats.items()},
            "rows": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    target = args.output.resolve()
    if set(target.parts) & {"public", "dist"}:
        parser.error("Audit output must stay out of public and dist")
    if target == args.archive.resolve() or target.exists():
        parser.error("Audit output must be a new file, not the input archive")
    with closing(sqlite3.connect(args.archive.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        result = audit(db, args.limit)
    with target.open("x", encoding="utf-8") as out:
        json.dump(result, out, ensure_ascii=False, separators=(",", ":"))
        out.write("\n")
    print(json.dumps({k: v for k, v in result.items() if k != "rows"}, ensure_ascii=False))


if __name__ == "__main__":
    main()
