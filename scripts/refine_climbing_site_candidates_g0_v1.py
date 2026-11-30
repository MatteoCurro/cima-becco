#!/usr/bin/env python3
"""Read-only second-tier site proposals from HDBSCAN crag microgroups.

Group of geographic sectors != a verified named climbing site. A distinctive
natural separation can justify a *review proposal*, never a canonical merge.
This consumes the first G0 report, with no PBF download or source mutations.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re

EARTH_M = 6371008.8
SCHEMA = "cimabecco.climbing-adaptive-site-refinement.g0.v1"
SECTOR = re.compile(r"^\s*(?:settore|sector)\b", re.IGNORECASE)
FALESIA = re.compile(r"^\s*(?:falesia|falesie)\b", re.IGNORECASE)


def sector_only(c):
    names = c.get("sourceCragNames") or []
    return len(names) >= 2 and all(
        isinstance(x, str) and SECTOR.search(x) for x in names)


def named_mother_seed(c):
    names = c.get("sourceCragNames") or []
    named = [n for n in names if isinstance(n,str) and FALESIA.search(n)]
    sectors = [n for n in names if n not in named]
    if len(named) == 1 and sectors and all(
            isinstance(s,str) and SECTOR.search(s) for s in sectors):
        return named[0]
    return None


def inspect(report):
    if (report.get("schema") != "cimabecco.climbing-site-adaptive-candidates.g0.v1"
            or report.get("quality", {}).get("sourceOnly") is not True
            or report.get("quality", {}).get("seoIndexable") is not False
            or report.get("quality", {}).get("canonicalSitesCreated") != 0):
        raise ValueError("Unexpected or publishable input report")
    groups = report.get("siteCandidates")
    if not isinstance(groups,list) or not groups:
        raise ValueError("Missing G0 microgroups")
    seen = set()
    for c in groups:
        if (not isinstance(c,dict) or not isinstance(c.get("id"),str)
                or c["id"] in seen or c.get("qualityGate") != "G0"
                or c.get("canonicalId") is not None):
            raise ValueError("Invalid/duplicate microgroup source identity")
        seen.add(c["id"])
    return groups


def refine(first):
    """Nearest neighbor and local gap ratios; no fixed radius in meters."""
    groups = inspect(first)
    from sklearn.neighbors import BallTree
    import numpy as np
    coords = np.radians([
        [c["coordinates"]["lat"], c["coordinates"]["lng"]] for c in groups])
    tree = BallTree(coords, metric="haversine")
    n = len(groups)
    if n >= 3:
        dists, near = tree.query(coords, k=3)
    else:
        dists, near = tree.query(coords, k=n)
    pairs = []
    used = set()
    for i, c in enumerate(groups):
        if not sector_only(c) or n < 3:
            continue
        j = int(near[i][1])
        if (i >= j or j in used or i in used or not sector_only(groups[j])
                or int(near[j][1]) != i):
            continue
        other = groups[j]
        gap_m = float(dists[i][1])*EARTH_M
        if gap_m <= 0:
            continue
        # Distances normalized by original cluster extent, NOT meters.
        scale = max(1.0, float(c["maxSpanM"]),float(other["maxSpanM"]))
        normalized = gap_m / scale
        competitor_ratio = min(
            (float(dists[i][2])*EARTH_M)/gap_m,
            (float(dists[j][2])*EARTH_M)/gap_m,
        )
        # Conservative proposal threshold: more natural continuity inside
        # the two microgroups than to any competing, named nearby group.
        if normalized > 2.5 or competitor_ratio < 1.8:
            continue
        group_ids = sorted([c["id"],other["id"]])
        pairs.append({
            "id":"review-pair:"+"+".join(group_ids),
            "microclusterIds":group_ids,
            "sourceCragIds":sorted(set(c["sourceCragIds"]+other["sourceCragIds"])),
            "sourceCragNames":sorted(set(
                c["sourceCragNames"]+other["sourceCragNames"])),
            "cragCount":c["cragCount"]+other["cragCount"],
            "routeCountAlreadyLinkedBySourceCrag":(
                c["routeCountByExplicitCrag"]+
                other["routeCountByExplicitCrag"]),
            "siteNameCandidate":None,
            "siteNameNotAutomaticallyInferred":True,
            "centerToCenterGapM":round(gap_m,1),
            "normalizedGapToWithinGroupSpan":round(normalized,3),
            "nearestCompetingGroupGapRatio":round(competitor_ratio,2),
            "sourceMicrogroupCoordinates":[
                c["coordinates"],other["coordinates"]],
            "evidenceMethod":"mutual_nearest_sectors_local_gap_review",
            "qualityGate":"G0",
            "reviewRequired":True,
            "canonicalEntityCreated":False,
            "seoIndexable":False,
        })
        used.update([i,j])
    proposals = []
    for c in groups:
        name = named_mother_seed(c)
        if not name:
            continue
        proposals.append({
            "microclusterId":c["id"],
            "nameFromOriginalCrag":name,
            "sourceCragIds":c["sourceCragIds"],
            "cragCount":c["cragCount"],
            "evidenceMethod":"named_falesia_source_and_sector_siblings",
            "qualityGate":"G0",
            "reviewRequired":True,
            "canonicalEntityCreated":False,
        })
    pairs.sort(key=lambda x:x["id"])
    proposals.sort(key=lambda x:x["microclusterId"])
    qa = first.get("summary",{}).get("caseStudies",{}).get(
        "rocca_pendice_geographical_qa",{})
    rocca = set(qa.get("candidateIds",[]))
    rocca_pairs = [p["id"] for p in pairs if len(
        rocca.intersection(p["microclusterIds"])) == 2]
    result = {
        "schema":SCHEMA,
        "generatedAtUtc":datetime.now(timezone.utc).isoformat(),
        "sourceFirstPassSha256":hashlib.sha256(
            json.dumps(first,sort_keys=True,ensure_ascii=False).encode()).hexdigest(),
        "sourceFirstPassMicrogroups":len(groups),
        "quality":{"G0":True,"seoIndexable":False,
                   "canonicalSitesCreated":0,"sourceRecordsDeleted":0,
                   "sourceRouteParentsChanged":0},
        "algorithm":{
            "distance":"haversine",
            "fixedDistanceCutoffMeters":None,
            "sectorOnlyPairsMustBeMutualNearest":True,
            "maxNormalizedGapToInternalSpan":2.5,
            "minProminenceAgainstNextNearestGroup":1.8,
            "candidateSiteIdentityVerified":False,
        },
        "summary":{
            "microclustersUnchanged":len(groups),
            "mutualNearestSectorSiteMergeProposals":len(pairs),
            "sourceCragsInSiteMergeProposals":sum(x["cragCount"] for x in pairs),
            "candidateNamesFromSourceFalesiaAndSectors":len(proposals),
            "roccaPendiceQaSiteMergeProposals":len(rocca_pairs),
            "roccaPendiceQaMatchingIds":rocca_pairs,
        },
        "siteMergeReviewProposals":pairs,
        "namedFalesiaWithSectorReviewProposals":proposals,
        "warnings":[
            "These are G0 review proposals only; a mutual nearest pair is not proof of one site",
            "Rocca Pendice is an external name, not present in source sector names",
            "The peak geolocation in first pass is only a QA reference, not climbing access",
            "No canonical site IDs, live files or route assignments have been changed",
        ],
    }
    return result


def write(first_path,out_path):
    if out_path.exists():
        raise FileExistsError("Refusing to overwrite an existing G0 report")
    original=json.loads(first_path.read_text(encoding="utf8"))
    result=refine(original)
    out_path.parent.mkdir(parents=True,exist_ok=True)
    out_path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",
                        encoding="utf8")
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--first-pass",required=True,type=Path)
    p.add_argument("--out",required=True,type=Path)
    a=p.parse_args()
    result=write(a.first_pass,a.out)
    print(json.dumps({
        "summary":result["summary"],
        "proposedRoccaPendicePair":next(
            (p for p in result["siteMergeReviewProposals"]
             if p["id"] in result["summary"]["roccaPendiceQaMatchingIds"]),
            None),
        "quality":result["quality"],
    },ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
