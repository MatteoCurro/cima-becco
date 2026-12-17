#!/usr/bin/env python3
"""Read only source metadata and geometry witnesses. Never generate or publish a track."""
import argparse, collections, gzip, json, pathlib
from audit_route_catalog_macro1 import geo, flags

def run(repo,out):
    paths=sorted((repo/"public/data/routes-tiles").glob("*.json"))+sorted((repo/"data/osm2cai").glob("new-routes-bulk-*-part-*.json.gz"))
    paths += [p for p in (repo/"public/data/routes.json",repo/"data/osm2cai/new-routes-v1.json",repo/"data/osm2cai/new-routes-v2.json.gz") if p.is_file()]
    rows={}
    for p in paths:
        d=json.loads(gzip.open(p,"rt",encoding="utf-8").read() if p.suffix==".gz" else p.read_text(encoding="utf-8"))
        for r in d.get("routes",[]) if isinstance(d,dict) else d:
            slug=r.get("slug")
            if not slug: continue
            parts=r.get("segments") or ([r.get("coordinates")] if r.get("coordinates") else [])
            g=geo(parts); h=g.get("geometry_sha256")
            v={"slug":slug,"source_file":str(p.relative_to(repo)),"geometry_sha256":h,"country":r.get("country"),"source_url":r.get("sourceUrl"),"licence":r.get("licence"),"source_updated_at":r.get("sourceUpdatedAt"),"official_description_url":r.get("officialDescriptionUrl"),"operator":r.get("operator"),"activity":r.get("activity"),"ref":r.get("caiRef") or r.get("trailRef")}
            if h:
                v["start"]=parts[0][0][:2];v["end"]=parts[-1][-1][:2]
                f=flags(r.get("name"));tech=slug.startswith("osm-ferrata-") or r.get("activity")=="ferrata" or f["ferrata_word"] or f["equipped_word"] or str(r.get("caiDifficulty") or "").startswith("EEA")
                # Original XY samples of technical candidates only, for point-to-line comparison.
                if tech:v["technical_xy"]=[[x[:2] for x in part] for part in parts]
            if slug not in rows:rows[slug]=v
            else:
                prev=rows[slug]
                if prev.get("geometry_sha256")!=h:prev["conflicting_geometry"]=True
    if not rows: raise ValueError("empty catalogue")
    out.mkdir(parents=True,exist_ok=True)
    with (out/"route-locations.jsonl").open("w") as f:
        for _,r in sorted(rows.items()):f.write(json.dumps(r,separators=(",",":"),ensure_ascii=False)+"\n")
    print(json.dumps({"identifiers":len(rows),"conflicts":sum(bool(v.get("conflicting_geometry")) for v in rows.values()),"technical_samples":sum("technical_xy" in v for v in rows.values())}))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--repo",type=pathlib.Path,required=True);p.add_argument("--out",type=pathlib.Path,required=True);a=p.parse_args();run(a.repo,a.out)
