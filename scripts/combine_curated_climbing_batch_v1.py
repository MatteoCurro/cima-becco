#!/usr/bin/env python3
"""Consolidate independently gated national shards into ONE G1 release proposal.

No scraping, database mutation, draft serialization or direct publication.
Only source-approved allowlisted fields are retained. Collisions are
quarantined (not merged), with parent dependencies checked globally.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse

STAGE_SCHEMA = "cimabecco.climbing-curated-source-reconciliation.staging.v1"
PUBLIC_SCHEMA = "cimabecco.climbing-curated-public.v1"
ALLOWED = {"id", "kind", "name", "parentId", "sourceProvider", "sourceUrl",
           "sourceOnly", "point", "gradeReported", "gradeSystemReported",
           "lengthReportedM", "boltsCountReported", "pitchesReported",
           "rockTypeReported", "boltingTypeReported", "factProvenance"}
POINT_ALLOWED = {"lat", "lon", "method", "role", "coordinateSourceKey"}
PARENT = {"site": {None}, "sector": {"site"}, "subsector": {"sector", "subsector"},
          "route": {"site", "sector", "subsector"}}
SOURCE_PREFIX = "https://crag.guide/crags/"
LOCATION_METHODS = {"source_site_coordinates", "source_sector_coordinates",
                    "source_subsector_coordinates", "source_parent_site_reference"}
ROUTE_ID = re.compile(r"^cragguide:route:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$")
ENTITY_ID = re.compile(r"^cragguide:/crags/[a-zA-Z0-9/_-]+$")



TECHNICAL_ROUTE = {"lengthReportedM":(2, 2000),
                   "boltsCountReported":(0, 200),
                   "pitchesReported":(1, 80)}
TECHNICAL_SITE = {"rockTypeReported", "boltingTypeReported"}
PROVENANCE_FIELDS = {"sourceProvider", "sourceUrl", "sourceEntityId",
                     "method", "corroboratingUrls"}


def valid_facts(row: dict) -> bool:
    kind = row.get("kind")
    allowed = set(TECHNICAL_ROUTE) if kind == "route" else TECHNICAL_SITE
    forbidden = TECHNICAL_SITE if kind == "route" else set(TECHNICAL_ROUTE)
    if any(row.get(field) is not None for field in forbidden):
        return False
    current = {field for field in allowed if row.get(field) is not None}
    refs = row.get("factProvenance") or {}
    if not isinstance(refs, dict) or set(refs) != current:
        return False
    for field in current:
        value = row[field]
        if field in TECHNICAL_ROUTE:
            low, high = TECHNICAL_ROUTE[field]
            if type(value) is not int or not low <= value <= high:
                return False
        elif not isinstance(value, str) or not 2 <= len(value) <= 80:
            return False
        ref = refs[field]
        if not isinstance(ref, dict) or set(ref) - PROVENANCE_FIELDS:
            return False
        if (ref.get("sourceProvider") not in {
                "cragguide", "osm", "openbeta", "local_guide", "falesia_it"} or
            not isinstance(ref.get("sourceEntityId"), str) or
            not isinstance(ref.get("method"), str) or
            not isinstance(ref.get("sourceUrl"), str) or
            not ref["sourceUrl"].startswith("https://")):
            return False
        links = ref.get("corroboratingUrls", [])
        if not isinstance(links, list) or not all(
                isinstance(u, str) and u.startswith("https://") for u in links):
            return False
    return True

def approved_shape(row: dict) -> bool:
    if not isinstance(row, dict) or set(row) - ALLOWED:
        return False
    kind, key = row.get("kind"), row.get("id")
    if kind not in PARENT or not isinstance(key, str):
        return False
    if not (ROUTE_ID.fullmatch(key) if kind == "route" else ENTITY_ID.fullmatch(key)):
        return False
    if not (isinstance(row.get("name"), str) and 2 <= len(row["name"].strip()) <= 180):
        return False
    if row.get("sourceProvider") != "cragguide" or row.get("sourceOnly") is not False:
        return False
    if not valid_facts(row):
        return False
    url = row.get("sourceUrl")
    if not isinstance(url, str) or not url.startswith(SOURCE_PREFIX):
        return False
    parsed = urlparse(url)
    if parsed.hostname != "crag.guide" or parsed.username or parsed.fragment:
        return False
    if kind == "route":
        if row.get("point") is not None:
            return False
        grade = row.get("gradeReported")
        return grade is None or isinstance(grade, str) and len(grade) <= 50
    p = row.get("point")
    if not isinstance(p, dict) or set(p) - POINT_ALLOWED:
        return False
    lat, lon = p.get("lat"), p.get("lon")
    if type(lat) not in (int, float) or type(lon) not in (int, float) or not (35 <= lat <= 48 and 6 <= lon <= 20):
        return False
    if p.get("method") not in LOCATION_METHODS:
        return False
    if p.get("method") == "source_parent_site_reference":
        return (kind in {"sector", "subsector"}
                and p.get("role") == "site_reference_not_sector"
                and isinstance(p.get("coordinateSourceKey"), str))
    return p.get("role") == "source_reported_position"


def valid_parent(row: dict, by_id: dict[str, dict]) -> bool:
    pk = row.get("parentId")
    if row["kind"] == "site":
        return pk is None
    parent = by_id.get(pk)
    return bool(parent and parent["kind"] in PARENT[row["kind"]])


def valid_reference(row: dict, by_id: dict[str, dict]) -> bool:
    point = row.get("point")
    if not point or point.get("method") != "source_parent_site_reference":
        return True
    site_key = point["coordinateSourceKey"]
    site = by_id.get(site_key)
    if not site or site["kind"] != "site" or not site.get("point"):
        return False
    if site["point"].get("method") != "source_site_coordinates":
        return False
    if site["point"]["lat"] != point["lat"] or site["point"]["lon"] != point["lon"]:
        return False
    key = row.get("parentId")
    visited = set()
    while key and key not in visited:
        if key == site_key:
            return True
        visited.add(key)
        key = by_id.get(key, {}).get("parentId")
    return False


def load_stages(paths: list[Path], sha: str, start: int, end: int) -> tuple[list[dict], dict]:
    if not paths:
        raise ValueError("No quality-gated completed shards")
    rows = []
    observed = set()
    counts = Counter()
    for path in paths:
        d = json.loads(path.read_text(encoding="utf-8"))
        shard = d.get("sourceShard")
        if (d.get("schema") != STAGE_SCHEMA or
            d.get("approvalScope") != "CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E" or
            d.get("publicationEnabled") is not False or d.get("seoIndexable") is not False or
            d.get("sourceIndexSha256") != sha or d.get("sourceShards") != 96 or
            type(shard) is not int or not (start <= shard <= end) or shard in observed):
            raise ValueError("Unexpected source/gate/shard: " + path.name)
        audit = d.get("audit", {})
        approved = d.get("approvedCandidates")
        if (not isinstance(approved, list) or
            audit.get("approvedCandidateCount") != len(approved) or
            audit.get("sameAsOsmAutomaticallyPromoted") != 0 or
            audit.get("sourceRowsDestroyed") != 0 or
            audit.get("adminReviewRowsPersisted") != 0 or
            audit.get("publicPagesDeployed") != 0):
            raise ValueError("Incomplete/unsafe gate: " + path.name)
        if any(not approved_shape(row) for row in approved):
            raise ValueError("Unexpected private fields or invalid G1 row: " + path.name)
        observed.add(shard)
        counts["review"] += audit.get("requiresPrivateReviewCount", 0)
        counts["sourceObservations"] += audit.get("inputRecords", 0)
        counts["approvedBeforeGlobalDedup"] += len(approved)
        counts["sourcePages"] += d.get("sourcePages", 0)
        rows += approved
    return rows, {"shardsCompleted": sorted(observed), **dict(counts)}


def combine(current: dict, stages: list[dict], audit: dict, sha: str) -> tuple[dict, dict]:
    if (current.get("schema") != PUBLIC_SCHEMA or
        current.get("publicationEnabled") is not True or
        current.get("qualityGate") != "G1" or
        current.get("seoIndexable") is not False or
        not isinstance(current.get("records"), list)):
        raise ValueError("Current approved-only G1 manifest missing/invalid")
    baseline = {}
    for row in current["records"]:
        if not approved_shape(row) or row["id"] in baseline:
            raise ValueError("Current published manifest invalid")
        baseline[row["id"]] = row

    incoming = defaultdict(list)
    for row in stages:
        incoming[row["id"]].append(row)
    additions = {}
    collision_count = 0
    for key, group in incoming.items():
        if len(group) != 1:
            # Even if two shards describe identical UUID, their parent
            # provenance needs cross-shard human review; never auto-fuse.
            collision_count += len(group)
            continue
        if key in baseline:
            if baseline[key] != group[0]:
                collision_count += 1
            continue
        additions[key] = group[0]

    merged = {**baseline, **additions}
    removed = set()
    while True:
        newly = {key for key, row in additions.items()
                 if key not in removed and (
                     not valid_parent(row, {k:v for k,v in merged.items() if k not in removed}) or
                     not valid_reference(row, {k:v for k,v in merged.items() if k not in removed}))}
        if not newly:
            break
        removed |= newly
    for key in removed:
        merged.pop(key, None)

    # Re-validate entire complete tree, including immutable baseline.
    for row in merged.values():
        if not valid_parent(row, merged) or not valid_reference(row, merged):
            raise ValueError("Global parent/coordinate validation failed")
    ordered = sorted(merged.values(), key=lambda x: (
        {"site":0,"sector":1,"subsector":2,"route":3}[x["kind"]], x["id"]))
    kinds = Counter(x["kind"] for x in ordered)
    output = {
        "schema": PUBLIC_SCHEMA,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceSnapshotSha256": sha,
        "qualityGate": "G1",
        "publicationEnabled": True,
        "seoIndexable": False,
        "individualSeoPagesEnabled": False,
        "sourceAttribution": {"name":"crag.guide","url":"https://crag.guide/"},
        "counts": dict(sorted(kinds.items())),
        "heldForPrivateReviewCount": current.get("heldForPrivateReviewCount", 0) + audit.get("review", 0) + collision_count + len(removed),
        "records": ordered,
    }
    report = {**audit, "baseline":len(baseline), "added":len(merged)-len(baseline),
              "globalCollisionObservations":collision_count,
              "removedForMissingParentOrReference":len(removed),
              "newPublishedCount":len(merged),
              "counts":dict(sorted(kinds.items())),
              "publicationExecuted":False,
              "privateReviewPersisted":False}
    if report["added"] == 0:
        output["generatedAt"] = current.get("generatedAt",output["generatedAt"])
    return output, report


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--current",type=Path,required=True)
    parser.add_argument("--stage-dir",type=Path,required=True)
    parser.add_argument("--index-meta",type=Path,required=True)
    parser.add_argument("--start",type=int,default=2)
    parser.add_argument("--end",type=int,default=13)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--audit",type=Path,required=True)
    args=parser.parse_args()
    if "public" in args.output.parts or "dist" in args.output.parts:
        parser.error("Do not write proposed manifest directly to deployed assets")
    meta=json.loads(args.index_meta.read_text(encoding="utf-8"))
    if meta.get("schema")!="cimabecco.cragguide-national-root-index-archive.v1" or meta.get("roots")!=2460:
        raise ValueError("Index not verifiably archived")
    current=json.loads(args.current.read_text(encoding="utf-8"))
    files=sorted(args.stage_dir.rglob("approved-candidates-not-published.json"))
    rows,audit=load_stages(files,meta["sha256"],args.start,args.end)
    result,report=combine(current,rows,audit,meta["sha256"])
    for path,data in ((args.output,result),(args.audit,report)):
        path.parent.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix(path.suffix+".tmp")
        tmp.write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
        tmp.replace(path)
    print("CURATED_BATCH_READY_NOT_DEPLOYED",json.dumps(report,sort_keys=True))


if __name__ == "__main__":
    main()
