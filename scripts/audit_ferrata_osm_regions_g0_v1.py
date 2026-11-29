#!/usr/bin/env python3
"""Three bounded Alpine OSM cells around all 17 official G2 ferrata tour points.

Source discovery only: explicit way tags are physically mapped OSM *candidates*,
not a route, no actual cable/anchor validation, no direct provider same_as.
The published atlas and trekking importers are NEVER modified. Geometry and
way-level grades are kept in a temporary G0 audit for independent comparison.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import sys

from import_via_ferrata_g0_v1 import (
    ROOT, fetch_pilot, normalize, CHANNEL as WAY_CHANNEL, _explicit_way,
)
from import_trail_network_v1 import validate_bbox, canonical_source_json
from audit_ferrata_osm_physical_ways_g0_v1 import haversine_m
from audit_ferrata_official_osm_name_review_g0_v1 import matching

OFFICIAL = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
OUT = ROOT / "build/via-ferrata-g0/official-regional-physical-discovery"
CHANNEL = "FERRATA_REGIONAL_EXPLICIT_PHYSICAL_WAYS_G0_V1"
REGIONS = {
    "val_gardena": (46.47,11.65,46.65,11.89),
    "alto_garda_nord": (45.95,10.78,46.13,11.02),
    "alto_garda_sud": (45.80,10.80,45.96,11.04),
}
MAX_CANDIDATES_PER_FERRATA = 12
SOURCE_POINT_RADIUS_M = 14000


def validate_official(doc):
    if (doc.get("releaseChannel") != "FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1"
        or doc.get("isPublished") is not True
        or not isinstance(doc.get("entities"), list)
        or not 1 <= len(doc["entities"]) <= 80):
        raise ValueError("Official G2 corpus missing")
    slugs = set()
    for ferrata in doc["entities"]:
        slug = ferrata.get("slug")
        point = ferrata.get("geo",{}).get("point",{})
        if (ferrata.get("quality",{}).get("gate") != "G2"
            or ferrata.get("quality",{}).get("officialDocumentIdentityVerified") is not True
            or ferrata.get("quality",{}).get("routingAllowed") is not False
            or not isinstance(slug,str) or slug in slugs
            or point.get("role") != "official_route_reference_not_ferrata_entry"
            or not isinstance(point.get("lat"),(int,float))
            or not isinstance(point.get("lng"),(int,float))):
            raise ValueError("Source ferrata identity or non-entrance coordinate fails gate")
        lat,lon = point["lat"],point["lng"]
        if not any(s <= lat <= n and w <= lon <= e for s,w,n,e in REGIONS.values()):
            raise ValueError(f"Uncovered official source point: {slug}")
        slugs.add(slug)
    for bounds in REGIONS.values():
        validate_bbox(bounds)
    return doc["entities"]


def _line_distance_to_point_m(point, geometry):
    if geometry.get("type") != "LineString":
        raise ValueError("OSM source geometry not LineString")
    coords = geometry.get("coordinates")
    if not isinstance(coords,list) or len(coords)<2 or len(coords)>30000:
        raise ValueError("Unbounded OSM source way")
    distances=[]
    for row in coords:
        if not isinstance(row,list) or len(row)<2 or any(type(v) not in (int,float) or not math.isfinite(v) for v in row[:2]):
            raise ValueError("Malformed OSM coordinates")
        lon,lat=row[:2]
        if not 44 <= lat <= 48 or not 8 <= lon <= 15:
            raise ValueError("OSM geometry outside Alpine region")
        distances.append(haversine_m((point["lat"],point["lng"]),(lat,lon)))
    return round(min(distances),1)


def collapse_source_way_spans(segments):
    """Reconstruct ONE original OSM WAY from exact source graph span indexes.

    Physical-network junction splitting varies by bbox, even when the original
    way is identical. Reassemble only contiguous original indices and shared
    OSM node identities/coordinates, never by spatial proximity.
    """
    originals = {}
    for item in segments:
        if item.get("evidence") != "explicit_osm_way":
            continue
        sid = item.get("sourceIds", {}).get("osmWay")
        match = re.fullmatch(r"osm:way/([1-9][0-9]*):span/([0-9]+)-([0-9]+)",
                             str(item.get("id", "")))
        if not isinstance(sid, str) or not re.fullmatch(r"way/[1-9][0-9]*",sid):
            raise ValueError("Source way identity missing from physical graph")
        if not match or "way/" + match.group(1) != sid:
            raise ValueError("Cannot reconstruct G0 original source way without split positions")
        start, end = int(match.group(2)), int(match.group(3))
        refs = item.get("osmNodeIds")
        pts = item.get("geometry",{}).get("coordinates")
        if (end <= start or not isinstance(refs,list) or not isinstance(pts,list)
            or len(refs) != end-start+1 or len(pts) != len(refs)):
            raise ValueError("Broken physical graph source-way span")
        originals.setdefault(sid, []).append((start,end,item))
    way_spans = []
    for sid, ordered in sorted(originals.items()):
        ordered.sort(key=lambda x:(x[0],x[1]))
        if ordered[0][0] != 0:
            raise ValueError("Source way geometry lacks original first node")
        previous_end = 0
        all_refs,all_coords = [],[]
        master = ordered[0][2]
        for i, (start,end,item) in enumerate(ordered):
            if start != previous_end:
                raise ValueError("Source way spans not continuous by original OSM node index")
            if (item.get("originalSourceTags") != master.get("originalSourceTags")
                or item.get("sourceUpdatedAt") != master.get("sourceUpdatedAt")
                or item.get("sourceUrl") != master.get("sourceUrl")):
                raise ValueError("Conflicting source way tags/version within one region")
            refs = item["osmNodeIds"]
            pts = item["geometry"]["coordinates"]
            if i:
                if refs[0] != all_refs[-1] or pts[0] != all_coords[-1]:
                    raise ValueError("Graph source split does not share exact OSM node")
                all_refs.extend(refs[1:])
                all_coords.extend(pts[1:])
            else:
                all_refs.extend(refs)
                all_coords.extend(pts)
            previous_end = end
        result = dict(master)
        result["osmNodeIds"] = all_refs
        result["geometry"] = {"type":"LineString","coordinates":all_coords}
        result["lengthDerivedM"] = None  # never inherit a single subspan length
        result["originalSourceSpanCount"] = len(ordered)
        way_spans.append(result)
    return way_spans


def regional_discovery(official, normalized_regions, *, errors=None):
    entities = validate_official(official)
    errors = errors or []
    if set(normalized_regions) - set(REGIONS):
        raise ValueError("Unexpected regional input")
    found = {}
    bbox_summaries = {}
    for region in REGIONS:
        source = normalized_regions.get(region)
        if source is None:
            continue
        if source.get("releaseChannel") != WAY_CHANNEL or source.get("qualityGate") != "G0":
            raise ValueError("OSM physical-source normalizer gate missing")
        if tuple(source.get("bbox", [])) != REGIONS[region] or source.get("isPublished") is not False:
            raise ValueError("Incorrect source region or unintended publication")
        bbox_summaries[region] = {
            "bbox": list(REGIONS[region]),
            "sourceSnapshotSha256": source["sourceSnapshotSha256"],
            "sourceObjects": source["counts"]["sourceObjects"],
            "allPhysicalCandidates": source["counts"]["physicalFerrataCandidateSegments"],
            "explicitPhysicalWayCandidates": len(collapse_source_way_spans(source["segments"])),
            "routeRelationsCandidateCount": source["counts"]["ferrataItineraryCandidateRelations"],
            "capturedAtUtc": source.get("capturedAtUtc"),
        }
        for item in collapse_source_way_spans(source["segments"]):
            if item.get("evidence") != "explicit_osm_way":
                continue
            way = item.get("sourceIds",{}).get("osmWay","")
            if not re.fullmatch(r"way/[1-9][0-9]*",way):
                raise ValueError("Way ID missing from explicit OSM source")
            if item.get("qualityGate") != "G0" or not item.get("geometry"):
                raise ValueError("Invalid source way quality/geometry")
            wid=way.split("/",1)[1]
            if item.get("sourceUrl") != "https://www.openstreetmap.org/way/" + wid:
                raise ValueError("OSM physical way URL source mismatch")
            if not _explicit_way(item.get("originalSourceTags",{})):
                raise ValueError("Physical ferrata was not explicitly tagged on the OSM way")
            if not isinstance(item.get("osmNodeIds"), list) or len(item["osmNodeIds"])<2:
                raise ValueError("No true source node way geometry")
            evidence = {
                "osmWayId": wid, "osmWayUrl": item["sourceUrl"],
                "sourceUpdatedAt": item.get("sourceUpdatedAt"),
                "osmWayNameFromSource": item.get("nameFromSource"),
                "originalScaleFromOSMWay": item.get("technicalScaleOriginal"),
                "originalSourceTags": {k:v for k,v in item.get("originalSourceTags",{}).items()
                                      if k in ("highway","via_ferrata","via_ferrata_scale","name","ref",
                                               "access","foot","source:geometry")},
                "geometry": item["geometry"], "osmNodeIds": item["osmNodeIds"],
                "lengthDerivedM": None,
                "sourceGraphSpanCount": item["originalSourceSpanCount"],
                "observedRegions": [region],
                "sourceAreaSnapshotSha256": [source["sourceSnapshotSha256"]],
                "evidence": "explicit_ferrata_way_tag_osm_g0",
                "isWholeFerrata": False,
                "officialIdentityCrosswalkVerified": False,
                "sourceProviderGPXCompared": False,
                "technicalEntranceVerified": False,
                "technicalExitVerified": False,
                "routingAllowed": False,
            }
            original=found.get(wid)
            if original:
                for key in ("geometry","osmNodeIds","originalSourceTags","sourceUpdatedAt"):
                    if original[key] != evidence[key]:
                        raise ValueError("OSM way changed between regional source snapshots")
                original["observedRegions"].append(region)
                original["sourceAreaSnapshotSha256"].append(source["sourceSnapshotSha256"])
                original["sourceGraphSpanCount"] += evidence["sourceGraphSpanCount"]
            else:
                found[wid]=evidence
    candidates=[]
    for doc in entities:
        point=doc["geo"]["point"]
        own=[]
        for way in found.values():
            distance=_line_distance_to_point_m(point,way["geometry"])
            if distance > SOURCE_POINT_RADIUS_M:
                continue
            name=way["osmWayNameFromSource"]
            all_names=[doc["name"]]+[alias["value"] for alias in doc.get("aliases",[]) if alias.get("value")]
            named=[matching(n,name) for n in all_names]
            exact_name_hint=next((x for x in named if x is not None),None)
            own.append({
                "officialFerrataId":doc["id"],
                "officialSlug":doc["slug"],
                "officialSourceUrl":doc["sources"][0]["url"],
                "osmWayId":way["osmWayId"],
                "osmWayUrl":way["osmWayUrl"],
                "sourcePointToClosestWayVertexM":distance,
                "nameHint":exact_name_hint,
                "reason":"geographic_radius_from_official_whole_tour_point_only",
                "sourcePointIsNotTechnicalEntrance":True,
                "samePhysicalFerrataVerified":False,
                "routeContinuityVerified":False,
                "routingAllowed":False,
            })
        own.sort(key=lambda row:(row["sourcePointToClosestWayVertexM"],int(row["osmWayId"])))
        candidates.extend(own[:MAX_CANDIDATES_PER_FERRATA])
    candidates.sort(key=lambda x:(x["officialSlug"],x["sourcePointToClosestWayVertexM"],int(x["osmWayId"])))
    return {
        "schemaVersion":"1.0","releaseChannel":CHANNEL,
        "isPublished":False,"seoIndexable":False,
        "sourceCategory":"OpenStreetMap",
        "sourceLicence":"ODbL 1.0 · OpenStreetMap contributors",
        "qualityGate":"G0",
        "isRouteGraph":False,
        "isAuthoritativeFerrataGeometry":False,
        "sourceCurrentOperatingConditionsChecked":False,
        "routingAllowed":False,
        "newG1IdentityCrosswalks":0,
        "newG2Dossiers":0,
        "newG3Routes":0,
        "counts":{
            "officialG2Dossiers":len(entities),
            "regionsExpected":len(REGIONS),
            "regionsWithValidSource":len(normalized_regions),
            "sourceErrors":len(errors),
            "explicitPhysicalWayIds":len(found),
            "reviewOnlyGeographicProximityPairs":len(candidates),
            "physicallyVerifiedSourceSameAs":0,
        },
        "sourceRegions":bbox_summaries,
        "sourceErrors":errors,
        "explicitWaysG0":sorted(found.values(), key=lambda x:int(x["osmWayId"])),
        "reviewOnlyOfficialWayProximity":candidates,
    }


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=OUT)
    p.add_argument("--min-sources",type=int,default=2)
    args=p.parse_args()
    target=args.out.resolve()
    if not target.is_relative_to((ROOT/"build").resolve()):
        raise ValueError("Ferrata source-only regional audit cannot write outside build/")
    if not 0 <= args.min_sources <= len(REGIONS):
        raise ValueError("Invalid minimum source count")
    official=json.loads(OFFICIAL.read_text(encoding="utf-8"))
    validate_official(official)
    normalized, raw_sources, errors = {}, {}, []
    for region, bbox in REGIONS.items():
        try:
            source=fetch_pilot(bbox)
            timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds")
            normalized[region]=normalize(source,bbox=bbox,captured_at=timestamp,sat_index={})
            raw_sources[region]=source
        except (RuntimeError,OSError,TypeError,ValueError) as exc:
            errors.append({"region":region,"errorType":type(exc).__name__,
                           "message":str(exc)[:180],"sourceValidated":False})
    report=regional_discovery(official,normalized,errors=errors)
    target.mkdir(parents=True,exist_ok=True)
    raw_path=target/"raw-source"
    raw_path.mkdir(parents=True,exist_ok=True)
    for region,source in raw_sources.items():
        (raw_path/(region+".json")).write_text(
            canonical_source_json(source),encoding="utf-8")
    (target/"regional-ferrata-explicit-ways-g0-v1.json").write_text(
        json.dumps(report,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(report["counts"],ensure_ascii=False,sort_keys=True))
    for region,row in report["sourceRegions"].items():
        print(json.dumps({"region":region,**row},sort_keys=True))
    for e in report["sourceErrors"]:
        print(json.dumps(e,sort_keys=True))
    if report["counts"]["regionsWithValidSource"] < args.min_sources:
        raise SystemExit("Insufficient real Overpass region sources, no G2 promotion")


if __name__=="__main__":
    try:main()
    except (ValueError,TypeError,OSError) as exc:sys.exit(str(exc))
