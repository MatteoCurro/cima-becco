#!/usr/bin/env python3
"""C2C inventory pilot; G0 only. No live catalog writes or personal documents."""
import argparse
import hashlib
import json
import math
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError

API = "https://api.camptocamp.org"
KINDS = {"routes": "r", "waypoints": "w"}
# Discovery window only, not a territorial admission test.
PILOT = (11.8, 46.4, 12.4, 46.7)
LIMIT = 30
MAX_WINDOW = 10000

def mercator(lon, lat):
    return (round(6378137 * math.radians(lon)),
            round(6378137 * math.asinh(math.tan(math.radians(lat)))))

def bbox_param(box):
    w,s,e,n = box
    if not (6 <= w < e <= 19 and 35 <= s < n <= 48):
        raise ValueError("outside bounded discovery envelope")
    return ",".join(map(str, (*mercator(w,s), *mercator(e,n))))

def open_db(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    db=sqlite3.connect(path)
    db.executescript("""
    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, version INTEGER,
      metadata TEXT NOT NULL, sha256 TEXT NOT NULL, retrieved TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cursor (
      scope TEXT PRIMARY KEY, offset INTEGER NOT NULL, total INTEGER,
      complete INTEGER NOT NULL DEFAULT 0);
    """)
    return db

def checked_page(data, kind, offset):
    if not isinstance(data, dict) or type(data.get("total")) is not int:
        raise ValueError("unexpected list response")
    rows=data.get("documents")
    if not isinstance(rows,list) or not 0 <= data["total"] or len(rows)>LIMIT:
        raise ValueError("invalid page")
    if offset + len(rows) < data["total"] and not rows:
        raise ValueError("unexpected empty page")
    for item in rows:
        if not isinstance(item,dict) or type(item.get("document_id")) is not int or item["document_id"]<=0 or item.get("type")!=KINDS[kind]:
            raise ValueError("unexpected document type or ID")
    return rows, data["total"]

def metadata(item):
    # No free text, geometry or user IDs: identity/technical inventory only.
    allowed=("document_id","type","version","quality","activities","waypoint_type",
             "redirects_to","main_waypoint_id","hiking_rating","via_ferrata_rating",
             "elevation","height_diff_up","height_diff_down","route_length")
    result={k:item[k] for k in allowed if k in item}
    return json.dumps(result,sort_keys=True,separators=(",",":"))

def save_page(db, scope, kind, offset, data):
    rows,total=checked_page(data,kind,offset)
    next_offset=offset+len(rows)
    stamp=datetime.now(timezone.utc).isoformat()
    with db:
        for row in rows:
            payload=metadata(row)
            db.execute("""INSERT INTO inventory VALUES (?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET version=excluded.version,
                metadata=excluded.metadata,sha256=excluded.sha256,retrieved=excluded.retrieved
                WHERE inventory.kind=excluded.kind AND inventory.sha256<>excluded.sha256
                  AND (inventory.version IS NULL OR (excluded.version IS NOT NULL AND excluded.version>=inventory.version))""",
                (row["document_id"],kind,row.get("version"),payload,
                 hashlib.sha256(payload.encode()).hexdigest(),stamp))
        db.execute("""INSERT INTO cursor VALUES(?,?,?,?)
            ON CONFLICT(scope) DO UPDATE SET offset=excluded.offset,total=excluded.total,complete=excluded.complete""",
            (scope,next_offset,total,int(next_offset>=total)))
    return next_offset,total

def fetch_page(kind, box, offset):
    if kind not in KINDS or offset+LIMIT>MAX_WINDOW:
        raise ValueError("split search window before continuing")
    url=f"{API}/{kind}?"+urlencode({"bbox":bbox_param(box),"offset":offset,"limit":LIMIT})
    req=Request(url,headers={"User-Agent":"CimaBecco-Inventory-Pilot/1.0 (+https://www.cimabecco.it)","Accept":"application/json"})
    try:
        with urlopen(req,timeout=25) as response:
            if urlsplit(response.geturl()).hostname!="api.camptocamp.org":
                raise ValueError("unexpected redirect")
            return json.loads(response.read(2_000_001))
    except HTTPError as exc:
        # Never evade access controls. Exit with the original status; no retries on 403 or 429.
        raise RuntimeError(f"HTTP {exc.code}; Retry-After={exc.headers.get('Retry-After','unspecified')}; stop") from exc

def run(db, pages):
    for kind in KINDS:
        scope=kind+":"+bbox_param(PILOT)
        for _ in range(pages):
            state=db.execute("SELECT offset,total,complete FROM cursor WHERE scope=?",(scope,)).fetchone()
            if state and state[2]: break
            offset=state[0] if state else 0
            if offset+LIMIT>MAX_WINDOW: raise ValueError("split search window")
            data=fetch_page(kind,PILOT,offset)
            nxt,total=save_page(db,scope,kind,offset,data)
            if total>MAX_WINDOW: raise ValueError("split search window")
            if nxt>=total: break
            time.sleep(2)

def report(db):
    return {"channel":"CAMPTOCAMP_INVENTORY_G0_PILOT_V1","publication":False,
            "territorialAdmission":False,"counts":dict(db.execute("SELECT kind,count(*) FROM inventory GROUP BY kind")),
            "cursors":[dict(zip(("scope","offset","total","complete"),row)) for row in db.execute("SELECT * FROM cursor ORDER BY scope")]}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db",type=Path,default=Path("build/camptocamp-g0/inventory.sqlite"))
    parser.add_argument("--report",type=Path,default=Path("build/camptocamp-g0/report.json"))
    parser.add_argument("--pages",type=int,choices=(1,2),default=1)
    parser.add_argument("--live-pilot",action="store_true",help="explicit bounded public API smoke test")
    args=parser.parse_args()
    with open_db(args.db) as db:
        try:
            if args.live_pilot: run(db,args.pages)
        finally:
            args.report.parent.mkdir(parents=True,exist_ok=True)
            args.report.write_text(json.dumps(report(db),indent=2)+"\n")
    print(args.report)

if __name__=="__main__":
    main()
