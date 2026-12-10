#!/usr/bin/env python3
"""Compare every archived C2C summit with the full legacy map and G2 canonical catalog.
The result is an actionable reconciliation manifest, not a publication operation.
No provider requests, no raw source texts or credentials in the report.
"""
import argparse, collections, hashlib, json, math, pathlib, re, sqlite3, unicodedata
from import_c2c_canonical_batches import normalize, encode
from plan_c2c_canonical_import import classify

BASELINE="0c5d5dc5394c4e66c938abda91e2bd58331289cc"
SOURCE_BATCH="37ec5c6c-84c0-4ccf-b282-e6d804aa7041"
def norm(v):
    return "".join(ch for ch in unicodedata.normalize("NFKD",v or "").casefold() if ch.isalnum())
def names(v):
    if not isinstance(v,str):return set()
    return {norm(x) for x in [v,*re.split(r"\s+[–—-]\s+|\s*/\s*",v)] if norm(x)}
def meters(a,b):
    return 111195*math.hypot(a["lat"]-b["lat"],(a["lon"]-b["lon"])*math.cos(math.radians(a["lat"])))
def finite_elevation(x):
    return type(x) in (float,int) and math.isfinite(x) and 0<x<5000
def distance_altitude_match(c,e,d):
    return bool(c["names"] & e["names"]) and d<=100 and finite_elevation(c["elev"]) and finite_elevation(e["elev"]) and abs(c["elev"]-e["elev"])<=10
def load_catalog(root):
    data=root/"public/data"
    idx=json.loads((data/"peaks/index.json").read_text())
    legacy=[]
    for cell,count in idx["cells"].items():
        rows=json.loads((data/"peaks"/(cell+".json")).read_text())
        if len(rows)!=count:raise ValueError("legacy tile count")
        for id,name,lat,lon,elev,flag,country,kind in rows:
            legacy.append(dict(group="legacy",id=str(id),names=names(name),lat=lat,lon=lon,elev=elev,country=country,kind=kind))
    if len(legacy)!=24518 or len({x["id"] for x in legacy})!=24518:raise ValueError("legacy catalog incomplete")
    canonical=[]
    for row in json.loads((data/"atlas/summits-v1.json").read_text())["entities"]:
        p=row["geo"]["point"]; ns=names(row["name"])
        for x in row.get("localNames",[]):ns|=names(x.get("value"))
        canonical.append(dict(group="canonical",id=row["id"],geonames=str(row["sourceIds"]["geonames"]),names=ns,lat=p["lat"],lon=p["lng"],elev=row.get("facts",{}).get("elevationM",{}).get("value")))
    if len(canonical)!=86:raise ValueError("canonical baseline differs")
    return legacy,canonical
def load_source(db):
    con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("PRAGMA quick_check").fetchone()[0]!="ok":raise ValueError("archive integrity")
    out=[]
    for kind,i,v,scope,raw,sha,retrieved in con.execute("SELECT kind,id,version,scope,payload_json,sha256,retrieved_at FROM detail WHERE kind='waypoints' ORDER BY id"):
        d=json.loads(raw)
        if classify(kind,d)!="summit":continue
        n=normalize(kind,i,v,scope,raw,sha,retrieved)
        ns=names(n["italian_title"])
        for locale in d.get("locales",[]):
            ns|=names(locale.get("title"))
        out.append(dict(group="source",id=str(i),sha256=sha,scope=scope,title=n["italian_title"],names=ns,lat=n["latitude"],lon=n["longitude"],elev=n["facts"].get("elevation")))
    if len(out)!=5074 or len({c["id"] for c in out})!=5074:raise ValueError("source catalog incomplete")
    return out
