#!/usr/bin/env python3
"""Stage OSM photo-topo images by exact upstream parent relation for moderation.

All 95+ candidate photos remain G0; a parent relation is a source grouping,
NOT proof of an independently matched curated sector. Public G1 matching may
only reuse the explicitly approved (OSM route ID, curated route ID) crosswalk.
No name, grade, proximity, media licence, or automatic publishing inference.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path

SOURCE_SCHEMA = "cimabecco.climbing-photo-topos-source.v1"
APPROVED_SCHEMA = "cimabecco.climbing-photo-topos-approved.v1"
OUTPUT_SCHEMA = "cimabecco.climbing-sector-photo-review-g0.v1"


def stage(source: dict, approved: dict, curated: dict, *, generated_at: str | None = None):
    if (source.get("schema") != SOURCE_SCHEMA or source.get("qualityGate") != "G0"
            or source.get("approvedForPublic") is not False
            or source.get("sourceOnly") is not True
            or not isinstance(source.get("photos"), list)):
        raise ValueError("Source must be non-public OSM/Commons candidate index")
    if (approved.get("schema") != APPROVED_SCHEMA or approved.get("qualityGate") != "G1"
            or not isinstance(approved.get("photos"), list)):
        raise ValueError("Expected reviewed public photo topo manifest")
    if (curated.get("schema") != "cimabecco.climbing-curated-public.v1"
            or curated.get("qualityGate") != "G1"
            or not isinstance(curated.get("records"), list)):
        raise ValueError("Expected canonical G1 climbing catalog")

    curated_routes = {r["id"] for r in curated["records"] if r.get("kind") == "route"}
    identity_map = {}
    public_pairs = set()
    for photo in approved["photos"]:
        name = photo["commonsFile"]
        for route in photo["routes"]:
            osm_id, curated_id = route["osmRouteId"], route["curatedRouteId"]
            if curated_id not in curated_routes:
                raise ValueError("Approved photo contains orphan curated route")
            old = identity_map.setdefault(osm_id, curated_id)
            if old != curated_id:
                raise ValueError("Conflicting approved OSM-to-curated route crosswalk")
            public_pairs.add((name.casefold(), osm_id))

    grouped = defaultdict(dict)
    seen_pairs = set()
    totals = Counter()
    unique_photos = set()
    candidate_routes = set()
    for photo in source["photos"]:
        name = photo["commonsFile"]
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Invalid source Commons filename")
        unique_photos.add(name.casefold())
        for r in photo["routes"]:
            osm_id = r["sourceRouteId"]
            pair = (name.casefold(), osm_id)
            if pair in seen_pairs:
                raise ValueError("Duplicate original image/OSM route")
            seen_pairs.add(pair)
            candidate_routes.add(osm_id)
            relation = r.get("sourceParentRelationOsmId")
            # A null relation stays in ungrouped G0, not a fictional sector.
            group_key = str(relation) if type(relation) is int and relation > 0 else "unresolved"
            photos = grouped[group_key]
            if name not in photos:
                photos[name] = {"commonsFile": name, "mediaStatus": "licence_and_subject_review_required",
                                "routes": []}
            route_id = identity_map.get(osm_id)
            status = ("already_approved_photo_route" if pair in public_pairs
                      else "known_osm_route_unreviewed_photo" if route_id
                      else "source_only_unmatched_route")
            photos[name]["routes"].append({
                "osmRouteId": osm_id, "sourceParentRelationOsmId": relation,
                "curatedRouteId": route_id, "status": status,
                "name": r.get("name"), "gradeReported": r.get("gradeReported"),
                "sourcePathTag": r.get("sourcePathTag"), "points": r["points"],
            })
            totals[status] += 1
    # Ensure no previously published photo silently disappears from the input.
    if not public_pairs.issubset(seen_pairs):
        raise ValueError("Source snapshot lost already approved photo lines")
    groups = []
    for group_key,photos in sorted(grouped.items(),key=lambda x:(x[0]=="unresolved",x[0])):
        ordered = sorted(photos.values(),key=lambda p:p["commonsFile"].casefold())
        for photo in ordered:
            photo["routes"].sort(key=lambda r:r["osmRouteId"])
        groups.append({
            "sourceParentRelationOsmId":int(group_key) if group_key!="unresolved" else None,
            "isCuratedSectorLinkVerified":False, "photos":ordered,
            "photoCount":len(ordered),
            "candidateRouteCount":sum(len(p["routes"]) for p in ordered),
        })
    audit = {
        "sourcePhotos":len(unique_photos),
        "sourceRouteIds":len(candidate_routes),
        "sourceImageRoutePairs":len(seen_pairs),
        "upstreamParentGroups":sum(g["sourceParentRelationOsmId"] is not None for g in groups),
        "ungroupedCandidatePhotos":next((g["photoCount"] for g in groups if g["sourceParentRelationOsmId"] is None),0),
        "existingApprovedPhotoRoutePairs":totals["already_approved_photo_route"],
        "sameVerifiedOsmRouteNewPhotoPairs":totals["known_osm_route_unreviewed_photo"],
        "unmatchedPhotoRoutePairs":totals["source_only_unmatched_route"],
        "reviewedG1Photos":len(approved["photos"]),
        "publicPublicationPerformed":False,
    }
    result = {
        "schema":OUTPUT_SCHEMA,
        "generatedAt":generated_at or datetime.now(timezone.utc).isoformat(),
        "qualityGate":"G0", "sourceOnly":True,"approvedForPublic":False,
        "seoIndexable":False,"dataLicense":"ODbL-1.0",
        "warning":"Parent relation IDs are source groups only. No curated sector or media licence has been approved.",
        "groups":groups,"audit":audit,
    }
    return result,audit


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,required=True)
    parser.add_argument("--approved",type=Path,required=True)
    parser.add_argument("--curated",type=Path,required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--audit-output",type=Path,required=True)
    args=parser.parse_args()
    source=json.loads(args.source.read_text())
    approved=json.loads(args.approved.read_text())
    curated=json.loads(args.curated.read_text())
    review,audit=stage(source,approved,curated)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(review,ensure_ascii=False,indent=2))
    args.audit_output.write_text(json.dumps(audit,ensure_ascii=False,indent=2))
    print("SOURCE_PHOTO_SECTOR_REVIEW",json.dumps(audit,sort_keys=True))


if __name__=="__main__":
    main()
