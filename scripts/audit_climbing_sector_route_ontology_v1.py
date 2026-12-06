#!/usr/bin/env python3
"""Audit the published site > sector > route ontology using ORIGINAL snapshots.

The snapshot must never be treated as proof of a canonical entity kind:
the legacy parser inferred sector/subsector from URL depth alone.
This tool does not mutate manifests, fabricate a route UUID, or export
private provisional-route names. Output is aggregated, public-record IDs only.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path

MANIFEST_SCHEMA="cimabecco.climbing-curated-public.v1"
SOURCE_SCHEMA="cimabecco.cragguide-recursive-source-snapshot.g0.v1"
ROUTE_ONLY=("lengthReportedM","boltsCountReported","pitchesReported",
            "sourceRouteUuid","gradeReported")
ANCESTOR={"site":None,"sector":"site","subsector":("sector","subsector"),
          "route":("site","sector","subsector")}


def load_snapshots(paths: list[Path]) -> dict:
    if not paths:
        raise ValueError("No original source checkpoints")
    records={}
    for file in paths:
        snapshot=json.loads(file.read_text(encoding="utf-8"))
        if snapshot.get("schema") != SOURCE_SCHEMA or not isinstance(snapshot.get("records"),dict):
            raise ValueError("Bad source checkpoint: "+str(file))
        if snapshot.get("status") != "source_only_snapshot_complete":
            raise ValueError("Partial snapshot cannot certify a full audit")
        for source_id,raw in snapshot["records"].items():
            if source_id in records:
                # The same original entity may occur in the pilot and one
                # national shard. Keep the valid national record if identical
                # in identity+kind+parent; never silently fuse contradictions.
                previous=records[source_id]
                compare=("kind","name","parentSourceKey","sourceUrl")
                if any(previous.get(k)!=raw.get(k) for k in compare):
                    raise ValueError("Conflicting source identity: "+source_id)
                continue
            records[source_id]=raw
    return records


def audit(manifest: dict, source: dict) -> dict:
    if (manifest.get("schema") != MANIFEST_SCHEMA or
        manifest.get("qualityGate") != "G1" or
        manifest.get("publicationEnabled") is not True or
        manifest.get("seoIndexable") is not False):
        raise ValueError("Expected approved-only national G1 manifest")
    rows=manifest.get("records")
    if not isinstance(rows,list) or not rows:
        raise ValueError("Missing G1 records")
    indexed={}
    for row in rows:
        if row.get("id") in indexed:
            raise ValueError("Duplicate canonical key")
        indexed[row["id"]]=row

    children=defaultdict(list)
    for row in rows:
        parent_id=row.get("parentId")
        kind=row.get("kind")
        if kind not in ANCESTOR:
            raise ValueError("Unknown entity kind")
        if kind == "site" and parent_id is not None:
            raise ValueError("Unexpected site parent")
        if kind != "site":
            parent=indexed.get(parent_id)
            allowed=ANCESTOR[kind]
            valid_kinds={allowed} if isinstance(allowed,str) else set(allowed)
            if not parent or parent.get("kind") not in valid_kinds:
                raise ValueError("Canonical parent mismatch for "+row["id"])
            children[parent_id].append(row)

    counts=Counter(row["kind"] for row in rows)
    sector_counts=Counter()
    source_missing=[]
    critical=[]
    empty_ids=[]
    duplicate_names=[]
    identical_name_children=[]
    identical_name_only_child=[]
    for row in rows:
        if row["kind"] not in ("sector","subsector"):
            continue
        key=row["id"]
        raw=source.get(key)
        if not raw:
            source_missing.append(key)
            continue
        if raw.get("kind") not in ("sector","subsector") or (
            raw.get("parentSourceKey") != row.get("parentId")):
            critical.append(key)
            sector_counts["source_kind_or_parent_conflict"]+=1
            continue

        # A sector cannot be confidently typed as a route just because it
        # has one/no descendants. Demand *its own* route-specific evidence.
        if any(raw.get(k) is not None and raw.get(k) is not False
               for k in ROUTE_ONLY):
            critical.append(key)
            sector_counts["self_route_technical_evidence"]+=1
        if any(row.get(k) is not None for k in ROUTE_ONLY):
            critical.append(key)
            sector_counts["published_sector_has_route_facts"]+=1

        direct_children=children.get(key,[])
        if not direct_children:
            empty_ids.append(key)
            sector_counts["no_approved_children"]+=1
            declared=raw.get("sourceReportedRoutes")
            parsed=raw.get("sourceRouteRowsExtracted",0)
            if isinstance(parsed,int) and parsed>0:
                sector_counts["rows_acquired_but_no_approved_route"]+=1
            elif isinstance(declared,int) and declared>0:
                sector_counts["declared_routes_without_parsed_rows"]+=1
            else:
                sector_counts["no_route_evidence_or_not_reported"]+=1
        else:
            sector_counts["with_approved_children"]+=1
            for child in direct_children:
                if child.get("kind")=="route" and (
                    child.get("name","").casefold().strip()==row.get("name","").casefold().strip()):
                    identical_name_children.append({"sectorId":key,"routeId":child["id"]})
                    if len(direct_children)==1:
                        identical_name_only_child.append({"sectorId":key,"routeId":child["id"]})

    # Duplicate names with DIFFERENT stable UUIDs are review candidates,
    # never de-duplicated by name.
    names=defaultdict(list)
    for row in rows:
        if row["kind"]=="route":
            names[(row["parentId"],row["name"].casefold().strip())].append(row["id"])
    for (parent,name),ids in sorted(names.items()):
        if len(ids)>1:
            duplicate_names.append({"parentId":parent,"routeIds":sorted(ids)})

    audit={
        "schema":"cimabecco.climbing-sector-route-ontology-audit.v1",
        "inputRecords":len(rows),
        "approvedCounts":dict(sorted(counts.items())),
        "sourceRows":len(source),
        "sectorCounts":dict(sorted(sector_counts.items())),
        "sectorSourceMissingCount":len(source_missing),
        "sectorSourceMissingIds":sorted(source_missing),
        "criticalMisclassificationEvidenceCount":len(set(critical)),
        "criticalPublishedIds":sorted(set(critical)),
        "childlessSectorIds":sorted(empty_ids),
        "sameNameSectorRouteCount":len(identical_name_children),
        "sameNameSectorRouteSingleChildCount":len(identical_name_only_child),
        "sameNameSectorRoutePairs":identical_name_children,
        "sameNameSectorRouteSingleChildPairs":identical_name_only_child,
        "duplicateNamesWithinSameParent":len(duplicate_names),
        "duplicateRouteNamePairs":duplicate_names,
        "autoReclassified":0,
        "publicRecordMutations":0,
        "draftRowsExported":0,
        "interpretation":{
            "noChildren":"Does NOT prove a route; may reflect missing verified UUIDs",
            "selfRouteFacts":"Review source entity and stable UUID before changing kind",
            "duplicateNames":"Distinct UUIDs are NOT deduplicated by name alone",
            "sourceKind":"Original sector typing inferred from URL depth, not independent evidence",
        },
    }
    return audit


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest",type=Path,required=True)
    ap.add_argument("--sources",type=Path,required=True)
    ap.add_argument("--output",type=Path,required=True)
    args=ap.parse_args()
    if "public" in args.output.parts or "dist" in args.output.parts:
        ap.error("Ontology review audit must not enter public/dist")
    snapshots=sorted(args.sources.rglob("source-checkpoint.json"))
    sources=load_snapshots(snapshots)
    report=audit(json.loads(args.manifest.read_text(encoding="utf-8")),sources)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    temp=args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(report,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    temp.replace(args.output)
    summary={k:v for k,v in report.items() if k not in {
        "sectorSourceMissingIds","criticalPublishedIds","childlessSectorIds",
        "sameNameSectorRoutePairs","sameNameSectorRouteSingleChildPairs","duplicateRouteNamePairs"}}
    print("CLIMBING_ONTOLOGY_G1_AUDIT",json.dumps(summary,ensure_ascii=False,sort_keys=True))


if __name__=="__main__":
    main()
