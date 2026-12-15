import hashlib,json,pathlib,sqlite3,sys
from c2c_verified_route_projection import project,verify_gpx,to_gpx
db=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2])
m=json.loads(pathlib.Path("data/camptocamp/route-source-projection-manifest-v1.json").read_text())
if len(sys.argv)>3:
    extra=json.loads(pathlib.Path(sys.argv[3]).read_text())
    assert extra["schema"]=="cimabecco.c2c-itinerary-shadow-manifest.v1" and len(extra["entries"])==153
    m["entries"]+=extra["entries"]
assert len({e["external_id"] for e in m["entries"]})==len(m["entries"])
con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
rows=[]
for e in m["entries"]:
    row=con.execute("SELECT payload_json,sha256,scope FROM detail WHERE kind='routes' AND id=?",(int(e["external_id"]),)).fetchone()
    if not row or row[1]!=e["content_sha256"] or row[2]!=e["scope"]:raise ValueError("archive mismatch")
    raw=row[0].encode("utf-8");p=project(raw,e);verify_gpx(p,to_gpx(p));d=json.loads(raw)
    facts={k:d[k] for k in ("activities","durations","orientations","route_length","elevation_min","elevation_max","height_diff_up","height_diff_down","global_rating","hiking_rating","ski_rating","ski_exposition","equipment_rating","engagement_rating","rock_free_rating","rock_required_rating","ice_rating","mixed_rating") if k in d}
    rows.append({"projection":p,"facts":facts,"pilot":e.get("pilot",False)})
assert len(rows)==(551 if len(sys.argv)>3 else 398)
out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(rows,ensure_ascii=False,separators=(",",":")))
