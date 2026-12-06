import argparse
from collections import Counter
import json
from pathlib import Path
import sqlite3

from audit_trail_region_coverage_g0_v1 import load_regions, archive_counts

def main():
    p=argparse.ArgumentParser(description="Associate audited topology to 20 ISTAT regions. Read-only G0.")
    p.add_argument("archive",type=Path)
    p.add_argument("triage",type=Path)
    p.add_argument("regions",type=Path)
    p.add_argument("output",type=Path)
    a=p.parse_args()
    if {"public","dist"} & set(a.output.resolve().parts):
        p.error("Audit output must not enter the public catalogue")
    j=json.loads(a.triage.read_text())
    if j["schema"]!="cimabecco.trail-relation-triage.g0.v1" or j["limit"] is not None or j["isPublished"] is not False:
        raise ValueError("Expected complete, private G0 triage")
    byid={r[0]:r[2] for r in j["rows"] if r[1]=="hiking_route_relation"}
    if len(byid)!=sum(j["counts"]["hiking_route_relation"].values()):
        raise ValueError("Nonunique or incomplete national hiking relation list")
    idx=load_regions(a.regions)
    with sqlite3.connect(a.archive.resolve().as_uri()+"?mode=ro&immutable=1",uri=True) as db:
        meta={k:json.loads(v) for k,v in db.execute("SELECT key,value FROM metadata")}
        if meta["sourceSnapshot"]!=j["sourceSnapshot"] or meta["publishable"] is not False or meta["stage"]!="G0":
            raise ValueError("Archive and triage snapshots differ")
        membership=archive_counts(db,idx)
    if set(membership)-{c for c,n in idx.names}: raise ValueError("Unknown region codes")
    known=set().union(*membership.values())
    if known-byid.keys(): raise ValueError("Unexpected relation ID in regional memberships")
    rows=[]
    for code,name in idx.names:
        ids=membership.get(code,set())
        counts=Counter(byid[i] for i in ids)
        rows.append({"code":code,"region":name,"total":len(ids),"continuous":counts["continuous_path_candidate"]+counts["continuous_loop_candidate"],"counts":dict(sorted(counts.items()))})
    out={"sourceSnapshot":j["sourceSnapshot"],"regions":rows,"nationalTotal":len(byid),"nationalUniqueIntersecting":len(known),"multiRegion":sum(v>1 for v in Counter(i for ids in membership.values() for i in ids).values()),"outsideOrUnassigned":len(byid.keys()-known),"isPublished":False,"accessVerified":False}
    with a.output.open("x",encoding="utf-8") as f: json.dump(out,f,ensure_ascii=False,indent=2)
    print(json.dumps(out,ensure_ascii=False))
if __name__=="__main__":main()