def crosswalk(legacy,canonical,source):
    grid=collections.defaultdict(list)
    for x in legacy+canonical+source:
        if x["lat"] is not None and x["lon"] is not None:grid[(math.floor(x["lat"]*100),math.floor(x["lon"]*100))].append(x)
    rows=[]
    for c in source:
        r=dict(external_id=c["id"],sha256=c["sha256"])
        if c["lat"] is None or c["lon"] is None:r["decision"]="coordinate_review";rows.append(r);continue
        a,b=math.floor(c["lat"]*100),math.floor(c["lon"]*100)
        near=[]
        for i in range(-16,17):
            for j in range(-24,25):
                for x in grid.get((a+i,b+j),[]):
                    if x is c:continue
                    d=meters(c,x)
                    if d<=15000:near.append((x,d))
        old=[(x,d) for x,d in near if x["group"]!="source"]
        peers=[(x,d) for x,d in near if x["group"]=="source"]
        nearest_old=min((d for x,d in old),default=15000)
        nearest_peer=min((d for x,d in peers),default=15000)
        same_old=[(x,d) for x,d in old if c["names"]&x["names"]]
        same_peer=[(x,d) for x,d in peers if c["names"]&x["names"]]
        cm=[(x,d) for x,d in old if x["group"]=="canonical" and distance_altitude_match(c,x,d)]
        lm=[(x,d) for x,d in old if x["group"]=="legacy" and distance_altitude_match(c,x,d)]
        r.update(nearest_catalog_m=round(nearest_old),nearest_source_m=round(nearest_peer))
        if c["scope"]!="italy_reference_point":r["decision"]="territorial_review"
        elif not c["title"]:r["decision"]="translation_pending"
        elif not finite_elevation(c["elev"]):r["decision"]="elevation_review"
        elif len(cm)==1:
            r.update(decision="canonical_match_candidate",canonical_atlas_id=cm[0][0]["id"],distance_m=round(cm[0][1]),elevation_delta_m=abs(c["elev"]-cm[0][0]["elev"]))
        elif len(cm)>1:r["decision"]="existing_catalog_review"
        elif len(lm)==1 and nearest_peer>=250 and not any(x["group"]=="canonical" and d<=1000 for x,d in old):
            r.update(decision="legacy_match_candidate",geonames_id=lm[0][0]["id"],distance_m=round(lm[0][1]),elevation_delta_m=abs(c["elev"]-lm[0][0]["elev"]))
        elif nearest_old<1000 or same_old:r["decision"]="existing_catalog_review"
        elif nearest_peer<250 or same_peer:r["decision"]="source_duplicate_review"
        else:r["decision"]="new_candidate"
        rows.append(r)
    # A match has to be unique in both directions. Never select one of several
    # source documents solely by nearest distance.
    for field in ("canonical_atlas_id","geonames_id"):
        counts=collections.Counter(r[field] for r in rows if field in r)
        for r in rows:
            if field in r and counts[r[field]]>1:r["decision"]="source_duplicate_review"
    return rows
def main():
    p=argparse.ArgumentParser();p.add_argument("--db",type=pathlib.Path,required=True);p.add_argument("--root",type=pathlib.Path,default=pathlib.Path("."));p.add_argument("--out",type=pathlib.Path,required=True);a=p.parse_args()
    legacy,canonical,source=load_catalog(a.root)+ (load_source(a.db),)
    rows=crosswalk(legacy,canonical,source)
    report=dict(schema="c2c-summit-crosswalk-v1",baseline=BASELINE,source_batch=SOURCE_BATCH,legacy=len(legacy),canonical=len(canonical),source=len(source),counts=dict(collections.Counter(r["decision"] for r in rows)),rows=rows)
    a.out.mkdir(parents=True,exist_ok=True)
    manifest=encode(report);(a.out/"crosswalk.json").write_text(manifest)
    summary={k:v for k,v in report.items() if k!="rows"};summary["manifest_sha256"]=hashlib.sha256(manifest.encode()).hexdigest()
    (a.out/"summary.json").write_text(encode(summary));print(encode(summary))
if __name__=="__main__":main()
