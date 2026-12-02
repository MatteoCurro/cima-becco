#!/usr/bin/env python3
"""Read-only full-census climbing hierarchy audit, with one geographic case.
No automatic parenthood inferred from radius/name. No entity writes.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1] / "public/data/atlas"
# External mountain peak coordinates are ONLY a spatial SEARCH anchor.
# They are not the start of a route or a confirmed parent centre.
ROCCA = {"name": "Rocca Pendice", "lat": 45.33841, "lng": 11.68288,
         "geographicReference": "https://mapcarta.com/25738402", "radiusKm": 1.8}
KEYWORDS = re.compile(
    r"pendice|sasso dell[ea] grott|punta nord|punta della croce|"
    r"pilastro maurizio|dinamiche|numerate|diavolo|kundalini", re.I
)

def dist_km(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a["lat"], a["lng"], b["lat"], b["lng"]))
    x = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 12742*math.asin(min(1,math.sqrt(x)))

def fact(row,key):
    return row.get(key) is not None and row.get(key) != "" and row.get(key) != []

def normalized_name(name):
    unaccented="".join(ch for ch in unicodedata.normalize("NFKD",name or "")
                       if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+"," ",unaccented.lower()).strip()

def source_tag(row,*keys):
    tags = row.get("originalSourceTags") or {}
    return next((tags[k] for k in keys if tags.get(k)), None)

def count(rows,fn):
    return sum(bool(fn(row)) for row in rows)

def details(row,byid=None):
    obj = {"id":row["id"],"kind":row["sourceKind"],"name":row.get("name"),
           "coordinates": [row["lat"],row["lng"]],
           "sourceUrl":row.get("sourceUrl"),
           "link": "/falesie/?"+("via" if row["sourceKind"]=="route" else "luogo")+"="+quote(row["id"],safe=""),
           "cragParents":row.get("uniqueCragParentSourceIds",[]),
           "areaParents":row.get("uniqueAreaParentSourceIds",[]),
           "nestedCragSectorCandidate":row.get("nestedCragSectorCandidate",False)}
    if byid:
        obj["namedCragParents"] = [byid[x].get("name") for x in obj["cragParents"] if x in byid]
        obj["namedAreaParents"] = [byid[x].get("name") for x in obj["areaParents"] if x in byid]
    return obj

def audit(inv,ob):
    assert inv["recordCount"] == len(inv["records"])
    assert ob["recordCount"] == len(ob["records"])
    records = inv["records"]
    byid={r["id"]:r for r in records}
    kinds=Counter(r["sourceKind"] for r in records)
    crags=[r for r in records if r["sourceKind"] in ("crag","area")]
    route=[r for r in records if r["sourceKind"]=="route"]
    ob_routes=ob["records"]

    direct=defaultdict(set)
    child_crags=defaultdict(set)
    child_areas=defaultdict(set)
    for r in records:
        if r["sourceKind"]=="route":
            for p in r.get("uniqueCragParentSourceIds",[]):
                if byid.get(p,{}).get("sourceKind")=="crag":
                    direct[p].add(r["id"])
            for p in r.get("uniqueAreaParentSourceIds",[]):
                if byid.get(p,{}).get("sourceKind")=="area":
                    direct[p].add(r["id"])
        elif r["sourceKind"]=="crag":
            for p in r.get("uniqueCragParentSourceIds",[]):
                if byid.get(p,{}).get("sourceKind")=="crag" and p!=r["id"]:
                    child_crags[p].add(r["id"])
            for p in r.get("uniqueAreaParentSourceIds",[]):
                if byid.get(p,{}).get("sourceKind")=="area":
                    child_crags[p].add(r["id"])
        elif r["sourceKind"]=="area":
            for p in r.get("uniqueAreaParentSourceIds",[]):
                if byid.get(p,{}).get("sourceKind")=="area" and p!=r["id"]:
                    child_areas[p].add(r["id"])

    route_cov = {
        "originalGrade":count(route,lambda r:fact(r,"gradeReported")),
        "length":count(route,lambda r:fact(r,"lengthMinReportedM") or fact(r,"lengthMaxReportedM")),
        "numericBoltsTag":count(route,lambda r:(source_tag(r,"climbing:bolts") or "").isdigit()
            and 0<int(source_tag(r,"climbing:bolts") or "0")<=300),
        "numericPitchesTag":count(route,lambda r:(source_tag(r,"climbing:pitches") or "").isdigit()
            and 0<int(source_tag(r,"climbing:pitches") or "0")<=60),
        "stylesSourceColumn":count(route,lambda r:fact(r,"sourceClimbingTypesReported")),
        "sourceLineGeometry":count(route,lambda r:fact(r,"sourceGeometryLineCoordinates")),
        "declaredCragParent":count(route,lambda r:bool(r.get("uniqueCragParentSourceIds"))),
        "oneCragParent":count(route,lambda r:len(r.get("uniqueCragParentSourceIds",[]))==1),
        "multipleCragParents":count(route,lambda r:len(r.get("uniqueCragParentSourceIds",[]))>1),
        "onlyAreaParent":count(route,lambda r:not r.get("uniqueCragParentSourceIds")
            and bool(r.get("uniqueAreaParentSourceIds"))),
        "noDeclaredCragOrAreaParent":count(route,lambda r:not r.get("uniqueCragParentSourceIds")
            and not r.get("uniqueAreaParentSourceIds")),
        "sourceRock":count(route,lambda r:bool(source_tag(r,"climbing:rock","rock"))),
        "sourceElevation":count(route,lambda r:bool(source_tag(r,"ele"))),
        "unnamed":count(route,lambda r:not r.get("name")),
        "ungraded":count(route,lambda r:not r.get("gradeReported")),
    }
    place_cov = {
        "sourceRock":count(crags,lambda r:bool(source_tag(r,"climbing:rock","rock")
            or r.get("sourceMaterialsReported"))),
        "sourceOrientation":count(crags,lambda r:bool(source_tag(r,"climbing:orientation"))),
        "sourceWallHeight":count(crags,lambda r:bool(source_tag(r,"climbing:height","height"))),
        "sourceElevation":count(crags,lambda r:bool(source_tag(r,"ele"))),
        "sourceAccessTag":count(crags,lambda r:bool(source_tag(r,"access","climbing:access"))),
        "sourceMaterialColumn":count(crags,lambda r:fact(r,"sourceMaterialsReported")),
        "sourceInclinationsColumn":count(crags,lambda r:fact(r,"sourceInclinationsReported")),
        "sourceRoutesWithPhotoPositive":count(crags,lambda r:(r.get("sourceRoutesWithPhotoReported") or 0)>0),
        "sourceHasImagesTrue":count(crags,lambda r:r.get("sourceHasImagesReported") is True),
        "sourceFamilyTrue":count(crags,lambda r:r.get("sourceFamilyFriendlyReported") is True),
        "nestedCragSectorCandidates":count(crags,lambda r:r.get("nestedCragSectorCandidate") is True),
        "verifiedSectorIdentities":count(crags,lambda r:r.get("sectorIdentityVerified") is True),
        "parentsWithDirectRoutes":len(direct),
        "parentsWithChildCrags":len(child_crags),
        "parentsWithChildAreas":len(child_areas),
        "areasWithAtLeastOneChildCrag":count(
            [r for r in crags if r["sourceKind"]=="area"],
            lambda r:bool(child_crags.get(r["id"]))),
        "cragsWithAtLeastOneChildCrag":count(
            [r for r in crags if r["sourceKind"]=="crag"],
            lambda r:bool(child_crags.get(r["id"]))),
        "cragsOrAreasWithoutDirectRouteOrChildCrag":count(
            crags,lambda r:not direct.get(r["id"]) and not child_crags.get(r["id"])),
        "named":count(crags,lambda r:bool(r.get("name")))
    }
    ob_cov = {
        "grades":count(ob_routes,lambda r:bool(r.get("gradesReported"))),
        "lengthM":count(ob_routes,lambda r:fact(r,"lengthM")),
        "boltsCountReported":count(ob_routes,lambda r:fact(r,"boltsCountReported")),
        "historicalFirstAscent":count(ob_routes,lambda r:fact(r,"firstAscentReported")),
        "safetyClassification":count(ob_routes,lambda r:fact(r,"safetyClassificationReported")),
        "typesReported":count(ob_routes,lambda r:bool(r.get("typesReported"))),
        "pointCoordinates":count(ob_routes,lambda r:bool(r.get("point"))),
        "parentIdentityVerified":count(ob_routes,lambda r:r.get("parentIdentityVerified") is True)
    }

    # Two nationwide, reusable and reviewable structural anomaly detectors:
    # 1) A SOURCE route whose name explicitly starts with "Settore".
    # 2) Same named OSM route and OSM crag within 300m.
    # These are candidates, never automatic type conversions or parent edges.
    sectors_as_routes=[r for r in route if re.match(
        r"^\s*(?:settore|sector)\b",r.get("name") or "",re.I)]
    sectors_as_crags=[r for r in crags if re.match(
        r"^\s*(?:settore|sector)\b",r.get("name") or "",re.I)]
    crags_by_name=defaultdict(list)
    for r in crags:
        key=normalized_name(r.get("name"))
        if key:crags_by_name[key].append(r)
    same_name_pairs=[]
    for route_rec in route:
        key=normalized_name(route_rec.get("name"))
        if not key:continue
        for other in crags_by_name.get(key,()):
            distance=dist_km(route_rec,other)
            if distance<=0.3:
                same_name_pairs.append({
                    "route":details(route_rec),"crag":details(other),
                    "distanceKm":round(distance,3)})
    same_name_pairs.sort(key=lambda p:(p["distanceKm"],p["route"]["id"]))
    structure_candidates={
        "routeNamedExplicitSector":len(sectors_as_routes),
        "cragNamedExplicitSector":len(sectors_as_crags),
        "cragNamedSectorWithoutAnyParent":count(sectors_as_crags,
            lambda r:not r.get("uniqueCragParentSourceIds")
            and not r.get("uniqueAreaParentSourceIds")),
        "sameNamedRouteAndCragWithin300m":len(same_name_pairs),
        "routeNamedSectorExamples":[details(r) for r in sectors_as_routes[:18]],
        "crossTypeDuplicateExamples":same_name_pairs[:20],
        "reviewOnlyNoAutomaticMerging":True}
    matches=[]
    for r in records:
        if r["sourceKind"] not in ("area","crag","route"):continue
        name_hit=bool(KEYWORDS.search(r.get("name") or ""))
        distance=dist_km(ROCCA,r)
        if name_hit or distance<=ROCCA["radiusKm"]:
            obj=details(r,byid)
            obj["distanceFromReferenceKm"]=round(distance,3)
            obj["matchedBy"]="name" if name_hit else "geographic_candidate_only"
            obj["directRouteCount"]=len(direct.get(r["id"],()))
            obj["directChildCragCount"]=len(child_crags.get(r["id"],()))
            matches.append(obj)
    matches.sort(key=lambda r:(r["distanceFromReferenceKm"],r["name"] or "",r["id"]))
    near=[r for r in matches if r["distanceFromReferenceKm"]<=ROCCA["radiusKm"]]
    keyword=[r for r in matches if r["matchedBy"]=="name"]
    near_types=Counter(r["kind"] for r in near)
    return {
       "sourceOnlyG0":True,"sourceCounts":{"OSM":len(records),
           "OSMAreas":kinds["area"],"OSMCrags":kinds["crag"],
           "OSMRoutes":len(route),"routeTopTechnical":kinds["route_top"],
           "OpenBetaRoutes":len(ob_routes)},
       "routeFields":route_cov,"cragAndAreaFields":place_cov,
       "openBetaFields":ob_cov,"structureCandidates":structure_candidates,
       "routeGeometryExamples":[{
           **details(r,byid),
           "sourceLineVertices":len(r["sourceGeometryLineCoordinates"])
         } for r in sorted(
           (r for r in route if r.get("sourceGeometryLineCoordinates")),
           key=lambda r:(not bool(r.get("uniqueCragParentSourceIds")),r.get("name") or "",r["id"])
         )[:10]],
       "hierarchy":{"areas":kinds["area"],"crags":kinds["crag"],
           "candidateNestedCragsTotal":place_cov["nestedCragSectorCandidates"],
           "verifiedSectorIdentities":place_cov["verifiedSectorIdentities"],
           "cragChildrenRelations":sum(len(v) for v in child_crags.values()),
           "parentedRoutesByExplicitOSM":route_cov["declaredCragParent"],
           "missingParentRouteCount":route_cov["noDeclaredCragOrAreaParent"]},
       "roccaPendice":{"reference":ROCCA,
           "nameMatchesTotal":len(keyword),
           "referenceRadiusCandidateCount":len(near),
           "referenceRadiusKinds":dict(near_types),
           "nameMatches":keyword[:35],
           "nearbyOSMRecords":near[:80],
           "WARNING":"Proximity and sector-like names are CANDIDATES, not asserted genealogy."},
       "ui":{"OSMSourceFactsShown":"climbingRouteTechnicalFacts / climbingCragTechnicalFacts; unknown fields collapsed",
           "OpenBetaFactsShown":"OpenBetaBody",
           "sourceLineRendering":"AlpineAtlasMap original-climbing-lines, only valid 2+ vertex route lines",
           "standaloneSectorPages":False,
           "sourceOnlyNotSEO":True},
    }

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--output",type=Path)
    args=p.parse_args()
    inv=json.loads((ROOT/"climbing-openclimbing-all-inventory-source-g0-v1.json").read_text())
    ob=json.loads((ROOT/"climbing-openbeta-routes-source-g0-v1.json").read_text())
    report=audit(inv,ob)
    print("NATIONAL_CLIMBING_HIERARCHY_SUMMARY",json.dumps(
        {k:v for k,v in report.items() if k!="roccaPendice"},ensure_ascii=False))
    print("ROCCA_PENDICE_HIERARCHY_FINDINGS",json.dumps(
        report["roccaPendice"],ensure_ascii=False))
    if args.output:
        args.output.parent.mkdir(exist_ok=True,parents=True)
        args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")

if __name__=="__main__":main()
