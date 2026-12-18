#!/usr/bin/env python3
"""Archive-only C2C G0 batch. Reuse prior artifacts; never write public assets."""
from __future__ import annotations
import argparse, collections, datetime as dt, hashlib, json, sqlite3, time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit
from shapely.geometry import shape, Point
from shapely.ops import transform, unary_union
from shapely.prepared import prep
from pyproj import Transformer

API="https://api.camptocamp.org"
BOUNDARY="https://www.geoboundaries.org/api/current/gbOpen/ITA/ADM0/"
UA="CimaBecco-Atlas-Archive/1.0 (+https://www.cimabecco.it)"
TO_METRIC=Transformer.from_crs(4326,3035,always_xy=True).transform
C2C_TO_METRIC=Transformer.from_crs(3857,3035,always_xy=True).transform
C2C_TO_WGS=Transformer.from_crs(3857,4326,always_xy=True).transform
KINDS={"routes":"r","waypoints":"w"}
ALLOWED_ASSOC={"waypoints","routes","articles","books","images","areas","maps"}
MAX_BYTES=30_000_000

def now(): return dt.datetime.now(dt.timezone.utc).isoformat()
def dumps(obj): return json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(",",":"))
def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def load(path): return json.loads(path.read_text(encoding="utf-8"))
def save(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    tmp.replace(path)

def get_json(url,hosts):
    if urlsplit(url).scheme!="https" or urlsplit(url).hostname not in hosts:
        raise ValueError("unapproved source URL")
    req=Request(url,headers={"User-Agent":UA,"Accept":"application/json"})
    with urlopen(req,timeout=45) as response:
        if urlsplit(response.geturl()).hostname not in hosts:
            raise ValueError("unapproved final source URL")
        data=response.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES: raise ValueError("oversized response")
        return json.loads(data)

def boundary(out):
    meta_path=out/"boundary-meta.json"
    geom_path=out/"boundary-ita-adm0.geojson"
    if not (meta_path.exists() and geom_path.exists()):
        meta=get_json(BOUNDARY,{"www.geoboundaries.org","geoboundaries.org"})
        if isinstance(meta,list) and len(meta)==1:meta=meta[0]
        if meta.get("boundaryISO")!="ITA" or meta.get("boundaryType")!="ADM0":
            raise ValueError("unexpected boundary metadata")
        geo=get_json(meta["gjDownloadURL"],{"github.com","raw.githubusercontent.com","media.githubusercontent.com","www.geoboundaries.org","geoboundaries.org"})
        save(meta_path,meta);save(geom_path,geo)
    meta=load(meta_path);geo=load(geom_path)
    country=unary_union([shape(f["geometry"]) for f in geo["features"]])
    if not country.is_valid or country.is_empty or not country.covers(Point(12.49,41.90)) or country.covers(Point(2.35,48.86)):
        raise ValueError("boundary validation failed")
    return transform(TO_METRIC,country),{"boundaryID":meta.get("boundaryID"),"licence":meta.get("boundaryLicense"),"source":meta.get("boundarySource"),"geometrySha256":digest(dumps(geo))}

def geom(doc,key):
    v=(doc.get("geometry") or {}).get(key)
    if isinstance(v,str):
        try:v=json.loads(v)
        except ValueError:return None
    if not isinstance(v,dict):return None
    try:
        g=shape(v)
        if g.is_empty or not g.is_valid: return None
        return g
    except Exception:return None

def scope(doc,kind,country,prepared):
    p=geom(doc,"geom")
    detail=geom(doc,"geom_detail")
    if detail is not None and kind=="routes":
        try:
            if prepared.intersects(transform(C2C_TO_METRIC,detail)):
                return "italy_geometry"
        except Exception:pass
    if p is None or p.geom_type!="Point":return "no_reference_geometry"
    # C2C API returns EPSG:3857. Refuse ambiguous geographic-looking input.
    if abs(p.x)<180 and abs(p.y)<90:return "unknown_crs"
    try:
        metric=transform(C2C_TO_METRIC,p)
        wgs=transform(C2C_TO_WGS,p)
        if not (5<=wgs.x<=19 and 35<=wgs.y<=49):return "outside"
        if prepared.covers(metric):return "italy_reference_point"
        if wgs.y>=44 and country.distance(metric)<=5000:
            if kind=="waypoints" and doc.get("waypoint_type")=="summit":return "border_summit_review"
            if kind=="routes":return "border_route_review"
        return "outside"
    except Exception:return "invalid_geometry"

def admitted(s):return s in {"italy_geometry","italy_reference_point","border_summit_review","border_route_review"}

def group(kind,doc):
    if kind=="waypoints":return "waypoint:"+str(doc.get("waypoint_type") or "unknown")
    acts=doc.get("activities") or []
    for a in ("hiking","via_ferrata","rock_climbing","mountain_climbing","snowshoeing","skitouring","ice_climbing","snow_ice_mixed"):
        if a in acts:return "route:"+a
    return "route:other"

def archive_payload(doc):
    # Keep all topoguide technical/text/geometry fields, never collect
    # personal outings/profiles/incident data. Association IDs remain useful.
    result={k:v for k,v in doc.items() if k not in {"users","user","outings","xreports","profiles","associations"}}
    assoc=doc.get("associations") or {}
    if isinstance(assoc,dict):
        result["associations"]={}
        for k,v in assoc.items():
            if k not in ALLOWED_ASSOC or not isinstance(v,list):continue
            # Keep source references, not embedded copies of other documents.
            result["associations"][k]=[{a:r[a] for a in ("document_id","type","version","waypoint_type","image_type","main_waypoint_id","activities") if a in r}
                                      for r in v if isinstance(r,dict) and type(r.get("document_id")) is int]
    return result

def open_db(path):
    con=sqlite3.connect(path)
    con.executescript("""
    CREATE TABLE IF NOT EXISTS candidate(kind TEXT, id INTEGER, version INTEGER, scope TEXT NOT NULL, family TEXT NOT NULL, listing_json TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS detail(kind TEXT, id INTEGER, version INTEGER, scope TEXT NOT NULL, payload_json TEXT NOT NULL, sha256 TEXT NOT NULL, source_url TEXT NOT NULL, retrieved_at TEXT NOT NULL, origin TEXT NOT NULL, PRIMARY KEY(kind,id));
    CREATE TABLE IF NOT EXISTS request_log(kind TEXT,id INTEGER,at TEXT,status TEXT);
    CREATE TABLE IF NOT EXISTS state(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    """)
    return con

def detail_valid(kind,i,doc):
    return isinstance(doc,dict) and doc.get("document_id")==i and doc.get("type") in (KINDS[kind],None) and isinstance(doc.get("locales"),list)

def store(con,kind,i,doc,country,p,origin):
    if not detail_valid(kind,i,doc):raise ValueError("identity or detail schema mismatch")
    s=scope(doc,kind,country,p)
    payload=dumps(archive_payload(doc))
    with con:
        con.execute("""INSERT INTO detail VALUES(?,?,?,?,?,?,?,?,?)
            ON CONFLICT(kind,id) DO UPDATE SET version=excluded.version,scope=excluded.scope,payload_json=excluded.payload_json,
            sha256=excluded.sha256,source_url=excluded.source_url,retrieved_at=excluded.retrieved_at,origin=excluded.origin
            WHERE detail.version IS NULL OR (excluded.version IS NOT NULL AND excluded.version>=detail.version)""",
            (kind,i,doc.get("version"),s,payload,digest(payload),f"{API}/{kind}/{i}",now(),origin))
    return s

def seed(con,inventory,caches,country,p):
    counts=collections.Counter()
    for kind in KINDS:
        rows=load(inventory/(kind+"_inventory.json"))
        if not isinstance(rows,list):raise ValueError("invalid inventory artifact")
        for r in rows:
            doc=r["document"];i=r["documentId"]
            if type(i) is not int or doc.get("document_id")!=i:raise ValueError("inventory identity mismatch")
            s=scope(doc,kind,country,p)
            counts[(kind,s)]+=1
            con.execute("""INSERT INTO candidate VALUES(?,?,?,?,?,?)
                ON CONFLICT(kind,id) DO UPDATE SET version=excluded.version,scope=excluded.scope,family=excluded.family,listing_json=excluded.listing_json""",
                (kind,i,doc.get("version"),s,group(kind,doc),dumps(archive_payload(doc))))
            if not admitted(s):continue
            existing=con.execute("SELECT version FROM detail WHERE kind=? AND id=?",(kind,i)).fetchone()
            if existing and (doc.get("version") is None or existing[0]==doc.get("version")):continue
            name=digest(f"{API}/{kind}/{i}")+".json"
            for root in caches:
                f=root/"cache"/name
                if f.exists():
                    d=load(f)
                    if detail_valid(kind,i,d):
                        store(con,kind,i,d,country,p,"reused_previous_cache")
                        break
    con.commit()
    return {f"{k}:{s}":n for (k,s),n in counts.items()}

def queue(con):
    rows=con.execute("""SELECT c.kind,c.id,c.family FROM candidate c LEFT JOIN detail d
      ON c.kind=d.kind AND c.id=d.id
      WHERE c.scope IN ('italy_geometry','italy_reference_point','border_summit_review','border_route_review')
      AND (d.id IS NULL OR (c.version IS NOT NULL AND (d.version IS NULL OR d.version<c.version)))
      ORDER BY c.id""").fetchall()
    groups=collections.defaultdict(collections.deque)
    for k,i,f in rows:groups[f].append((k,i))
    # Weighted round robin: prioritize hiking, ferrata, climbing, summits,
    # huts, but acquire all eligible families incrementally.
    priority=["route:hiking","route:hiking","route:via_ferrata","route:rock_climbing","route:mountain_climbing","waypoint:summit","waypoint:hut","waypoint:climbing_outdoor"]
    keys=priority+[k for k in sorted(groups) if k not in priority]
    while groups:
        for key in keys:
            q=groups.get(key)
            if q:
                yield q.popleft()
                if not q:del groups[key]

def run(args):
    out=args.out;out.mkdir(parents=True,exist_ok=True)
    country,meta=boundary(out);p=prep(country)
    con=open_db(out/"archive.sqlite")
    # The two inventory files and the boundary are immutable inputs to a batch.
    fingerprint=hashlib.sha256()
    for kind in sorted(KINDS):
        with (args.inventory/(kind+"_inventory.json")).open("rb") as src:
            for block in iter(lambda: src.read(1048576), b""):
                fingerprint.update(block)
    stats_key="seed_stats_v2:"+meta["geometrySha256"]+":"+fingerprint.hexdigest()
    saved=con.execute("SELECT value FROM state WHERE key=?",(stats_key,)).fetchone()
    if saved:
        stats=json.loads(saved[0])
    else:
        stats=seed(con,args.inventory,args.cache,country,p)
        con.execute("INSERT OR REPLACE INTO state VALUES(?,?)",(stats_key,dumps(stats)));con.commit()
    calls=0;ok=0;stop=None;errors=[]
    state=con.execute("SELECT value FROM state WHERE key='pause_until'").fetchone()
    if state and dt.datetime.fromisoformat(state[0])>dt.datetime.now(dt.timezone.utc):stop="provider_pause"
    if args.live and not stop:
        for kind,i in queue(con):
            if calls>=args.budget:break
            calls+=1
            try:
                doc=get_json(f"{API}/{kind}/{i}",{"api.camptocamp.org"})
                store(con,kind,i,doc,country,p,"public_api")
                ok+=1
                con.execute("INSERT INTO request_log VALUES(?,?,?,?)",(kind,i,now(),"ok"));con.commit()
                if ok%25==0:print("new details",ok,"requests",calls,flush=True)
                if ok%100==0:
                    # Each detail is committed already; additionally record a
                    # local checkpoint every 100 successful acquisitions.
                    save(out/"checkpoint.json",{"generatedAt":now(),"newDetailsInChunk":ok,"requestsInChunk":calls,"totalDetails":con.execute("SELECT count(*) FROM detail").fetchone()[0],"publicationAllowed":False})
            except HTTPError as e:
                stop=f"HTTP {e.code}"
                retry=e.headers.get("Retry-After")
                errors.append({"kind":kind,"id":i,"status":e.code,"retryAfter":retry})
                if e.code in (403,429,503):
                    from email.utils import parsedate_to_datetime
                    try:
                        until=dt.datetime.now(dt.timezone.utc)+dt.timedelta(seconds=max(3600,int(retry)))
                    except (ValueError,TypeError):
                        try:until=max(parsedate_to_datetime(retry),dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=1))
                        except Exception:until=dt.datetime.now(dt.timezone.utc)+dt.timedelta(hours=1)
                    if e.code==403:until=dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=365)
                    con.execute("INSERT OR REPLACE INTO state VALUES('pause_until',?)",(until.isoformat(),));con.commit()
                break
            except Exception as e:
                stop=type(e).__name__
                errors.append({"kind":kind,"id":i,"error":str(e)[:250]});break
            time.sleep(2)
    assert con.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    report={"generatedAt":now(),"publicationAllowed":False,"boundary":meta,"candidateCounts":stats,
        "detailsByOrigin":dict(con.execute("SELECT origin,count(*) FROM detail GROUP BY origin")),
        "detailsByScope":dict(con.execute("SELECT kind||':'||scope,count(*) FROM detail GROUP BY kind,scope")),
        "pending":sum(1 for _ in queue(con)),"newDetails":ok,"requests":calls,"stopReason":stop,"errors":errors,
        "note":"G0 source evidence; territorial review of foreign/ambiguous points and licensing required. No GPX synthesis, normalization or publishing."}
    report["totalDetails"]=con.execute("SELECT count(*) FROM detail").fetchone()[0]
    con.close();save(out/"report.json",report);print(json.dumps(report,indent=2),flush=True)

