#!/usr/bin/env python3
"""Reconcile G1 climbing routes with ORIGINAL OSM node coordinates, by exact
individually approved photo-topo identities. Never match by name/distance.

Inputs: official OpenClimbing SQLite, independently curated G1 catalog,
approved Commons OSM-route photo crosswalk. This is OSM *point evidence*, not
proof of a route's exact attack nor a 3D climbing line. No new G1 route exists.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3

SCHEMA = "cimabecco.climbing-route-osm-verified-point.v1"


def distance_m(a, b):
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2-lat1, lon2-lon1
    h = math.sin(dlat/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2
    return 12742000*math.asin(min(1,math.sqrt(h)))


def parent_context(route, by_id):
    current = route
    seen = set()
    closest_sector = None
    while current and current["id"] not in seen:
        seen.add(current["id"])
        if current["kind"] in ("sector","subsector") and closest_sector is None:
            closest_sector = current["id"]
        if current["kind"] == "site":
            return current, closest_sector
        current = by_id.get(current.get("parentId"))
    return None, None


def analyze(db, curated, approved, *, date=None, max_site_distance_m=1500):
    if curated.get("schema")!="cimabecco.climbing-curated-public.v1" or curated.get("qualityGate")!="G1":
        raise ValueError("Invalid canonical G1 catalog")
    if approved.get("schema")!="cimabecco.climbing-photo-topos-approved.v1" or approved.get("qualityGate")!="G1":
        raise ValueError("Unapproved photo identity manifest")
    db.row_factory = sqlite3.Row
    fields = {row[1] for row in db.execute("PRAGMA table_info(climbing_features)")}
    required = {"osmType","osmId","type","lat","lon","countryCode","tags","parentId"}
    if not required.issubset(fields):
        raise ValueError("OpenClimbing schema missing "+str(sorted(required-fields)))
    if db.execute("PRAGMA quick_check").fetchone()[0]!="ok":
        raise ValueError("SQLite integrity error")
    by_id = {row["id"]: row for row in curated["records"]}
    pairs = {}
    for photo in approved["photos"]:
        for route in photo["routes"]:
            rid, osm = route["curatedRouteId"], route["osmRouteId"]
            if not osm.startswith("osm:node:") or rid not in by_id or by_id[rid]["kind"]!="route":
                raise ValueError("Approved crosswalk does not identify a G1 route and OSM node")
            if rid in pairs and pairs[rid]!=osm:
                raise ValueError("Conflicting approved OSM mappings")
            pairs[rid] = osm
    rows=db.execute(
        "SELECT osmType,osmId,type,lat,lon,countryCode,tags,parentId "
        "FROM climbing_features WHERE lower(countryCode)='it' "
        "AND osmType='node' AND type IN ('route','route_bottom')"
    ).fetchall()
    routes = {"osm:node:"+str(row["osmId"]):row for row in rows}
    points = []
    audit = Counter()
    audit["approvedPhotoRouteLinks"] = len(pairs)
    audit["osmItalianRouteNodes"] = len(routes)
    audit["osmItalianRouteNodesWithCoords"] = sum(
      isinstance(row["lat"],(int,float)) and isinstance(row["lon"],(int,float))
      and 35<=row["lat"]<=49 and 5<=row["lon"]<=20 for row in rows)
    for rid, osm in sorted(pairs.items()):
        route = by_id[rid]
        row = routes.get(osm)
        if row is None:
            audit["noMatchingOpenClimbingNode"] += 1
            continue
        if not isinstance(row["lat"],(int,float)) or not isinstance(row["lon"],(int,float)):
            audit["missingNodeCoordinates"] += 1
            continue
        lat, lon = float(row["lat"]), float(row["lon"])
        if not (35<=lat<=49 and 5<=lon<=20):
            audit["outsideItalyBoundedArea"] += 1
            continue
        site, sector_id = parent_context(route,by_id)
        if site is None or not site.get("point"):
            audit["missingCuratedSiteGeo"] += 1
            continue
        dist=distance_m((lat,lon),(site["point"]["lat"],site["point"]["lon"]))
        if dist>max_site_distance_m:
            audit["distanceConflictHeldForReview"] += 1
            continue
        try:
            tags=json.loads(row["tags"]) if row["tags"] else {}
        except (ValueError,TypeError):
            tags={}
        classification = tags.get("climbing") if isinstance(tags,dict) else None
        # A 'route' node has a mapped location, NOT necessarily an attack.
        role = ("route_bottom" if classification=="route_bottom" or row["type"]=="route_bottom"
                else "route_node_not_necessarily_attack")
        points.append({
            "routeId":rid,"siteId":site["id"],"sectorId":sector_id,
            "osmRouteId":osm,"lat":lat,"lng":lon,
            "coordinateRole":role,"sourceProvider":"openstreetmap",
            "sourceUrl":"https://www.openstreetmap.org/node/"+str(row["osmId"]),
            "sourcePointMethod":"exact_approved_photo_osm_node_identity",
            "distanceToSourceSiteM":round(dist,1),
        })
        audit["verifiedRoutePointLinks"] += 1
        if sector_id: audit["linkedToCuratedSector"] += 1
    if not points:
        raise ValueError("No approved OSM node coordinates found: do not publish empty geo manifest")
    by_sector=defaultdict(set)
    for point in points:
        if point["sectorId"]:
            by_sector[point["sectorId"]].add((point["lat"],point["lng"]))
    audit["sectorsWith3DistinctPoints"]=sum(len(v)>=3 for v in by_sector.values())
    audit["sectorsWithAtLeastOnePoint"]=len(by_sector)
    audit["sitesWithRoutePoints"]=len({p["siteId"] for p in points})
    audit["routesNotPromoted"]=len(pairs)-len(points)
    manifest={
        "schema":SCHEMA,"qualityGate":"G1","sourceProvider":"osm-via-openclimbing",
        "dataLicense":"ODbL-1.0","individualRoutePoints":True,
        "isExactAttackGuarantee":False,"createdAt":date or datetime.now(timezone.utc).isoformat(),
        "points":points,
    }
    return manifest,dict(sorted(audit.items()))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sqlite",type=Path,required=True)
    p.add_argument("--curated",type=Path,default=Path("public/data/atlas/climbing-curated-public-v1.json"))
    p.add_argument("--approved-topos",type=Path,default=Path("public/data/atlas/climbing-photo-topos-approved-v1.json"))
    p.add_argument("--output",type=Path,default=Path("public/data/atlas/climbing-route-osm-verified-points-v1.json"))
    p.add_argument("--audit-output",type=Path,default=Path("build/climbing-geo/route-points-audit.json"))
    args=p.parse_args()
    with sqlite3.connect("file:"+str(args.sqlite.resolve())+"?mode=ro&immutable=1",uri=True) as db:
        manifest,audit=analyze(
            db,json.loads(args.curated.read_text(encoding="utf-8")),
            json.loads(args.approved_topos.read_text(encoding="utf-8")))
    for path,obj in [(args.output,manifest),(args.audit_output,audit)]:
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps(obj,sort_keys=True,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(json.dumps(audit,sort_keys=True))


if __name__=="__main__":
    main()
