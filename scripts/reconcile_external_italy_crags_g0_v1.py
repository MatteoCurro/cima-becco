#!/usr/bin/env python3
"""National source crag names/locations -> Cima Becco OSM-site evidence crosswalk.

Read-only G0: relative spatial candidate ranking plus exact/near name evidence;
never treats geographical proximity as canonical parent/identity.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from difflib import SequenceMatcher
import hashlib
import json
import math
from pathlib import Path
import re
import unicodedata

SCHEMA = "cimabecco.national-external-climbing-site-crosswalk.g0.v1"
SOURCE_SCHEMA = "cimabecco.external-crag-location-inventory.g0.v1"
SITES_SCHEMA = "cimabecco.climbing-site-adaptive-candidates.g0.v1"
SECOND_SCHEMA = "cimabecco.climbing-adaptive-site-refinement.g0.v1"
EARTH_M = 6371008.8
STOP = frozenset({"falesia","falesie","parete","pareti","settore","settori",
                  "arrampicata","climbing","site","crag","rock",
                  "di","del","dello","della","dei","degli","delle","de","da","la","il","lo"})


def norm(value):
    if not isinstance(value,str):
        return ""
    value="".join(c for c in unicodedata.normalize("NFKD",value.casefold())
                  if not unicodedata.combining(c))
    parts=re.findall(r"[a-z0-9]+",value)
    return " ".join(p for p in parts if p not in STOP)


def compare(a,b):
    x,y=norm(a),norm(b)
    if not x or not y:
        return 0.0
    if x==y:
        return 1.0
    return round(SequenceMatcher(None,x,y).ratio(),3)


def jsonfile(path, schema):
    d=json.loads(path.read_text(encoding="utf8"))
    if d.get("schema")!=schema or not isinstance(d,dict):
        raise ValueError(f"Invalid schema {path.name}")
    return d


def candidate_spatial(externals, candidates, nearest_count=8, osm_crags=()):
    # Source-id crosswalk retains every original crag name, including names
    # beyond the first 36 display-only names in large candidate clusters.
    crag_to_site = {sid:c["id"] for c in candidates
                    for sid in c["sourceCragIds"]}
    names = defaultdict(set)
    for c in candidates:
        for value in ([c.get("nameCandidate")] + c.get("sourceCragNames",[])):
            key=norm(value)
            if len(key)>=6:
                names[key].add(c["id"])
    for raw in osm_crags:
        if raw.get("sourceKind")!="crag":
            continue
        key=norm(raw.get("name"))
        sid=raw.get("id")
        if len(key)>=6 and sid in crag_to_site:
            names[key].add(crag_to_site[sid])
    by_candidate = {c["id"]:c for c in candidates}
    import numpy as np
    from sklearn.neighbors import BallTree
    coords=np.radians([[c["coordinates"]["lat"],c["coordinates"]["lng"]]
                       for c in candidates])
    tree=BallTree(coords,metric="haversine")
    k=min(nearest_count,len(candidates))
    matched=[]
    counter=Counter()
    for ext in externals:
        p=ext.get("point")
        item={"externalSourceId":ext["sourceId"],"externalName":ext.get("name"),
              "externalPoint":p,"sourceUrl":ext["sourceUrl"],"candidates":[],
              "suggestedCandidateId":None,"decision":"unresolved",
              "sourceEvidenceOnly":True}
        if not ext.get("name"):
            item["decision"]="missing_external_name"
            counter[item["decision"]]+=1
            matched.append(item)
            continue
        if not p:
            group_ids=sorted(names.get(norm(ext["name"]),[]))
            if len(group_ids)==1:
                candidate=by_candidate[group_ids[0]]
                item["decision"]="unique_osm_name_without_external_coordinates_review"
                item["suggestedCandidateId"]=candidate["id"]
                item["osmDerivedLocationProposal"]={
                    "point":candidate["coordinates"],
                    "source":"osm_crag_cluster_representative",
                    "notExternalGps":True,
                    "notVerifiedSameAs":True}
                item["candidates"]=[{
                    "candidateId":candidate["id"],
                    "bestNameScore":1.0,
                    "distanceToSiteRepresentativeM":None,
                    "nameMatchType":"exact_normalized_osm_crag_name",
                    "cragCount":candidate["cragCount"]}]
            else:
                item["decision"]=("ambiguous_osm_name_without_external_coordinates"
                    if group_ids else "unlocated_source_name_no_osm_match")
                item["candidateNameMatches"]=group_ids[:12]
            counter[item["decision"]]+=1
            matched.append(item)
            continue
        ds,is_=tree.query(np.radians([[p["lat"],p["lon"]]]),k=k)
        options=[]
        for i,d in zip(is_[0],ds[0]):
            c=candidates[int(i)]
            original_names=([
                c.get("nameCandidate")] if c.get("nameCandidate") else []) + [
                    name for name in c.get("sourceCragNames",[])
                    if isinstance(name,str)]
            scores=[(compare(ext["name"],name),name) for name in original_names]
            score,name=max(scores,default=(0.0,None))
            dist=round(float(d)*EARTH_M,1)
            options.append({
                "candidateId":c["id"],
                "distanceToSiteRepresentativeM":dist,
                "bestNameScore":score,
                "bestNameSource":name,
                "cragCount":c["cragCount"],
                "nameCandidate":c.get("nameCandidate"),
                "reviewReasons":c.get("reviewReasons",[]),
            })
        options.sort(key=lambda z:(-z["bestNameScore"],
                    z["distanceToSiteRepresentativeM"],z["candidateId"]))
        item["candidates"]=options[:5]
        matches=[o for o in options if o["bestNameScore"]>=0.91]
        if matches:
            exact=sorted(matches,key=lambda x:(x["distanceToSiteRepresentativeM"],
                                                  x["candidateId"]))
            best=exact[0]
            # The distance is used only to grade evidence for review. This
            # never creates a canonical or verified site relationship.
            if best["distanceToSiteRepresentativeM"] <= 2500:
                item["suggestedCandidateId"]=best["candidateId"]
                item["decision"]=("strong_name_geo_review" if
                    len(matches)==1 else "ambiguous_same_name_review")
            else:
                item["decision"]="name_match_spatially_distant_review"
        else:
            nearest=sorted(options,key=lambda o:o["distanceToSiteRepresentativeM"])
            item["decision"]="geo_only_needs_parent_name_review"
            item["nearestCandidateId"]=nearest[0]["candidateId"]
            item["nearestCandidateDistanceM"]=nearest[0]["distanceToSiteRepresentativeM"]
        counter[item["decision"]]+=1
        matched.append(item)
    return matched,dict(sorted(counter.items()))


def reference_pairs(externals, second, *, nearest_count=5):
    """Crosswalk named web crags against proposed sector-only site merges."""
    import numpy as np
    from sklearn.neighbors import BallTree
    located=[e for e in externals if e.get("point") and e.get("name")]
    if not located:
        return []
    tree=BallTree(np.radians([
        [e["point"]["lat"],e["point"]["lon"]] for e in located]),metric="haversine")
    proposals=[]
    for pair in second["siteMergeReviewProposals"]:
        points=pair.get("sourceMicrogroupCoordinates",[])
        if len(points)!=2:
            continue
        center={"lat":sum(p["lat"] for p in points)/2,
                "lon":sum(p["lng"] for p in points)/2}
        d,i=tree.query(np.radians([[center["lat"],center["lon"]]]),
                       k=min(nearest_count,len(located)))
        nearest=[{
            "externalSourceId":located[int(x)]["sourceId"],
            "externalName":located[int(x)]["name"],
            "sourceUrl":located[int(x)]["sourceUrl"],
            "distanceToProposalCenterM":round(float(dist)*EARTH_M,1),
        } for x,dist in zip(i[0],d[0])]
        nearest.sort(key=lambda x:x["distanceToProposalCenterM"])
        proposals.append({
            "siteMergeReviewId":pair["id"],
            "microclusterIds":pair["microclusterIds"],
            "sourceCragIds":pair["sourceCragIds"],
            "namedExternalCandidates":nearest,
            "siteNameConfirmed":False,
            "decision":"external_named_anchor_review_required",
            "notPromoted":True})
    return proposals


def crosswalk(source, first, second, osm_crags=()):
    if (source.get("licenseStatus")!="not_verified_no_publication"
            or source.get("canonicalSitesCreated")!=0
            or source.get("seoIndexable") is not False):
        raise ValueError("Unsafe external source status")
    ext=source.get("siteRecords")
    groups=first.get("siteCandidates")
    if (not isinstance(ext,list) or not isinstance(groups,list) or not groups
            or second.get("quality",{}).get("canonicalSitesCreated")!=0):
        raise ValueError("Incomplete national source or first/second pass")
    if len({e["sourceId"] for e in ext})!=len(ext):
        raise ValueError("Duplicate external source identity")
    matched,metrics=candidate_spatial(ext,groups,osm_crags=osm_crags)
    extra=reference_pairs(ext,second)
    by_id={e["sourceId"]:e for e in ext}
    rocca=[p for p in extra if "candidate:00340" in p["microclusterIds"]
           and "candidate:00463" in p["microclusterIds"]]
    geographic_rocca=[
        {"externalSourceId":e["sourceId"],"name":e["name"],
         "coordinates":e["point"],"sourceUrl":e["sourceUrl"]}
        for e in ext if "rocca pendice" in norm(e.get("name"))]
    if geographic_rocca and rocca:
        coords=geographic_rocca[0]["coordinates"]
        c=rocca[0]["namedExternalCandidates"]
        rocca[0]["roccaPendiceNameAppearsAmongNearbyExternal"] = any(
            "rocca pendice" in norm(e["externalName"]) for e in c)
    summary={
        "externalCrags":len(ext),
        "externalWithCoordinates":sum(e.get("point") is not None for e in ext),
        "externalWithNames":sum(bool(e.get("name")) for e in ext),
        "internalSourceCrags":first["summary"]["cragInputsToClustering"],
        "internalCandidateMicrogroups":len(groups),
        "decisions":metrics,
        "namesWithoutExternalCoordinatesMatchedToUniqueOsm":metrics.get(
            "unique_osm_name_without_external_coordinates_review",0),
        "siteMergeProposalsWithExternalNeighbourhood":len(extra),
        "roccaPendiceExternalNameFound":bool(geographic_rocca),
        "roccaPendiceKnownMicrogroupPairFound":bool(rocca),
        "roccaPendiceNearExternalName": (
            rocca[0].get("roccaPendiceNameAppearsAmongNearbyExternal")
            if rocca else None),
    }
    result={
        "schema":SCHEMA,
        "createdAtUtc":datetime.now(timezone.utc).isoformat(),
        "sourceProvider":"crag.guide",
        "externalSourceSha256":hashlib.sha256(json.dumps(
            source["sourceAudit"],sort_keys=True).encode()).hexdigest(),
        "summary":summary,
        "candidateMatches":matched,
        "siteMergeNameCrosswalk":extra,
        "roccaPendiceExternalAnchors":geographic_rocca[:8],
        "quality":{
            "sourceRecordsRetained":first["summary"]["sourceCountByKind"],
            "externalIdentitiesRetained":len(ext),
            "publishedSites":0,"sourceParentsReassigned":0,
            "canonicalSitesCreated":0,"seoIndexable":False,
            "sourceLicenseNotYetVerified":True,
        },
        "warnings":[
            "Exact/fuzzy name and spatial agreement provides a candidate, not canonical same_as",
            "OSM-derived coordinates for name-only external records are proposals, NEVER provider GPS",
            "External provider locations may be approximate or point to a district",
            "No routes, descriptions, topos or images from external provider were copied",
            "External database reuse rights not confirmed; no public publication",
        ],
    }
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--external",required=True,type=Path)
    p.add_argument("--microgroups",required=True,type=Path)
    p.add_argument("--refinement",required=True,type=Path)
    p.add_argument("--osm-inventory",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path)
    a=p.parse_args()
    if a.output.exists():
        raise FileExistsError("Output already exists")
    source=jsonfile(a.external,SOURCE_SCHEMA)
    first=jsonfile(a.microgroups,SITES_SCHEMA)
    second=jsonfile(a.refinement,SECOND_SCHEMA)
    original=json.loads(a.osm_inventory.read_text(encoding="utf8"))
    if (original.get("releaseChannel") !=
        "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1" or
        original.get("recordCount") != len(original.get("records",[]))):
        raise ValueError("Invalid OSM source inventory")
    report=crosswalk(source,first,second,osm_crags=original["records"])
    a.output.parent.mkdir(parents=True,exist_ok=True)
    a.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",
                        encoding="utf8")
    print(json.dumps({"summary":report["summary"],"quality":report["quality"],
                      "roccaPendice":report["roccaPendiceExternalAnchors"][:3]},
                     ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