def self_test():
    from shapely.geometry import box
    import tempfile
    country=transform(TO_METRIC,box(6,36,19,47))
    tx=Transformer.from_crs(4326,3857,always_xy=True)
    x,y=tx.transform(12,46)
    doc={"document_id":1,"type":"r","version":1,"geometry":{"geom":dumps({"type":"Point","coordinates":[x,y]})},"locales":[{"lang":"it","description":"source"}],"associations":{"users":[{"document_id":99}],"waypoints":[{"document_id":2,"title":"embedded"}]}}
    p=prep(country)
    assert scope(doc,"routes",country,p)=="italy_reference_point"
    assert archive_payload(doc)["associations"]=={"waypoints":[{"document_id":2}]}
    with tempfile.TemporaryDirectory() as d:
        con=open_db(Path(d)/"a.sqlite")
        store(con,"routes",1,doc,country,p,"test");store(con,"routes",1,doc,country,p,"test")
        assert con.execute("select count(*) from detail").fetchone()[0]==1
        assert con.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
    print("G0 archive self-test OK")

if __name__=="__main__":
    a=argparse.ArgumentParser()
    a.add_argument("--out",type=Path,default=Path("build/c2c-archive"))
    a.add_argument("--inventory",type=Path,default=Path("build/c2c-inventory"))
    a.add_argument("--cache",type=Path,action="append",default=[])
    a.add_argument("--budget",type=int,default=180)
    a.add_argument("--live",action="store_true")
    a.add_argument("--self-test",action="store_true")
    args=a.parse_args()
    if not 0<=args.budget<=5000:raise SystemExit("bounded batch only")
    if args.self_test:self_test()
    else:run(args)
