#!/usr/bin/env python3
"""Fail-closed audit of the entire live G0 climbing inventory and deep-link coverage.

No field enrichment, guessed parent, source merge or new SEO page is performed.
The UI derives all dossiers from this same source set.
"""
from __future__ import annotations
from collections import Counter
import json
from pathlib import Path
import re
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1] / "public/data/atlas"
OSM_ID = re.compile(r"osm:(?:node|way|relation):[1-9]\d{0,14}\Z")
OB_ID = re.compile(r"openbeta:climb:[0-9a-f-]{36}\Z")


def audit(inventory, openbeta):
    expected = {"area", "crag", "route", "route_top"}
    if (inventory.get("releaseChannel") != "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
            or inventory.get("seoIndexable") is not False
            or inventory.get("individualPagesAllowed") is not False
            or inventory.get("isPublishedG1") is not False
            or inventory.get("isPublishedG2") is not False
            or openbeta.get("releaseChannel") != "CLIMBING_OPENBETA_ROUTE_SOURCE_G0_V1"
            or openbeta.get("seoIndexable") is not False
            or openbeta.get("individualPagesAllowed") is not False
            or openbeta.get("isPublishedG1") is not False
            or openbeta.get("isPublishedG2") is not False):
        raise ValueError("Source-only G0 publication contract violated")
    records = inventory.get("records")
    other = openbeta.get("records")
    if not isinstance(records, list) or not isinstance(other, list):
        raise ValueError("Incomplete catalogues")
    if inventory.get("recordCount") != len(records) or openbeta.get("recordCount") != len(other):
        raise ValueError("Inventory denominators invalid")
    kinds = Counter()
    ids = set()
    links = set()
    osm_routes = []
    for r in records:
        key = r.get("id")
        kind = r.get("sourceKind")
        if (not isinstance(key, str) or not OSM_ID.fullmatch(key) or key in ids
                or kind not in expected or r.get("qualityGate") != "G0"
                or r.get("seoIndexable") is not False
                or r.get("individualPageAllowed") is not False):
            raise ValueError(f"Invalid or duplicate OSM G0 entity: {key}")
        ids.add(key)
        kinds[kind] += 1
        if kind in {"route", "crag", "area"}:
            page = "/falesie/?" + ("via" if kind == "route" else "luogo") + "=" + quote(key, safe="")
            if page in links:
                raise ValueError("Duplicate source dossier deep link")
            links.add(page)
        if kind == "route":
            osm_routes.append(r)
    if dict(kinds) != {k: v for k, v in inventory.get("sourceTypeCounts", {}).items() if v}:
        raise ValueError("OSM source type distribution drift")
    ob_ids = set()
    for r in other:
        key = r.get("id")
        if (not isinstance(key, str) or not OB_ID.fullmatch(key) or key in ob_ids or key in ids
                or r.get("qualityGate") != "G0" or r.get("seoIndexable") is not False
                or r.get("parentSourceId") is not None or r.get("parentIdentityVerified") is not False):
            raise ValueError(f"Invalid OpenBeta source-only route identity: {key}")
        ob_ids.add(key)
        links.add("/falesie/?via=" + quote(key, safe=""))
    route_count = kinds["route"] + len(other)
    documented = kinds["route"] + kinds["crag"] + kinds["area"] + len(other)
    if len(links) != documented or route_count != len(osm_routes) + len(other):
        raise ValueError("One G0 dossier per source entity not guaranteed")
    # Existing released source minimums, not a claim of complete Italian rock routes.
    if kinds["route"] < 3197 or kinds["crag"] < 3139 or kinds["area"] < 67 or len(other) < 64:
        raise ValueError("Massive source dataset has regressed below published census")
    return {
        "sourceOnly": True, "publishedG1": 0, "publishedG2": 0, "seoPagesCreated": 0,
        "sourceRecordsOSM": len(records), "osmKindCounts": dict(sorted(kinds.items())),
        "openbetaRoutes": len(other), "allRouteDossiers": route_count,
        "allPlaceDossiers": kinds["area"] + kinds["crag"],
        "allBrowsableDossiers": documented,
        "technicalRouteTopRecordsNotPromoted": kinds["route_top"],
        "osmRoutesWithoutGradeStillBrowsable": sum(r.get("gradeReported") is None for r in osm_routes),
        "osmRoutesWithoutNameStillBrowsable": sum(not r.get("name") for r in osm_routes),
        "osmRoutesWithCragParentEvidence": sum(bool(r.get("uniqueCragParentSourceIds")) for r in osm_routes),
        "allIndividualLinksUnique": True,
        "warning": "Published source G0 != verified geographic identity or entire Italy climbing census",
    }


def main():
    inv = json.loads((ROOT / "climbing-openclimbing-all-inventory-source-g0-v1.json").read_text())
    ob = json.loads((ROOT / "climbing-openbeta-routes-source-g0-v1.json").read_text())
    report = audit(inv, ob)
    print("CLIMBING_MASS_CATALOG_AUDIT", json.dumps(report, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
