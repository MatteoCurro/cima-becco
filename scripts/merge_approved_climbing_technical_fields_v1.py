#!/usr/bin/env python3
"""Apply ONLY already quality-gated technical fields to existing public G1 rows.

A candidate stage is not a licence to publish new routes. The canonical route
must already be approved and must match ID+parent+sourceURL+name exactly.
"""
from __future__ import annotations
import argparse
from copy import deepcopy
import json
from pathlib import Path
from scripts.enrich_climbing_facts_g1_v1 import safe_url, numeric, FIELDS, G1

STAGE_SCHEMA="cimabecco.climbing-curated-source-reconciliation.staging.v1"
ALLOWED_ROW = {"id", "kind", "name", "parentId", "point", "sourceProvider",
               "sourceUrl", "sourceOnly", "gradeReported", "gradeSystemReported",
               "lengthReportedM", "boltsCountReported", "pitchesReported",
               "rockTypeReported", "boltingTypeReported", "factProvenance"}
PROVENANCE_KEYS={"sourceProvider","sourceUrl","sourceEntityId","method"}
RANGE={"lengthReportedM":(2,2000),"boltsCountReported":(0,200),"pitchesReported":(1,80)}

def merge_approved(current:dict,stage:dict)->tuple[dict,dict]:
    if (current.get("schema")!=G1 or current.get("qualityGate")!="G1" or
        current.get("publicationEnabled") is not True or current.get("seoIndexable") is not False or
        not isinstance(current.get("records"),list)):
        raise ValueError("Expected existing approved-only G1 manifest")
    if (stage.get("schema")!=STAGE_SCHEMA or
        stage.get("approvalScope")!="CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E" or
        stage.get("publicationEnabled") is not False or
        stage.get("seoIndexable") is not False):
        raise ValueError("Untrusted stage")
    staged=stage.get("approvedCandidates")
    audit=stage.get("audit",{})
    if (not isinstance(staged,list) or
        audit.get("approvedCandidateCount") != len(staged) or
        audit.get("sourceRowsDestroyed")!=0 or
        audit.get("sameAsOsmAutomaticallyPromoted")!=0):
        raise ValueError("Incomplete quality gate")
    out=deepcopy(current)
    published={row["id"]:row for row in out["records"]}
    if len(published)!=len(out["records"]):
        raise ValueError("Duplicate existing canonical id")
    checked=set()
    counts={"approvedCandidatesChecked":0,"added:lengthReportedM":0,
            "added:boltsCountReported":0,"added:pitchesReported":0,
            "added:rockTypeReported":0,"added:boltingTypeReported":0,
            "unmatchedExistingIdentity":0,"conflicts":0,
            "newCanonicalRecords":0,"reviewRecordsPublished":0}
    for candidate in staged:
        if not isinstance(candidate,dict) or set(candidate)-ALLOWED_ROW:
            raise ValueError("Stage tried to carry private or unsupported fields")
        key=candidate.get("id")
        if not isinstance(key,str) or key in checked:
            raise ValueError("Duplicated candidate id")
        checked.add(key)
        if candidate.get("sourceOnly") is not False or candidate.get("sourceProvider")!="cragguide":
            raise ValueError("Unsupported staged provider")
        row=published.get(key)
        if row is None:
            counts["unmatchedExistingIdentity"]+=1
            continue
        if any(row.get(field)!=candidate.get(field) for field in
               ("id","parentId","name","sourceUrl","kind","sourceProvider")):
            counts["conflicts"]+=1
            continue
        counts["approvedCandidatesChecked"]+=1
        accepted=("lengthReportedM","boltsCountReported","pitchesReported") if row["kind"]=="route" else (
                 "rockTypeReported","boltingTypeReported")
        refs=candidate.get("factProvenance") or {}
        if not isinstance(refs,dict) or set(refs)-set(accepted):
            raise ValueError("Field provenance contains unsupported attributes")
        for field in accepted:
            value=candidate.get(field)
            if value is None:
                continue
            if field in RANGE:
                low,high=RANGE[field]
                if type(value) is not int or numeric(value,low,high)!=value:
                    raise ValueError("Invalid technical numeric value")
            elif not isinstance(value,str) or not 2<=len(value)<=80:
                raise ValueError("Invalid technical label")
            ref=refs.get(field)
            if (not isinstance(ref,dict) or set(ref)-PROVENANCE_KEYS or
                ref.get("sourceProvider")!="cragguide" or
                ref.get("sourceUrl")!=candidate["sourceUrl"] or
                ref.get("sourceEntityId")!=key or
                not isinstance(ref.get("method"),str) or not ref["method"] or
                not safe_url(ref.get("sourceUrl"))):
                raise ValueError("Missing exact fact provenance")
            if row.get(field) is not None:
                if row[field]!=value:
                    counts["conflicts"]+=1
                continue
            row[field]=value
            row.setdefault("factProvenance",{})[field]=deepcopy(ref)
            counts["added:"+field]+=1
    if len(out["records"])!=len(current["records"]):
        raise ValueError("Unexpected catalogue mutation")
    return out,counts

def main()->None:
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--current",type=Path,required=True)
    ap.add_argument("--approved-stage",type=Path,required=True)
    ap.add_argument("--output",type=Path,required=True)
    ap.add_argument("--audit",type=Path,required=True)
    args=ap.parse_args()
    if "public" in args.audit.parts or "dist" in args.audit.parts:
        ap.error("Audit cannot become a public file")
    existing=json.loads(args.current.read_text(encoding="utf-8"))
    stage=json.loads(args.approved_stage.read_text(encoding="utf-8"))
    result,audit=merge_approved(existing,stage)
    for path,data in ((args.output,result),(args.audit,audit)):
        path.parent.mkdir(parents=True,exist_ok=True)
        tmp=path.with_suffix(path.suffix+".tmp")
        tmp.write_text(json.dumps(data,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
        tmp.replace(path)
    print("APPROVED_TECHNICAL_BACKFILL",audit)

if __name__=="__main__":
    main()
