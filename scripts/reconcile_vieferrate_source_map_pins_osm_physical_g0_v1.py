#!/usr/bin/env python3
"""VieFerrate author-linked map pins vs actual OSM physical ferrata ways, G0.

No geocoding, no Overpass, no third-party API: reads the 30 unclassified
source Google Maps Place points, 1,243 original way geometries and 249
historical articles + OSM candidates from releases already collected.

A map pin can be parking, a viewpoint, tour start or route reference.
Geographic proximity and similar names are triage, NOT verified sameAs,
route attachment, confirmed technical entry or safety status.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime,timezone
import csv
import json
import math
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import Point,shape
from shapely.ops import transform

MAP_CHANNEL="FERRATA_VIEFERRATE_SOURCE_LINKED_GOOGLE_MAP_REFERENCE_G0_V1"
DOCUMENT_CHANNEL="FERRATA_VIEFERRATE_249_FACTS_SPATIAL_SOURCE_DOCUMENTS_G0_V1"
OUTPUT_CHANNEL="FERRATA_VIEFERRATE_249_AUTHOR_MAP_PIN_OSM_PHYSICAL_PROXIMITY_G0_V1"
RADIUS_M=12000
MAX_CANDIDATES=16


def local_xy(lat,lng):
    proj=f"+proj=aeqd +lat_0={lat:.8f} +lon_0={lng:.8f} +datum=WGS84 +units=m +no_defs"
    return Transformer.from_crs("EPSG:4326",proj,always_xy=True).transform


def source_way_geoms(geo):
    if geo.get("type")!="FeatureCollection":
        raise ValueError("Invalid OSM original way GeoJSON")
    ways={}
    for item in geo.get("features",[]):
        props=item.get("properties") or {}
        sid=props.get("sourceId")
        if not isinstance(sid,str) or not sid.startswith("osm:way:") or sid in ways:
            raise ValueError("Non-unique OSM physical source identity")
        if props.get("routingAllowed") is not False or props.get("sourceOnly") is not True:
            raise ValueError("Attempt to treat raw ferrata way as a validated route")
        geometry=shape(item["geometry"])
        if geometry.geom_type!="LineString" or not geometry.is_valid or len(geometry.coords)<2:
            raise ValueError("Invalid original OSM ferrata line")
        ways[sid]=geometry
    return ways


def build(source_maps,spatial,geo,*,strict=True):
    if (source_maps.get("releaseChannel")!=MAP_CHANNEL or
        source_maps.get("qualityGate")!="G0" or
        source_maps.get("isPublished") is not False or
        source_maps.get("newG1")!=0 or source_maps.get("newG2")!=0):
        raise ValueError("Unreviewed article source-linked map reference dataset")
    if (spatial.get("releaseChannel")!=DOCUMENT_CHANNEL or
        spatial.get("qualityGate")!="G0" or
        spatial.get("isPublished") is not False or
        spatial.get("counts",{}).get("sameAsOSMVerified")!=0):
        raise ValueError("Unreviewed VieFerrate spatial source index")
    source_rows=source_maps.get("records",[])
    review_rows=spatial.get("records",[])
    if len(source_rows)!=len(set(r["sourceId"] for r in source_rows)) or \
       len(review_rows)!=len(set(r["documentSourceId"] for r in review_rows)):
        raise ValueError("Duplicate VieFerrate source document")
    by_id={r["documentSourceId"]:r for r in review_rows}
    if set(r["sourceId"] for r in source_rows)!=set(by_id):
        raise ValueError("Unmatched VieFerrate 249 article source census")
    ways=source_way_geoms(geo)
    if strict and (len(ways)!=1243 or len(source_rows)!=249):
        raise ValueError("Incomplete 249 source/1243 OSM way national census")
    records=[]
    coverage=Counter()
    for row in sorted(source_rows,key=lambda r:r["sourceId"]):
        ref=by_id[row["sourceId"]]
        if (row["sourceNameOriginal"]!=ref["sourceNameOriginal"] or
            row["sourceUrl"]!=ref["sourceUrl"]):
            raise ValueError("Original source map link and historical document identity changed")
        evidence=row.get("mapEvidence")
        if evidence is None:
            records.append({
              "sourceId":row["sourceId"],"sourceNameOriginal":ref["sourceNameOriginal"],
              "sourceUrl":row["sourceUrl"],"sourceMapPoint":None,
              "nearestPhysicalWayM":None,"sourceCandidateComponentDistances":[],
              "sourceMapPointStatus":"not_available","sameFerrataVerified":False,
              "routingAllowed":False})
            coverage["documentsPreserved"]+=1
            continue
        pin=evidence.get("soleSourceMapPointForReview")
        if not pin:
            records.append({
              "sourceId":row["sourceId"],"sourceNameOriginal":ref["sourceNameOriginal"],
              "sourceUrl":row["sourceUrl"],"sourceMapPoint":None,
              "nearestPhysicalWayM":None,"sourceCandidateComponentDistances":[],
              "sourceMapPointStatus":"no_single_explicit_place_pin",
              "sameFerrataVerified":False,"routingAllowed":False})
            coverage["documentsPreserved"]+=1
            continue
        if (pin.get("sameAsOSMVerified") is not False or
            pin.get("routingAllowed") is not False or
            pin.get("role")!="unclassified_source_linked_map_point_not_technical_entry"):
            raise ValueError("Source pin cannot become a confirmed ferrata entrance")
        lat,lng=pin.get("lat"),pin.get("lng")
        if not all(type(x) in (float,int) and math.isfinite(x)
                   for x in (lat,lng)) or not 35<=lat<=49 or not 5<=lng<=20:
            raise ValueError("Invalid source-linked original map pin")
        transformer=local_xy(lat,lng)
        near=[]
        # Original source way geometries only. Bbox coarse prefilter protects
        # CPU while never replacing the exact shortest line-to-point distance.
        for wid,geometry in ways.items():
            west,south,east,north=geometry.bounds
            if (lat<south-.15 or lat>north+.15 or
                lng<west-.22 or lng>east+.22):
                continue
            distance=round(transform(transformer,geometry).distance(Point(0,0)),1)
            if distance<=RADIUS_M:
                near.append((distance,wid))
        near.sort()
        nearest=near[0][0] if near else None
        distances=[]
        for component in ref.get("candidateComponents",[]):
            members=component["sourceOSMWayIds"]
            nearby=[(d,wid) for d,wid in near if wid in members]
            if not nearby:
                continue
            best,wid=min(nearby)
            distance_band=("under_500m" if best<=500 else
                          "under_2000m" if best<=2000 else
                          "under_5000m" if best<=5000 else "under_12000m")
            distances.append({
                "candidateSourceComponentId":component["sourceComponentId"],
                "nearestPhysicalWaySourceId":wid,
                "nearestOriginalSourcePhysicalWayDistanceM":best,
                "reviewDistanceBand":distance_band,
                "regionCompatibility":component["reviewRegionCompatibility"],
                "previousOSMSourceNameMatchesHistoricalDocument":True,
                "evidence":"source-linked_map_place_pin_to_original_osm_way_geometry",
                "sourceOnly":True,"sameFerrataVerified":False,
                "technicalEntryVerified":False,"routingAllowed":False,
            })
        distances.sort(key=lambda r:(r["nearestOriginalSourcePhysicalWayDistanceM"],
                                     r["candidateSourceComponentId"]))
        qualified=[x for x in distances if x["nearestOriginalSourcePhysicalWayDistanceM"]<=2000
                   and x["regionCompatibility"]=="administrative_region_consistent"]
        status=("single_name_region_and_source_pin_proximity_candidate_review"
                if len(qualified)==1 else
                "multiple_name_region_and_source_pin_proximity_candidates_review"
                if len(qualified)>1 else
                "source_map_pin_not_near_prior_documentary_osm_candidates")
        records.append({
            "sourceId":row["sourceId"],"sourceNameOriginal":ref["sourceNameOriginal"],
            "sourceUrl":row["sourceUrl"],
            "sourceMapPoint":pin,
            "sourceMapPointStatus":status,
            "nearestPhysicalWayM":nearest,
            "sourceCandidateComponentDistances":distances[:MAX_CANDIDATES],
            "otherNearbyNameCandidateComponents":max(0,len(distances)-MAX_CANDIDATES),
            "nearestSourcePhysicalWayCountWithin12000m":len(near),
            "sameFerrataVerified":False,"technicalEntryVerified":False,
            "routingAllowed":False,
        })
        coverage["documentsPreserved"]+=1
        coverage["sourceDocumentsWithSinglePlacePin"]+=1
        coverage["pinsWithAtLeastOnePhysicalWayWithin12Km"]+=nearest is not None
        coverage["pinsWithAtLeastOnePreviousNameAndRegionCandidateWithin2Km"]+=bool(qualified)
        coverage["pinsWithOnePreviousNameAndRegionCandidateWithin2Km"]+=len(qualified)==1
        coverage["pinsWithMultiplePreviousNameAndRegionCandidatesWithin2Km"]+=len(qualified)>1
        coverage["pinsWithoutNameAndRegionCandidateWithin2Km"]+=len(qualified)==0
    if strict and coverage["sourceDocumentsWithSinglePlacePin"]!=30:
        raise ValueError("Unexpected source-map pinned-point baseline")
    coverage.update({"originalSourceOSMWayGeometries":len(ways),
                     "physicalSameAsVerified":0,"newG1":0,"newG2":0})
    return {
      "releaseChannel":OUTPUT_CHANNEL,"schemaVersion":"1.0",
      "qualityGate":"G0","isPublished":False,"seoIndexable":False,
      "routingAllowed":False,"sameAsOSMVerified":False,
      "generatedAtUtc":datetime.now(timezone.utc).isoformat(),
      "sourceAttribution":"VieFerrate.it original articles and Google Maps links; original OSM geometry ODbL",
      "counts":dict(sorted(coverage.items())),"records":records,
      "interpretation":[
        "Thirty original article map pins are UNCLASSIFIED source geography (not technical entry or parking).",
        "Shortest segment-to-pin distance is computed from actual OSM LineString, not source bbox centroid.",
        "Even within 500 m, original name/region and map pin do NOT prove same physical ferrata.",
        "No Google Maps tiles or directions/GPX copied, only point coordinate in original author's link.",
        "No G1, G2, routing, SEO or current safety claims made.",
      ],
    }


def run(source_path,review_path,lines_path,out):
    r=build(json.loads(Path(source_path).read_text()),
            json.loads(Path(review_path).read_text()),
            json.loads(Path(lines_path).read_text()))
    target=Path(out).resolve()
    if "public" in target.parts or "src" in target.parts:
        raise ValueError("Unverified source map-pin review must remain nonpublic G0")
    target.mkdir(parents=True,exist_ok=True)
    (target/"source-pin-osm-way-review-g0.json").write_text(
        json.dumps(r,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    (target/"summary.json").write_text(
        json.dumps({k:r[k] for k in ("releaseChannel","qualityGate","isPublished",
            "seoIndexable","routingAllowed","generatedAtUtc","counts","interpretation")},
            ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    with (target/"source-pin-osm-distances-g0.csv").open("w",encoding="utf-8",newline="") as fp:
        w=csv.writer(fp)
        w.writerow(("sourceDocumentId","sourceName","sourceMapLat","sourceMapLon",
                    "nearestAnyOsmWayDistanceM","sourceOsmComponentId",
                    "nearbyMatchingOriginalWayId","distanceFromOriginalWayM",
                    "regionCompatibility","reviewState","sameFerrataIdentityVerified"))
        for row in r["records"]:
            point=row["sourceMapPoint"]
            for option in row["sourceCandidateComponentDistances"] or [None]:
                w.writerow((row["sourceId"],row["sourceNameOriginal"],
                 point["lat"] if point else "",point["lng"] if point else "",
                 row["nearestPhysicalWayM"] if point else "",
                 option["candidateSourceComponentId"] if option else "",
                 option["nearestPhysicalWaySourceId"] if option else "",
                 option["nearestOriginalSourcePhysicalWayDistanceM"] if option else "",
                 option["regionCompatibility"] if option else "",
                 row["sourceMapPointStatus"],"FALSE"))
    return r["counts"]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-maps",type=Path,required=True)
    p.add_argument("--source-review",type=Path,required=True)
    p.add_argument("--original-osm-lines",type=Path,required=True)
    p.add_argument("--out",type=Path,default=Path("build/via-ferrata-g0/source-pin-vs-physical-way"))
    a=p.parse_args()
    print(json.dumps(run(a.source_maps,a.source_review,a.original_osm_lines,a.out),
                     sort_keys=True,ensure_ascii=False))
if __name__=="__main__":main()
