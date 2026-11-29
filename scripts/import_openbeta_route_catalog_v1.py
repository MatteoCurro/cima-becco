#!/usr/bin/env python3
"""OpenBeta Italy Parquet route facts, separate from OSM identity.

The official export is CC0 route data, not media/guide prose. Italy has limited
coverage; named groups do NOT imply stable area/sector IDs or OSM same_as.
Bibbia §§13–18 and 30–31. Unknown -1 lengths/bolts become null, never zero.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from uuid import UUID

CHANNEL="CLIMBING_OPENBETA_ROUTE_SOURCE_G0_V1"
FIELDS=("climb_id","climb_name","grade_french","grade_yds","grade_vscale",
        "country","state_province","region","area","crag",
        "latitude","longitude","length_meters","bolts_count",
        "is_sport","is_trad","is_boulder","is_alpine","is_top_rope",
        "first_ascent","safety")
SQL_QUERY="""
SELECT climb_id,climb_name,grade_french,grade_yds,grade_vscale,
       country,state_province,region,area,crag,latitude,longitude,
       length_meters,bolts_count,is_sport,is_trad,is_boulder,is_alpine,is_top_rope,
       first_ascent,safety
FROM read_parquet(?) WHERE country='Italy' ORDER BY climb_id
"""
STAMP=re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)\Z")


def dump(path, doc):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(doc,sort_keys=True,ensure_ascii=False,indent=2)+"\n",
                    encoding="utf8")


def txt(v, limit=150):
    if not isinstance(v,str):return None
    v=v.strip()
    return v[:limit] if v else None


def positive(v, cap):
    return float(v) if type(v) in (int,float) and 0<v<=cap else None


def nonnegative(v, cap):
    return int(v) if type(v) is int and 0<=v<=cap else None


def normalize(row, checked_at):
    v=dict(zip(FIELDS,row))
    try:uuid=str(UUID(str(v["climb_id"]))).lower()
    except (ValueError,TypeError,AttributeError):return None,"invalid_uuid"
    if v["country"]!="Italy":return None,"not_italy"
    # An OpenBeta UUID is a stable source identity even when the route has
    # no human-readable name yet. Null is not a reason to discard it.
    name=txt(v["climb_name"])
    grade={k:txt(v["grade_"+k],35) for k in ("french","yds","vscale")}
    grade={k:v for k,v in grade.items() if v}
    lat,lng=v["latitude"],v["longitude"]
    point=(None if type(lat) not in (int,float) or type(lng) not in (int,float)
           or not(35<=lat<=49 and 5<=lng<=20) else {"lat":lat,"lng":lng})
    # Both fields are historical SOURCE reports, never current safety checks.
    fa=txt(v["first_ascent"],120)
    safety=txt(v["safety"],35)
    if safety and not re.fullmatch(r"[A-Za-z0-9 +./_-]{1,35}",safety):
        safety=None
    route={
       "id":"openbeta:climb:"+uuid,"name":name,
       "gradesReported":grade,
       **({"firstAscentReported":fa} if fa else {}),
       **({"safetyClassificationReported":safety} if safety else {}),
       "lengthM":positive(v["length_meters"],2500),
       "boltsCountReported":nonnegative(v["bolts_count"],300),
       "typesReported":[label for col,label in (
          ("is_sport","sport"),("is_trad","trad"),("is_boulder","bouldering"),
          ("is_alpine","alpine"),("is_top_rope","toprope")) if v[col] is True],
       "sourceLocationLabels":{key:txt(v[key]) for key in
                               ("state_province","region","area","crag")},
       "point":point,
       "parentSourceId":None,"parentIdentityVerified":False,
       "sourceUrl":"https://openbeta.io/climbs/"+uuid,
       "sourceLicence":"CC0-1.0","sourceProvider":"openbeta",
       "sourceCheckedAt":checked_at,
       "qualityGate":"G0","sourceOnly":True,
       "seoIndexable":False,"individualPageAllowed":False,
       "accessVerified":False,"safetyVerified":False,
       "quickdrawsRecommended":None,"anchorType":None,
    }
    return route,None


SOURCE_FACT_EXTENSION_KEYS=frozenset(("firstAscentReported","safetyClassificationReported"))
VOLATILE_SOURCE_KEYS=frozenset(("sourceCheckedAt","sourceFactsCheckedAt"))

def merge_additive_openbeta_facts(old, fresh):
    """Only extend SAME-UUID facts; changed/missing source facts stay held."""
    if (not isinstance(old,dict) or not isinstance(fresh,dict)
            or old.get("id")!=fresh.get("id")):
        return None
    volatile=SOURCE_FACT_EXTENSION_KEYS|VOLATILE_SOURCE_KEYS
    if ({k:v for k,v in old.items() if k not in volatile}
            != {k:v for k,v in fresh.items() if k not in volatile}):
        return None
    for key in SOURCE_FACT_EXTENSION_KEYS:
        if key in old and (key not in fresh or old[key]!=fresh[key]):
            return None
    extras={k:fresh[k] for k in SOURCE_FACT_EXTENSION_KEYS
            if k not in old and fresh.get(k) is not None}
    return {**old,**extras,"sourceFactsCheckedAt":fresh["sourceCheckedAt"]} if extras else old


def run(parquet,*,output,audit_output,checked_at=None,previous=None):
    ts=checked_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts):raise ValueError("UTC timestamp required")
    import duckdb
    db=duckdb.connect(database=":memory:")
    try:
        tables=db.execute(SQL_QUERY,[str(parquet)]).fetchall()
        names={r[0] for r in db.execute("DESCRIBE SELECT * FROM read_parquet(?)",
                                       [str(parquet)]).fetchall()}
    finally:db.close()
    if not set(FIELDS).issubset(names):raise ValueError("OpenBeta Parquet schema drift")
    if len(tables)<10:raise ValueError("Suspiciously sparse Italy OpenBeta export")
    records,review=[],[]
    seen=set()
    for item in tables:
        rec,reason=normalize(item,ts)
        if reason:
            review.append({"id":str(item[0]),"reason":reason})
        else:
            if rec["id"] in seen:raise ValueError("Duplicate OpenBeta climb UUID")
            seen.add(rec["id"]);records.append(rec)
    if len(records)<10:raise ValueError("No valid OpenBeta Italy routes")
    grades=sum(bool(r["gradesReported"]) for r in records)
    release={
      "schemaVersion":1,"releaseChannel":CHANNEL,
      "sourceProvider":"openbeta","sourceLicence":"CC0-1.0",
      "generatedAt":ts,"country":"Italy",
      "sourceOnlyCatalogue":True,"individualPagesAllowed":False,
      "seoIndexable":False,"isPublishedG1":False,"isPublishedG2":False,
      "canonicalAtlasEntitiesAdded":0,
      "sourceRouteCount":len(tables),"recordCount":len(records),
      "gradedRouteCount":grades,"parentIdentityVerified":False,
      "records":sorted(records,key=lambda x:x["id"]),
    }
    changes=[]
    safely_extended=0
    if previous and previous.exists():
        old=json.loads(previous.read_text(encoding="utf8"))
        if (old.get("releaseChannel")!=CHANNEL or old.get("seoIndexable") is not False
                or old.get("parentIdentityVerified") is not False):
            raise ValueError("Unsafe previous OpenBeta release")
        before={r["id"]:r for r in old["records"]}
        now={r["id"]:r for r in release["records"]}
        for k,record in now.items():
            if k in before:
                a={p:v for p,v in record.items() if p!="sourceCheckedAt"}
                b={p:v for p,v in before[k].items() if p!="sourceCheckedAt"}
                if a!=b:
                    extension=merge_additive_openbeta_facts(before[k],record)
                    if extension is None:
                        changes.append({"id":k,"reason":"changed_existing_source_facts"})
                        now[k]=before[k]
                    else:
                        now[k]=extension
                        if extension is not before[k]:safely_extended+=1
                else:
                    now[k]=before[k]
        for k,record in before.items():
            now.setdefault(k,record)
        release["records"]=[now[k] for k in sorted(now)]
        release["recordCount"]=len(release["records"])
        release["gradedRouteCount"]=sum(bool(r["gradesReported"]) for r in release["records"])
        if old["records"]==release["records"]:
            release["generatedAt"]=old["generatedAt"]
    audit={
      "sourceRouteCount":len(tables),"accepted":len(records),
      "graded":grades,"reviewReasons":dict(Counter(x["reason"] for x in review)),
      "heldSourceChanges":changes,"sourceFactsSafelyExtended":safely_extended,
      "firstAscentsWithSource":sum(bool(r.get("firstAscentReported")) for r in release["records"]),
      "safetyClassificationsWithSource":sum(bool(r.get("safetyClassificationReported")) for r in release["records"]),
      "routeParentsReconciled":0,
      "sentinelMinusOneNeverBecomesBoltsOrLength":True,
      "publishedG1":0,"publishedG2":0,"seoPagesCreated":0,
    }
    dump(output,release)
    dump(audit_output,audit)
    return release,audit


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--parquet",type=Path,required=True)
    cli.add_argument("--output",type=Path,default=Path("build/climbing-rich-g0/openbeta-route-source.json"))
    cli.add_argument("--audit-output",type=Path,default=Path("build/climbing-rich-g0/openbeta-audit.json"))
    cli.add_argument("--previous",type=Path)
    cli.add_argument("--retrieved-at")
    a=cli.parse_args()
    r,qa=run(a.parquet,output=a.output,audit_output=a.audit_output,
             checked_at=a.retrieved_at,previous=a.previous)
    print(json.dumps({"ItalyClimbs":r["recordCount"],"graded":r["gradedRouteCount"],
                      "G2":0,"review":qa["reviewReasons"]},ensure_ascii=False))


if __name__=="__main__":
    main()
