#!/usr/bin/env python3
"""Reconcile all 2460 external crag names against 3139 individual OSM crags.

Second pass uses the ALREADY collected national web snapshot. Crucial QA:
HDBSCAN microclusters can span 58 km, so never geolocate an exact named crag
from a cluster medoid. An original OSM source feature is the geodetic unit.
No new website fetching and zero canonical changes.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime,timezone
import hashlib
import json
import math
from pathlib import Path

if __package__:
    from .reconcile_external_italy_crags_g0_v1 import norm, compare
else:
    from reconcile_external_italy_crags_g0_v1 import norm, compare

SCHEMA="cimabecco.external-crag-to-original-osm-crag-crosswalk.g0.v1"
SOURCE_SCHEMA="cimabecco.external-crag-location-inventory.g0.v1"
INVENTORY_CHANNEL="CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
EARTH_M=6371008.8


def crag_crosswalk(external, inventory, first):
    if (external.get("schema")!=SOURCE_SCHEMA or
        external.get("seoIndexable") is not False or
        external.get("licenseStatus")!="not_verified_no_publication" or
        inventory.get("releaseChannel")!=INVENTORY_CHANNEL or
        inventory.get("sourceOnlyCatalogue") is not True or
        inventory.get("recordCount")!=len(inventory.get("records",[])) or
        first.get("schema")!="cimabecco.climbing-site-adaptive-candidates.g0.v1"):
        raise ValueError("Invalid/unlicensed source inputs")
    sources=external["siteRecords"]
    crags=sorted((r for r in inventory["records"]
                  if r["sourceKind"]=="crag"),key=lambda x:x["id"])
    if len({x["id"] for x in crags})!=len(crags):
        raise ValueError("Duplicate OSM crag source IDs")
    if len({x["sourceId"] for x in sources})!=len(sources):
        raise ValueError("Duplicate source provider IDs")
    if not crags:
        raise ValueError("No source OSM crags")
    from sklearn.neighbors import BallTree
    import numpy as np
    coords=np.radians([[r["lat"],r["lng"]] for r in crags])
    tree=BallTree(coords,metric="haversine")
    group_by_source={}
    group_max_span={}
    for c in first["siteCandidates"]:
        group_max_span[c["id"]]=c.get("maxSpanM",0)
        for sid in c["sourceCragIds"]:
            if sid in group_by_source:
                raise ValueError("Original crag assigned to several microclusters")
            group_by_source[sid]=c["id"]
    if set(r["id"] for r in crags)!=set(group_by_source):
        raise ValueError("Crag preservation regression in microclusters")
    named=defaultdict(list)
    for r in crags:
        key=norm(r.get("name"))
        if len(key)>=6:
            named[key].append(r)
    # All source crag points in the original inventory, NEVER the candidate
    # medoid, become the geographic crosswalk for name-only provider rows.
    linked=[]
    statuses=Counter()
    linked_ids=Counter()
    for source in sources:
        point=source.get("point")
        key=norm(source.get("name"))
        exact=sorted(named.get(key,[]),key=lambda x:x["id"])
        record={
            "externalSourceId":source["sourceId"],
            "externalName":source.get("name"),
            "externalPointReported":point,
            "externalSourceUrl":source["sourceUrl"],
            "osmMatch":None,
            "candidateOsmSiteGroupIds":[],
            "nearestCragsByGeometry":[],
            "nameOnlyMatchesCount":len(exact),
            "decision":"unresolved",
            "qualityGate":"G0",
            "sameAsVerified":False,
            "canonicalId":None,
            "seoIndexable":False,
        }
        if point and source.get("name"):
            dists,indices=tree.query(np.radians([[point["lat"],point["lon"]]]),
                                     k=min(12,len(crags)))
            near=[]
            for index,d in zip(indices[0],dists[0]):
                r=crags[int(index)]
                near.append({
                    "osmCragSourceId":r["id"],"osmCragName":r.get("name"),
                    "osmPoint":{"lat":r["lat"],"lon":r["lng"]},
                    "distanceM":round(float(d)*EARTH_M,1),
                    "nameSimilarity":compare(source.get("name"),r.get("name")),
                    "microgroupId":group_by_source[r["id"]],
                })
            # Geographic anchor candidates must be the truly nearest original
            # source objects. Name similarity is a separate matching signal;
            # otherwise distant, similarly named crags can displace nearby sectors.
            near.sort(key=lambda c:(c["distanceM"],-c["nameSimilarity"]))
            record["nearestCragsByGeometry"]=near[:8]
            # Recheck exact lexical candidates (possibly farther than 12
            # nearest) against true crag positions, not dense-cluster centers.
            all_exact=[]
            for r in exact:
                # The direct provider-to-source distance is independent
                # of any other OSM crag distribution.
                a,b=math.radians(point["lat"]),math.radians(point["lon"])
                c,d=math.radians(r["lat"]),math.radians(r["lng"])
                hav=math.sin((c-a)/2)**2+math.cos(a)*math.cos(c)*math.sin((d-b)/2)**2
                dist=round(2*EARTH_M*math.asin(min(1,math.sqrt(hav))),1)
                all_exact.append((dist,r))
            all_exact.sort(key=lambda p:(p[0],p[1]["id"]))
            if all_exact and all_exact[0][0] <= 2500:
                first_dist,first_source=all_exact[0]
                next_dist=all_exact[1][0] if len(all_exact)>1 else None
                if next_dist is None or next_dist>=max(first_dist*2,first_dist+500):
                    record["decision"]="exact_osm_crag_name_and_coordinates_review"
                    record["osmMatch"]={
                        "osmCragSourceId":first_source["id"],
                        "osmCragPoint":{"lat":first_source["lat"],
                                        "lon":first_source["lng"]},
                        "distanceExternalToSourceM":first_dist,
                        "microgroupId":group_by_source[first_source["id"]],
                        "microgroupSpanM":group_max_span[
                            group_by_source[first_source["id"]]],
                        "originalCragGeometryNotMicrogroupMedoid":True,
                    }
                else:
                    record["decision"]="multiple_exact_named_crags_nearby_review"
            elif all_exact:
                record["decision"]="exact_osm_crag_name_but_far_from_external_gps"
            else:
                record["decision"]="geo_site_seed_without_crag_name_match"
        elif source.get("name"):
            if len(exact)==1:
                r=exact[0]
                record["decision"]="name_only_unique_original_osm_crag_review"
                record["osmMatch"]={
                    "osmCragSourceId":r["id"],
                    "osmCragPoint":{"lat":r["lat"],"lon":r["lng"]},
                    "coordinateProvenance":"original_osm_crag_not_external_gps",
                    "microgroupId":group_by_source[r["id"]],
                    "microgroupSpanM":group_max_span[group_by_source[r["id"]]],
                    "originalCragGeometryNotMicrogroupMedoid":True,
                }
            elif len(exact)>1:
                record["decision"]="name_only_multiple_original_osm_crags_review"
                record["exactNameSourceIds"]=[r["id"] for r in exact[:16]]
            else:
                record["decision"]="name_only_no_osm_crag_name_match"
        else:
            record["decision"]="missing_external_name"
        if record["osmMatch"]:
            linked_ids[record["osmMatch"]["osmCragSourceId"]]+=1
            record["candidateOsmSiteGroupIds"]=[record["osmMatch"]["microgroupId"]]
        elif record["nearestCragsByGeometry"]:
            record["candidateOsmSiteGroupIds"]=list(dict.fromkeys(
                x["microgroupId"] for x in
                sorted(record["nearestCragsByGeometry"],
                       key=lambda x:x["distanceM"])[:6]))
        statuses[record["decision"]]+=1
        linked.append(record)
    names_in_multiple_microgroups=0
    by_group=defaultdict(list)
    for row in linked:
        if row["osmMatch"]:
            by_group[row["osmMatch"]["microgroupId"]].append(row)
    for xs in by_group.values():
        if len(xs)>1:
            names_in_multiple_microgroups+=1
    wide=sum((g["maxSpanM"]>2000 for g in first["siteCandidates"]))
    original_qa={
        "osmSourceCrags":len(crags),
        "osmSourceCragsPreserved":len(group_by_source),
        "sourceMicrogroups":len(first["siteCandidates"]),
        "microgroupsSpanningOver2km":wide,
        "microgroupsSpanningOver10km":sum(
            c["maxSpanM"]>10000 for c in first["siteCandidates"]),
        "cragsInsideOver2kmMicrogroups":sum(
            c["cragCount"] for c in first["siteCandidates"] if c["maxSpanM"]>2000),
        "directMatchedSourceCragIds":len(linked_ids),
        "directMatchedCragsInOver2kmGroups":sum(
            group_max_span[group_by_source[sid]]>2000 for sid in linked_ids),
        "multipleProviderNamesReferencingSameMicrogroupCount":
            names_in_multiple_microgroups,
        "matchesUseOriginalCragPoint":True,
        "noMicrogroupMedoidUsedAsSourceCragLocation":True,
    }
    rocca=[
        x for x in linked if "rocca pendice" in norm(x["externalName"])]
    return {
        "schema":SCHEMA,
        "createdAtUtc":datetime.now(timezone.utc).isoformat(),
        "externalSourceProvider":"crag.guide",
        "externalSiteNamesCount":len(sources),
        "sourceProvenance":{
            "externalInputSchema":SOURCE_SCHEMA,
            "cragsFromInventoryChannel":INVENTORY_CHANNEL,
            "sourceLicenseNotVerified":True,
            "inputSha256":hashlib.sha256(json.dumps(
                external["sourceAudit"],sort_keys=True).encode()).hexdigest()},
        "summary":{
            "externalSitesWithProviderGps":sum(bool(s.get("point")) for s in sources),
            "decisions":dict(sorted(statuses.items())),
            "originalOsmGeometryAudit":original_qa,
            "roccaPendiceSourceNameAndPointFound":bool(rocca),
        },
        "roccaPendiceOriginalCragCheck":rocca[:3],
        "matches":linked,
        "quality":{"canonicalSitesCreated":0,"originalCragParentsChanged":0,
                   "sourceIdsDeleted":0,"seoIndexable":False,"sourceOnly":True,
                   "automaticallyVerifiedSameAs":0},
        "warnings":[
            "A crag in a HDBSCAN cluster spanning dozens of kilometres cannot inherit its medoid",
            "All provider point-less names matched to original OSM crag have OSM coordinate provenance",
            "External named anchors can define multi-sector site candidates but not verified parents",
            "Never promote G0 geographical proximity to a canonical site without evidence",
        ],
    }


def run(external_path,inventory_path,first_path,output_path):
    if output_path.exists():
        raise FileExistsError("Refusing to overwrite audit")
    external=json.loads(external_path.read_text(encoding="utf8"))
    inventory=json.loads(inventory_path.read_text(encoding="utf8"))
    first=json.loads(first_path.read_text(encoding="utf8"))
    result=crag_crosswalk(external,inventory,first)
    output_path.parent.mkdir(parents=True,exist_ok=True)
    output_path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",
                           encoding="utf8")
    print(json.dumps({"summary":result["summary"],"quality":result["quality"],
                      "rocca":result["roccaPendiceOriginalCragCheck"][:1]},
                     ensure_ascii=False,indent=2))
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--external",required=True,type=Path)
    p.add_argument("--inventory",required=True,type=Path)
    p.add_argument("--microgroups",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path)
    a=p.parse_args()
    run(a.external,a.inventory,a.microgroups,a.output)


if __name__=="__main__":
    main()
