#!/usr/bin/env python3
"""Reconcile only source-published historical CAI codes against live keyed CAI API.

No guesses, code-range scans, name-only merges or publishing. Official API
results must agree exactly on subtype and normalized CAI section name. A
historical source does not on its own prove an active 2026 section.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import time

try:
    from scripts.import_cai_organizations_v1 import (
        fetch, endpoint_url, normalize, key_for, save_json, digest)
except ModuleNotFoundError:
    from import_cai_organizations_v1 import (
        fetch, endpoint_url, normalize, key_for, save_json, digest)

def bounded_candidates(historical, *, code=None, offset=0, limit=10):
    if historical.get("schemaVersion") != "CAI_HISTORICAL_SECTION_CODES_V1" or \
            historical.get("sourceYear") != 2023 or \
            historical.get("quality",{}).get("looksNational") is not True or \
            historical.get("nationalCurrentCoverageVerified") is not False:
        raise ValueError("Historical registry has not passed source QA")
    items=historical.get("candidates")
    if not isinstance(items,list) or not 1<=len(items)<=1000:
        raise ValueError("Invalid candidate registry")
    all_ids=set()
    for item in items:
        key=key_for(item.get("tipo"),item.get("codice"))
        if key in all_ids:raise ValueError("Duplicate historical source key")
        all_ids.add(key)
        if not isinstance(item.get("expectedName"),str) or not item["expectedName"]:
            raise ValueError("Missing historical name")
        if item.get("historicalSource")!="https://www.cai.it/wp-content/uploads/2024/11/Impaginato-Bilancio-WEB-pagine-singole.pdf" or item.get("currentIdentityVerified") is not False:
            raise ValueError("Historical source provenance invalid")
    if code:
        subset=[x for x in items if x["codice"]==code]
        if len(subset)!=1:
            raise ValueError("Unknown or ambiguous code; no inferred keys")
        return subset
    if not 0<=offset<len(items) or not 1<=limit<=25:
        raise ValueError("Invalid bounded window")
    return items[offset:offset+limit]

def compare_live(historical_item, payload, at):
    tipo=historical_item["tipo"]
    code=historical_item["codice"]
    key=key_for(tipo,code)
    url=endpoint_url(tipo,code)
    seed={"sourceKey":key,"tipo":tipo,"codice":code,
          "expectedName":historical_item["expectedName"],
          "evidenceUrl":url}
    organization,_=normalize(seed,payload,at)
    organization["identityEvidence"]={
        "sourceCodeFrom":"historical_CAIsocial_2023",
        "historicalSourceUrl":historical_item["historicalSource"],
        "historicalReferenceYear":2023,
        "verifiedAgainstCurrentKeyedApiAt":at,
        "crosscheck":"same_CAI_code+same_subtype+exact_name"
    }
    return organization

def run(registry, *, code=None, offset=0, limit=10, delay=1):
    entries=bounded_candidates(registry,code=code,offset=offset,limit=limit)
    normalized=[];review=[]
    for item in entries:
        key=key_for(item["tipo"],item["codice"])
        url=endpoint_url(item["tipo"],item["codice"])
        try:
            body,meta=fetch(url,retries=1,timeout=15)
            payload=json.loads(body.decode("utf-8-sig"))
            at=datetime.now(timezone.utc).isoformat(timespec="seconds")
            rec=compare_live(item,payload,at)
            normalized.append(rec)
            review.append({"sourceKey":key,"state":"verified_source_identity",
                           "checkedAt":at})
        except (ValueError,RuntimeError,TypeError,KeyError,UnicodeError,json.JSONDecodeError) as exc:
            review.append({"sourceKey":key,"state":"unverified_review",
                           "reason":type(exc).__name__,"message":str(exc)[:160]})
        if delay and item is not entries[-1]:time.sleep(delay)
    return {"organizations":normalized}, {
        "schemaVersion":"CAI_HISTORICAL_CROSSCHECK_V1",
        "checkedAt":datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sourceCount":len(entries),"parsedCount":len(normalized),
        "verifiedCurrentKeyedIdentityCount":len(normalized),
        "unverified":len(entries)-len(normalized),
        "nationalCoverageVerified":False,"publishAllowed":False,
        "review":review,"hash":digest(sorted(
            ({"id":r["id"],"name":r["name"],"sourceIds":r["sourceIds"]}
             for r in normalized),key=lambda x:x["id"]))
    }

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--registry",required=True)
    ap.add_argument("--code",help="Probe only a historical source-published CAI code")
    ap.add_argument("--offset",type=int,default=0)
    ap.add_argument("--limit",type=int,default=10)
    ap.add_argument("--output",default="build/cai-historical-crosscheck-v1")
    args=ap.parse_args()
    historical=json.loads(Path(args.registry).read_text(encoding="utf-8"))
    records,report=run(historical,code=args.code,offset=args.offset,limit=args.limit)
    output=Path(args.output)
    if "public" in output.parts or "dist" in output.parts:ap.error("Must stay in staging")
    save_json(output/"normalized.json",records)
    save_json(output/"report.json",report)
    print(json.dumps({k:v for k,v in report.items() if k!="review"},ensure_ascii=False))
    if not report["verifiedCurrentKeyedIdentityCount"]:
        raise RuntimeError("No current verified matches; review source parser/identity")
if __name__=="__main__":main()
