#!/usr/bin/env python3
"""Extract Italian OpenClimbing photographic route topos without publishing them.

The data lives in OSM wikimedia_commons[:N] and the corresponding :path tag.
This is a source-only candidate index: OSM identity is authoritative, never
join the curated crag.guide catalogue on name or geographic proximity.
No user profiles/ticks, no source thumbnails, no copyrighted guide screenshots.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3

if __package__:
    from .import_openclimbing_sqlite_routes_v1 import SQLITE_HEADER, dump
else:
    from import_openclimbing_sqlite_routes_v1 import SQLITE_HEADER, dump

SCHEMA = "cimabecco.climbing-photo-topos-source.v1"
FILE_TAG = re.compile(r"^wikimedia_commons(?::((?:[2-9]|[1-9][0-9]+)))?$")
TOKEN = re.compile(r"^(0(?:\.\d+)?|1(?:\.0+)?),(0(?:\.\d+)?|1(?:\.0+)?)([ABPSU]?)(:?)$")
IDENTITY = re.compile(r"^(?:node|way|relation)$")
VALID_IMAGE = re.compile(r"\.(?:jpe?g|png|webp|tiff?)$", re.I)
REQUIRED = {"type", "osmType", "osmId", "name", "nameRaw", "gradeTxt",
            "countryCode", "tags", "parentId"}


def parse_path(raw):
    """Return the exact normalized 2D line and source-specific point markers.

    Colon after a point marks the following segment dotted in OpenClimbing.
    No interpolation and no conversion to GPS geometry.
    """
    if not isinstance(raw, str) or not 3 <= len(raw) <= 16000:
        return None
    pieces = raw.split("|")
    if not 2 <= len(pieces) <= 160:
        return None
    points = []
    for token in pieces:
        match = TOKEN.fullmatch(token)
        if not match:
            return None
        x, y = float(match.group(1)), float(match.group(2))
        if not (0 <= x <= 1 and 0 <= y <= 1):
            return None
        points.append({"x": x, "y": y, "marker": match.group(3) or None,
                       "dottedNext": bool(match.group(4))})
    if len({(p["x"], p["y"]) for p in points}) < 2:
        return None
    points[-1]["dottedNext"] = False
    return points


def parse_commons_file(raw):
    if not isinstance(raw, str) or not raw.startswith("File:"):
        return None
    name = raw[5:].replace("_", " ").strip()
    if not name or len(name) > 240 or not VALID_IMAGE.search(name):
        return None
    if any(c in name for c in ("<", ">", "#", "?", chr(92), chr(10), chr(13))):
        return None
    return name


def extract(db, *, now=None, minimum=0):
    stamp = now or datetime.now(timezone.utc).isoformat()
    db.row_factory = sqlite3.Row
    fields = {x[1] for x in db.execute("PRAGMA table_info(climbing_features)")}
    if not REQUIRED.issubset(fields):
        raise ValueError("OpenClimbing SQLite schema drift")
    if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
        raise ValueError("Broken SQLite database")
    rows = db.execute(
        "SELECT type, osmType, osmId, name, nameRaw, gradeTxt, tags, parentId "
        "FROM climbing_features WHERE lower(countryCode)='it' "
        "AND type IN ('route', 'route_bottom') ORDER BY osmType, osmId"
    ).fetchall()
    photos = {}
    identities = set()
    audit = Counter()
    for r in rows:
        audit["routesScanned"] += 1
        if not IDENTITY.fullmatch(r["osmType"]) or type(r["osmId"]) is not int or r["osmId"] <= 0:
            audit["invalidIdentity"] += 1
            continue
        key = "osm:" + r["osmType"] + ":" + str(r["osmId"])
        if key in identities:
            raise ValueError("Duplicate OSM route identifier")
        identities.add(key)
        try:
            tags = json.loads(r["tags"]) if r["tags"] else {}
        except (ValueError, TypeError):
            audit["invalidTags"] += 1
            continue
        if not isinstance(tags, dict):
            audit["invalidTags"] += 1
            continue
        for tag, value in sorted(tags.items()):
            if not isinstance(tag, str) or not FILE_TAG.fullmatch(tag):
                continue
            filename = parse_commons_file(value)
            line = parse_path(tags.get(tag + ":path"))
            if not filename or not line:
                audit["unusableImagePathPairs"] += 1
                continue
            photo_key = filename.casefold()
            photo = photos.setdefault(photo_key, {"commonsFile": filename, "routes": []})
            if photo["commonsFile"] != filename:
                audit["commonsFilenameVariants"] += 1
            if any(p["sourceRouteId"] == key for p in photo["routes"]):
                continue
            label = r["name"] or r["nameRaw"]
            name = label.strip()[:180] if isinstance(label, str) and label.strip() else None
            grade = r["gradeTxt"]
            photo["routes"].append({
                "sourceRouteId": key,
                "sourceKind": r["type"],
                "name": name,
                "gradeReported": grade.strip()[:48] if isinstance(grade, str) and grade.strip() else None,
                "sourceParentRelationOsmId": r["parentId"] if type(r["parentId"]) is int and r["parentId"] > 0 else None,
                "points": line,
                "sourcePathTag": tag + ":path",
            })
            audit["validImageRoutePairs"] += 1
    out = sorted(photos.values(), key=lambda p: p["commonsFile"].casefold())
    for item in out:
        item["routes"].sort(key=lambda r: r["sourceRouteId"])
    audit["distinctPhotos"] = len(out)
    audit["routesWithTopo"] = len({r["sourceRouteId"] for p in out for r in p["routes"]})
    if audit["routesScanned"] < minimum:
        raise ValueError("Source snapshot smaller than expected")
    source = {
        "schema": SCHEMA, "generatedAt": stamp,
        "countryCode": "it", "sourceProvider": "openstreetmap-via-openclimbing",
        "dataLicense": "ODbL-1.0", "qualityGate": "G0",
        "approvedForPublic": False, "seoIndexable": False,
        "sourceOnly": True, "photos": out
    }
    return source, dict(sorted(audit.items()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite", type=Path, required=True)
    parser.add_argument("--output", type=Path,
                        default=Path("build/climbing-topos/openclimbing-candidates.json"))
    parser.add_argument("--audit-output", type=Path,
                        default=Path("build/climbing-topos/audit.json"))
    parser.add_argument("--minimum", type=int, default=0)
    args = parser.parse_args()
    if args.sqlite.open("rb").read(16) != SQLITE_HEADER:
        raise ValueError("Expected SQLite database")
    conn = sqlite3.connect("file:" + str(args.sqlite.resolve()) + "?mode=ro&immutable=1", uri=True)
    try:
        source, audit = extract(conn, minimum=args.minimum)
    finally:
        conn.close()
    dump(args.output, source)
    dump(args.audit_output, audit)
    print(json.dumps(audit, sort_keys=True))


if __name__ == "__main__":
    main()
