#!/usr/bin/env python3
"""Resumable bounded private transfer; dry-run is default. No provider requests."""
import argparse, hashlib, json, os, pathlib, sqlite3, urllib.parse, urllib.request, math, time
from plan_c2c_canonical_import import classify, locale_plan
from geometry_gate_c2c import geometry_check, WGS

VERSION="c2c-private-source-v1"
ARCHIVE_RUN=48242891291
FACT_KEYS=("height_diff_up","height_diff_down","elevation_min","elevation_max","elevation","route_length","durations","hiking_rating","ski_rating","ski_exposition","global_rating","engagement_rating","rock_free_rating","rock_required_rating","ice_rating","mixed_rating","via_ferrata_rating","orientations","climbing_outdoor_type","climbing_indoor_type","waypoint_type","activities","equipment_rating","hut_capacity","custodianship")
def encode(v):return json.dumps(v,ensure_ascii=False,separators=(",",":"),sort_keys=True,allow_nan=False)
def digest(s):return hashlib.sha256(s.encode("utf-8")).hexdigest()
def scalar_tree(v):
    if v is None or isinstance(v,(str,bool,int)):return not isinstance(v,str) or len(v)<=300
    if isinstance(v,float):return math.isfinite(v)
    if isinstance(v,list):return len(v)<=30 and all(scalar_tree(x) and not isinstance(x,list) for x in v)
    return False
def normalize(kind,ident,version,scope,raw,sha,retrieved):
    if digest(raw)!=sha:raise ValueError("archive checksum")
    d=json.loads(raw)
    if d.get("document_id")!=ident:raise ValueError("archive identity")
    family=classify(kind,d);loc=locale_plan(d)
    if family=="excluded_bike":return None
    if (d.get("license") or {}).get("id")!="CC-BY-SA-3.0":raise ValueError("source rights need review")
    title=None
    t=loc["fields"].get("title")
    if t and t["original_language"]=="it":
        l=d["locales"][t["source_locale_index"]]
        title=" — ".join(x.strip() for x in (l.get("title_prefix"),l.get("title")) if isinstance(x,str) and x.strip())[:280]
    facts={k:d[k] for k in FACT_KEYS if k in d and scalar_tree(d[k])}
    geom=geometry_check(d) if kind=="routes" else {}
    lat=lon=None
    try:
        g=(d.get("geometry") or {}).get("geom")
        if isinstance(g,str):g=json.loads(g)
        if g and g.get("type")=="Point":
            x,y=g["coordinates"][:2]
            if abs(x)>=180 or abs(y)>=90:
                lon,lat=WGS.transform(x,y)
                if not(5<=lon<=19 and 35<=lat<=49):lat=lon=None
    except (ValueError,TypeError,KeyError,IndexError):lat=lon=None
    rel={"main_waypoint_id":d.get("main_waypoint_id"),"counts":{},"refs":{}}
    for key,rows in (d.get("associations") or {}).items():
        if isinstance(rows,list):
            rel["counts"][key]=len(rows)
            if key in ("routes","waypoints"):
                rel["refs"][key]=[{k:v for k,v in x.items() if k in ("document_id","type","waypoint_type","main_waypoint_id")} for x in rows[:80] if isinstance(x,dict)]
    rel["refs_truncated"]=any(rel["counts"].get(k,0)>len(rel["refs"].get(k,[])) for k in ("routes","waypoints"))
    return {"external_id":str(ident),"document_kind":"route" if kind=="routes" else "waypoint","version":str(version) if version is not None else None,"sha256":sha,"scope":scope,"family":family,"retrieved_at":retrieved,"rights":d["license"],"italian_title":title,"facts":facts,"latitude":lat,"longitude":lon,"geometry":geom,"relations":rel,"languages":loc["fields"]}
