#!/usr/bin/env python3
"""Read-only local adapter: national SQLite G0 archive -> existing trail graph. Never publishes."""
import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import zlib

from import_trail_network_v1 import build_graph, parse_way, validate_bbox

CATEGORIES=("trail_physical_candidate", "ferrata_physical_candidate", "route_member_way")
RELATIONS=("hiking_route_relation", "ferrata_route_relation")

def intersects_box(a, b, bbox):
    """Segment vs bbox, including exact boundary; rejects bbox-only overlap."""
    s,w,n,e=bbox
    lo,hi=0.0,1.0
    for start,end,amin,amax in ((a[0],b[0],w,e),(a[1],b[1],s,n)):
        delta=end-start
        if not delta:
            if not amin<=start<=amax:return False
            continue
        t1,t2=(amin-start)/delta,(amax-start)/delta
        lo=max(lo,min(t1,t2))
        hi=min(hi,max(t1,t2))
        if lo>hi:return False
    return True

def read_archive(db, bbox, limit=4000):
    validate_bbox(bbox)
    if not 1<=limit<=10000:raise ValueError("Invalid bounded way limit")
    south,west,north,east=bbox
    meta={k:json.loads(v) for k,v in db.execute("SELECT key,value FROM metadata")}
    if meta.get("schema")!="cimabecco.osm-national-source-index.g0.v1" or meta.get("stage")!="G0" or meta.get("publishable") is not False:
        raise ValueError("Not the G0 archive")
    rows=db.execute("""
        SELECT o.osm_id,o.categories_json,o.tags_json,o.source_updated_at,
                 o.geometry_zlib,o.osm_node_ids_zlib
        FROM object_rtree r CROSS JOIN objects o ON o.rowid=r.id
        WHERE r.minlon<=? AND r.maxlon>=? AND r.minlat<=? AND r.maxlat>=?
            AND o.kind='way' AND o.geometry_complete=1
        ORDER BY o.osm_id
    """,(east,west,north,south))
    ways=[]
    for ident,categories,tags,stamp,geometry,nodes in rows:
        if not set(json.loads(categories)).intersection(CATEGORIES):continue
        if not geometry or not nodes:raise ValueError("Complete way without original geometry and nodes")
        geom=json.loads(zlib.decompress(geometry))
        if not any(intersects_box(a,b,bbox) for a,b in zip(geom,geom[1:])):continue
        row=dict(type="way",id=ident,tags=json.loads(tags),timestamp=stamp,
                 nodes=json.loads(zlib.decompress(nodes)),
                 geometry=[dict(lon=lon,lat=lat) for lon,lat in geom])
        if not parse_way(row):continue
        ways.append(row)
        if len(ways)>limit:raise ValueError("Too many ways in sample; narrow the box instead of truncating")
    # Relations are selected via actual source members, not a projected centroid.
    related=set()
    for row in ways:
        related.update(r[0] for r in db.execute("""
            SELECT DISTINCT m.relation_osm_id FROM relation_members m
            JOIN objects o ON o.kind='relation' AND o.osm_id=m.relation_osm_id
            WHERE m.member_kind='w' AND m.member_osm_id=? AND o.primary_category IN (?,?)
        """,(row["id"],*RELATIONS)))
    rels=[]
    types={"n":"node","w":"way","r":"relation"}
    for rid in sorted(related):
        tags,stamp=db.execute("SELECT tags_json,source_updated_at FROM objects WHERE kind='relation' AND osm_id=?",(rid,)).fetchone()
        members=[dict(type=types.get(kind,kind),ref=ref,role=role) for kind,ref,role in db.execute(
            "SELECT member_kind,member_osm_id,role FROM relation_members WHERE relation_osm_id=? ORDER BY ordinal",(rid,))]
        rels.append(dict(type="relation",id=rid,tags=json.loads(tags),timestamp=stamp,members=members))
    return meta,{"elements":ways+rels}

def make_audit(graph):
    # Explicit inter-way junctions are evidence of mapped topology, not actual access.
    owners=defaultdict(set)
    for edge in graph["segments"]:
        for node in edge["osmNodeIds"]:owners[node].add(edge["sourceIds"]["osmWay"])
    witness=next(((node,sorted(ways)) for node,ways in sorted(owners.items()) if len(ways)>1),None)
    return dict(bbox=graph["bbox"],counts=graph["counts"],sourceSnapshotSha256=graph["sourceSnapshotSha256"],
                sharedNodeWitness=witness,isPublished=False,seoIndexable=False,accessVerified=False)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive",type=Path)
    parser.add_argument("--bbox",nargs=4,type=float,required=True,metavar=("S","W","N","E"))
    args=parser.parse_args()
    with closing(sqlite3.connect(args.archive.resolve().as_uri()+"?mode=ro&immutable=1",uri=True)) as db:
        meta,source=read_archive(db,args.bbox)
    audit=make_audit(build_graph(source,bbox=args.bbox,max_ways=4000))
    audit["archiveSnapshot"]=meta.get("sourceSnapshot")
    print(json.dumps(audit,ensure_ascii=False,sort_keys=True))

if __name__=="__main__":main()
