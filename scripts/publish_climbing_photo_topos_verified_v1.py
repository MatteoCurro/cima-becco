#!/usr/bin/env python3
"""Deterministic, fail-closed G1 photo topo materialization.

Only the explicit editorial allowlist of Commons files and crags may publish.
The allowlist is based on separately checked Commons file pages (CC0, author
and EXIF camera location) and distinct G1 crag locations; route links require
exact original grade plus a unique normalized route name *within that crag*.
Unmatched, cross-site, ambiguous or differently graded lines stay G0.

This is not a broad automatic OSM/name crosswalk and creates no GPS coordinates.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import date
import json
import math
from pathlib import Path
import re
import unicodedata
from urllib.parse import quote

try:
    from .materialize_climbing_photo_topos_v1 import materialize
    from .import_openclimbing_sqlite_routes_v1 import dump
except ImportError:
    from materialize_climbing_photo_topos_v1 import materialize
    from import_openclimbing_sqlite_routes_v1 import dump

REVIEWED = "2026-11-30"
# filename: (G1 site ID, camera lat, camera lon, OSM parent relation, exact match count)
# Every photographic file page was inspected on Commons, including own-work
# author, CC0 license and embedded camera position.
APPROVED_PHOTOS = {
    "Castel Badia - Sonnenburg - Hauptwand.jpg": (
        "cragguide:/crags/castel-badia-sonnenburg", 46.792978, 11.880528, 19324830, 7),
    "Landro Classico - Hexentanz4.jpg": (
        "cragguide:/crags/landro", 46.625747, 12.224947, 19307265, 2),
    "Passo Falzarego - Sass de Stria.jpg": (
        "cragguide:/crags/sass-de-stria", 46.522919, 12.000222, 19317832, 26),
    "Pietra di Bismantova - Pilone Giallo.jpg": (
        "cragguide:/crags/pietra-di-bismantova", 44.419983, 10.413375, 18772922, 6),
}
AUTHOR = "Jvaclavik"
LICENSE = "CC0-1.0"
LICENSE_URL = "https://creativecommons.org/publicdomain/zero/1.0/"


def normalize(name: str) -> str:
    if not isinstance(name, str):
        return ""
    value = unicodedata.normalize("NFKD", name.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(
        ch for ch in value if not unicodedata.combining(ch)))


def normalize_grade(grade: str) -> str:
    """Preserve +/- and every grade modifier. NEVER collapse 6a+ into 6a."""
    return re.sub(r"\\s+", "", grade.strip().casefold()) if isinstance(grade, str) else ""


def km(a: dict, lat: float, lon: float) -> float:
    p1, p2 = math.radians(a["lat"]), math.radians(lat)
    dp, dl = p2 - p1, math.radians(lon - a["lon"])
    h = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 12742.0 * math.asin(min(1.0, math.sqrt(h)))


def build_reviewed_topos(candidates: dict, curated: dict) -> tuple[dict, dict]:
    by_id = {row["id"]: row for row in curated["records"]}
    site_of = {}
    for row in curated["records"]:
        seen = set()
        node = row
        while node and node["id"] not in seen:
            seen.add(node["id"])
            if node["kind"] == "site":
                site_of[row["id"]] = node["id"]
                break
            node = by_id.get(node.get("parentId"))

    routes_by_site = defaultdict(lambda: defaultdict(list))
    for row in curated["records"]:
        if row["kind"] == "route":
            routes_by_site[site_of.get(row["id"])][
                (normalize(row["name"]), normalize_grade(row.get("gradeReported")))].append(row)

    photos = {p["commonsFile"]: p for p in candidates["photos"]}
    approvals = []
    audit = {"approvedPhotos": 0, "approvedRoutePairs": 0,
             "unmatchedRoutePairsHeldInG0": 0, "approvalMethod":
             "reviewed Commons author/license/camera + G1 crag coordinate + unique name/grade"}
    for filename, (site_id, lat, lon, relation, expected) in APPROVED_PHOTOS.items():
        if filename not in photos or site_id not in by_id:
            raise ValueError("Missing approved photo or G1 site: " + filename)
        site = by_id[site_id]
        if site["kind"] != "site" or not site.get("point"):
            raise ValueError("Missing geographic G1 site evidence for " + filename)
        if km(site["point"], lat, lon) > 1.5:
            raise ValueError("Photo camera too far from the G1 site: " + filename)
        photo = photos[filename]
        media = {
            "author": AUTHOR, "license": LICENSE, "licenseUrl": LICENSE_URL,
            "sourcePageUrl": "https://commons.wikimedia.org/wiki/File:" +
                             quote(filename.replace(" ", "_"), safe="-_.()"),
            "reviewedAt": REVIEWED,
        }
        found = []
        seen_sources = set()
        for source in photo["routes"]:
            if source.get("sourceParentRelationOsmId") != relation:
                raise ValueError("OSM photo relation changed: " + filename)
            name, grade = source.get("name"), source.get("gradeReported")
            matches = routes_by_site[site_id][(normalize(name), normalize_grade(grade))] \
                if name and grade else []
            if len(matches) != 1:
                audit["unmatchedRoutePairsHeldInG0"] += 1
                continue
            if source["sourceRouteId"] in seen_sources:
                raise ValueError("Duplicate OSM route in the same photo")
            seen_sources.add(source["sourceRouteId"])
            match = matches[0]
            osm_type, osm_number = source["sourceRouteId"].split(":")[1:]
            found.append({
                "curatedRouteId": match["id"], "osmRouteId": source["sourceRouteId"],
                "commonsFile": filename, "matchedBy": "manual-review",
                "evidenceUrl": "https://www.openstreetmap.org/" + osm_type +
                               "/" + osm_number,
                "reviewedAt": REVIEWED, "media": media,
            })
        if len(found) != expected:
            raise ValueError(f"Review count changed for {filename}: "
                             f"{len(found)} rather than {expected}; re-review required")
        approvals.extend(found)
        audit["approvedPhotos"] += 1
        audit["approvedRoutePairs"] += len(found)
    crosswalk = {
        "schema": "cimabecco.climbing-photo-topos-crosswalk.v1",
        "approvals": approvals,
    }
    result = materialize(candidates, crosswalk, curated)
    if result["photoCount"] != len(APPROVED_PHOTOS) or result["routeLinksCount"] != 41:
        raise ValueError("Unexpected number of approved photo-topo mappings")
    return result, audit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", type=Path, required=True)
    parser.add_argument("--curated", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--audit-output", type=Path, required=True)
    args = parser.parse_args()
    candidates = json.loads(args.candidates.read_text(encoding="utf-8"))
    curated = json.loads(args.curated.read_text(encoding="utf-8"))
    approved, audit = build_reviewed_topos(candidates, curated)
    dump(args.output, approved)
    dump(args.audit_output, audit)
    print(json.dumps(audit, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
