#!/usr/bin/env python3
"""Outdooractive documented Data API v2: scoped project tour-ID inventory G0.

Docs: https://developers.outdooractive.com/API-Reference/Data-API.html
An API/project key pair enumerates ONLY tours assigned to that API PROJECT,
not all Outdooractive routes, all of Italy, nor public HTML search results.
No unauthorized access, secret logging, description/media/GPX copying, SEO
or technical ferry/ferrata identity inference. Bibbia §§12,30–31.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

BASE = "https://api-oa.com/api/v2/project"
CHANNEL = "OUTDOORACTIVE_AUTHORIZED_PROJECT_TOUR_IDS_G0_V1"
DOCS = "https://developers.outdooractive.com/API-Reference/Data-API.html"
DEMO_PROJECT="api-dev-oa"
DEMO_KEY="yourtest-outdoora-ctiveapi"
PAGE_SIZE=500
MAX_TOURS=100_000
MAX_RESPONSE=15_000_000
KEY_FORMAT=re.compile(r"^[A-Za-z0-9_-]{5,100}$")


def safe_key(value):
    if not isinstance(value,str) or not KEY_FORMAT.fullmatch(value):
        raise ValueError("Invalid API project/key format")
    return value


def request_url(project, api_key, start, count):
    if not (0<=start<=MAX_TOURS and 1<=count<=10000):
        raise ValueError("Bounded API pagination required")
    return f"{BASE}/{safe_key(project)}/contents?"+urlencode({
        "type":"tour","typeFields":"id,lastModifiedAt,importKey",
        "count":count,"startIndex":start,"format":"json","key":safe_key(api_key),
    })


def parse_api_response(payload):
    """Documented envelope: header.status='ok', answer.contents=[...]."""
    if (not isinstance(payload,dict) or not isinstance(payload.get("header"),dict)
        or payload["header"].get("status")!="ok"
        or not isinstance(payload.get("answer"),dict)
        or not isinstance(payload["answer"].get("contents"),list)):
        raise ValueError("Outdooractive API v2 envelope/status/schema mismatch")
    items=[]
    for row in payload["answer"]["contents"]:
        if not isinstance(row,dict):
            raise ValueError("Unknown Outdooractive content record")
        ident=row.get("id")
        if isinstance(ident,str) and ident.isdigit():
            ident=int(ident)
        if type(ident) is not int or ident<=0:
            raise ValueError("Tour ID missing or invalid")
        modified=row.get("lastModifiedAt")
        if modified is not None and not isinstance(modified,(str,int,float)):
            raise ValueError("Unsupported modification date type")
        import_key=row.get("importKey")
        if import_key is not None and not isinstance(import_key,(str,int)):
            raise ValueError("Unexpected importKey type")
        items.append({"sourceId":f"outdooractive:tour:{ident}",
                      "outdooractiveTourId":ident,
                      "lastModifiedAtOriginal":modified,
                      "importKeyOriginal":str(import_key) if import_key is not None else None,
                      "sourceUrl":f"https://www.outdooractive.com/it/route/{ident}/",
                      "sourceUrlIsInferredBrowserPermalink":True,
                      "qualityGate":"G0","sameAsOfficialFerrataVerified":False,
                      "typeOfFerrataNotVerified":True,
                      "technicalGeometry":None,"routingAllowed":False})
    return items


def fetch_json(url):
    """No untrusted host redirect, no URL or key exposed in exception text/log."""
    req=Request(url,headers={
        "User-Agent":"CimaBecco-OutdooractiveProjectReview/1.0 (https://www.cimabecco.it)",
        "Accept":"application/json",
    })
    try:
        with urlopen(req,timeout=45) as resp:
            final=urlsplit(resp.geturl())
            if (resp.status!=200 or final.scheme!="https"
                    or final.netloc!="api-oa.com"
                    or not final.path.startswith("/api/v2/project/")):
                raise RuntimeError("Unexpected Outdooractive API redirect/status")
            raw=resp.read(MAX_RESPONSE+1)
            if len(raw)>MAX_RESPONSE:
                raise RuntimeError("Outdooractive response exceeds bound")
            return json.loads(raw)
    except Exception as error:
        # Do not emit query URLs: they embed API credentials.
        raise RuntimeError("Outdooractive API call failed: "+type(error).__name__) from None


def enumerate_project(project, api_key, *, limit=PAGE_SIZE, delay=.4,
                      loader=fetch_json, checked_at=None):
    """Bounded incremental enumeration of an authorized project only."""
    safe_key(project)
    safe_key(api_key)
    if not 1<=limit<=10000 or not .25<=delay<=10:
        raise ValueError("Unsafe page size or fetch pacing")
    unique={}
    pages=0
    for start in range(0,MAX_TOURS+1,limit):
        payload=loader(request_url(project,api_key,start,limit))
        entries=parse_api_response(payload)
        pages+=1
        if len(entries)>limit:
            raise ValueError("Unexpected API page size")
        for item in entries:
            if item["sourceId"] in unique and item!=unique[item["sourceId"]]:
                raise ValueError("Inconsistent duplicate ID across pagination")
            unique[item["sourceId"]]=item
        if len(entries)<limit:
            break
        if start+limit>=MAX_TOURS:
            raise ValueError("Project exceeded bounded maximum; incomplete source")
        time.sleep(delay)
    result=sorted(unique.values(),key=lambda x:x["outdooractiveTourId"])
    return {
        "schemaVersion":"1.0","releaseChannel":CHANNEL,
        "qualityGate":"G0","isPublished":False,"seoIndexable":False,
        "routingAllowed":False,
        "projectKey":project,
        "credentialMode":"public_documented_demo_only" if
            (project==DEMO_PROJECT and api_key==DEMO_KEY) else "user_authorized_project",
        "projectScopeOnly":True,
        "allOutdooractiveToursCovered":False,
        "italianGeographicScopeVerified":False,
        "technicalFerrataIdentitiesVerified":0,
        "ferrataCategoryIDsVerified":False,
        "originalAPIReference":DOCS,
        "checkedAt":checked_at or datetime.now(timezone.utc).isoformat(),
        "counts":{"projectToursObserved":len(result),"pagesRequested":pages,
                  "ferrataEntitiesCreated":0,"G1":0,"G2":0},
        "sourceTourIds":result,
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--probe-demo",action="store_true",
                   help="Use only documented temporary testing keys; not an Italian census")
    p.add_argument("--out",type=Path,
                   default=Path("build/via-ferrata-g0/outdooractive-api-project-scope-g0.json"))
    p.add_argument("--count",type=int,default=PAGE_SIZE)
    args=p.parse_args()
    project=(DEMO_PROJECT if args.probe_demo else
             os.environ.get("OUTDOORACTIVE_PROJECT_KEY"))
    key=(DEMO_KEY if args.probe_demo else
         os.environ.get("OUTDOORACTIVE_API_KEY"))
    if not project or not key:
        raise SystemExit("Requires OUTDOORACTIVE_PROJECT_KEY and OUTDOORACTIVE_API_KEY")
    dest=args.out.resolve()
    root=Path(__file__).resolve().parents[1]
    if not dest.is_relative_to((root/"build").resolve()):
        raise SystemExit("Project API scope check is source-only; output under build/")
    result=enumerate_project(project,key,limit=args.count)
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(result,ensure_ascii=False,sort_keys=True,indent=2)+"\n",
                    encoding="utf-8")
    print(json.dumps(result["counts"],sort_keys=True))


if __name__=="__main__":
    main()