def request(action,manifest,rows=None):
    tokenurl=os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]+"&audience="+urllib.parse.quote("cimabecco-c2c-private-import-hiking-v1")
    req=urllib.request.Request(tokenurl,headers={"Authorization":"Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    token=json.load(urllib.request.urlopen(req,timeout=30))["value"]
    body={"action":action,"manifest":manifest}
    if rows is not None:body["rows"]=rows
    req=urllib.request.Request("https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-c2c-import-hiking",data=encode(body).encode(),headers={"Content-Type":"application/json","Authorization":"Bearer "+token},method="POST")
    with urllib.request.urlopen(req,timeout=180) as r:return json.load(r)
def run(db,start,size,out,send,family=None):
    con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("PRAGMA quick_check").fetchone()[0]!="ok":raise ValueError("archive integrity")
    # Stable ordered source slice, before filtering; manifest identifies each
    # actual included document. No rescanning provider or artificial tracks.
    rows=[];excluded=0
    query="SELECT kind,id,version,scope,payload_json,sha256,retrieved_at FROM detail ORDER BY kind,id"
    source=con.execute(query) if family else con.execute(query+" LIMIT ? OFFSET ?",(size,start))
    selected=0
    for kind,i,v,scope,raw,sha,retrieved in source:
        if family:
            if classify(kind,json.loads(raw))!=family:continue
            if selected<start:
                selected+=1;continue
            if selected>=start+size:break
            selected+=1
        n=normalize(kind,i,v,scope,raw,sha,retrieved)
        if n is None:excluded+=1;continue
        rows.append({"normalized":n,"raw":raw})
    manifest=encode({"schema":VERSION,"archive_run":ARCHIVE_RUN,"start":start,"size":size,"family":family,"items":[{k:r["normalized"][k] for k in ("document_kind","external_id","sha256")} for r in rows]})
    report={"manifest_sha256":digest(manifest),"start":start,"size":size,"family":family,"included":len(rows),"excluded_bike":excluded,"families":{},"sent":0,"publication_allowed":False}
    for r in rows:
        k=r["normalized"]["family"];report["families"][k]=report["families"].get(k,0)+1
    out.parent.mkdir(parents=True,exist_ok=True)
    def save():out.write_text(encode(report)+"\n")
    save()
    if not send:print(encode(report));return
    if not rows:return
    result=request("begin",manifest);report["batch_id"]=result["batch"];save()
    # Bounded batches of documents. A failed transfer can be rerun with the
    # same slice/manifest: database item IDs and storage objects are idempotent.
    for offset in range(0,len(rows),5):
        chunk=rows[offset:offset+5]
        for attempt in range(3):
            try:
                result=request("ingest",manifest,chunk)
                if result.get("batch")!=report["batch_id"] or result.get("count")!=len(chunk):raise ValueError("receiver result mismatch")
                break
            except (TimeoutError,urllib.error.URLError):
                if attempt==2:raise
                time.sleep(2**attempt)
        report["sent"]+=len(chunk);save()
    result=request("seal",manifest)
    if result.get("count")!=len(rows) or result.get("state")!="sealed":raise ValueError("batch seal mismatch")
    report["sealed"]=True;save();print(encode(report))
def self_test():
    raw=encode({"document_id":1,"activities":["skitouring"],"locales":[{"lang":"fr","title":"Titre","description":"Texte"},{"lang":"it","title":"Titolo"}],"license":{"id":"CC-BY-SA-3.0"},"geometry":{}})
    n=normalize("routes",1,1,"italy_reference_point",raw,digest(raw),"2026-12-10T00:00:00Z")
    assert n["family"]=="ski_tour" and n["italian_title"]=="Titolo" and n["languages"]["description"]["status"]=="translation_pending"
    assert "description" not in n["facts"]
    print("C2C source transport self-test passed")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--db",type=pathlib.Path);p.add_argument("--start",type=int,default=0);p.add_argument("--size",type=int,default=500);p.add_argument("--family",choices=("ski_tour","alpine_route","itinerary","ferrata","summit","pass","lake","refuge","bivouac","climbing_crag","climbing_route_review","gym","alpine_or_sport_review","ski_alpine_mixed_review","mixed_route_review","route_review","waypoint_review"));p.add_argument("--out",type=pathlib.Path,default=pathlib.Path("build/c2c-transfer/report.json"));p.add_argument("--send",action="store_true");p.add_argument("--self-test",action="store_true");a=p.parse_args()
    if a.self_test:self_test()
    elif a.start<0 or not 1<=a.size<=6000:raise ValueError("batch bounds")
    else:run(a.db,a.start,a.size,a.out,a.send,a.family)
