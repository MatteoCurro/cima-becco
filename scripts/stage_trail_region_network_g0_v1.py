#!/usr/bin/env python3
"""Stage OSM hiking member fragments for one ISTAT region, never for production."""
import argparse
from collections import defaultdict
from contextlib import closing
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import sqlite3
import zlib

from shapely.geometry import LineString, box
from shapely.prepared import prep

from audit_trail_archive_graph_g0_v1 import intersects_box
from audit_trail_region_coverage_g0_v1 import load_regions

DEGREES=0.125

def encode(payload):
    return json.dumps(payload,ensure_ascii=False,separators=(",",":"),sort_keys=True).encode()

def parts(shape):
    if shape.geom_type=="LineString":
        if shape.length>0:yield list(shape.coords)
    elif shape.geom_type in ("MultiLineString","GeometryCollection"):
        for member in shape.geoms:yield from parts(member)

def candidate_cells(a,b):
    for x in range(math.floor(min(a[0],b[0])/DEGREES),math.floor(max(a[0],b[0])/DEGREES)+1):
        for y in range(math.floor(min(a[1],b[1])/DEGREES),math.floor(max(a[1],b[1])/DEGREES)+1):
            bounds=(y*DEGREES,x*DEGREES,(y+1)*DEGREES,(x+1)*DEGREES)
            if intersects_box(a,b,bounds):yield (x,y)

def local_fragments(lines):
    collected=defaultdict(list)
    for line in lines:
        current={}
        for i,(a,b) in enumerate(zip(line,line[1:])):
            if a==b:continue
            for key in candidate_cells(a,b):
                previous=current.get(key)
                if previous is not None and previous[0]==i-1:
                    frag=previous[1]
                    frag.append(b)
                else:
                    frag=[a,b]
                    collected[key].append(frag)
                current[key]=(i,frag)
    return collected

def archive_members(db, polygon):
    w,s,e,n=polygon.bounds
    rows=db.execute("""
        SELECT o.osm_id,o.geometry_zlib,group_concat(DISTINCT r.osm_id)
        FROM object_rtree spatial CROSS JOIN objects o ON o.rowid=spatial.id
        CROSS JOIN relation_members m ON m.member_kind='w' AND m.member_osm_id=o.osm_id
        CROSS JOIN objects r ON r.kind='relation' AND r.osm_id=m.relation_osm_id
        WHERE spatial.minlon<=? AND spatial.maxlon>=? AND spatial.minlat<=? AND spatial.maxlat>=?
            AND o.kind='way' AND o.geometry_complete=1 AND r.primary_category='hiking_route_relation'
        GROUP BY o.osm_id ORDER BY o.osm_id
    """,(e,w,n,s))
    within=prep(polygon)
    for ident,geometry,relation_ids in rows:
        line=LineString(json.loads(zlib.decompress(geometry)))
        if not within.intersects(line):continue
        region_parts=list(parts(line if within.covers(line) else polygon.intersection(line)))
        if region_parts:yield ident,sorted(map(int,relation_ids.split(","))),region_parts

def build(db, regions, region_code, target):
    region_pos=next((i for i,(k,_) in enumerate(regions.names) if k==region_code),None)
    if region_pos is None:raise ValueError("Invalid ISTAT region")
    name=regions.names[region_pos][1]
    region=regions.polygons[region_pos]
    meta={k:json.loads(v) for k,v in db.execute("SELECT key,value FROM metadata")}
    if meta.get("schema")!="cimabecco.osm-national-source-index.g0.v1" or meta.get("stage")!="G0" or meta.get("publishable") is not False:
        raise ValueError("Expected national G0")
    cells=defaultdict(list)
    relation_ids=set()
    way_count=0
    for way,ids,segments in archive_members(db,region):
        way_count+=1
        relation_ids.update(ids)
        for key,fragments in local_fragments(segments).items():
            cells[key].append([way,ids,fragments])
    if not relation_ids:raise ValueError("No line evidence to stage")
    target.mkdir()
    manifest={
        "version":1,"dataset":"osm-region-network-g0","regionCode":region_code,"region":name,
        "degrees":DEGREES,"archiveSnapshot":meta["sourceSnapshot"],"sourcePbfSha256":meta["sourcePbfSha256"],
        "regionBoundary":"ISTAT generalizzati 2026-01-01","quality":"G0","isPublished":False,
        "startAccessVerified":False,"licence":"ODbL-1.0","attribution":"© OpenStreetMap contributors; extract Geofabrik",
        "cells":{},
    }
    w,s,e,n=region.bounds
    sizes=[]
    for x in range(math.floor(w/DEGREES),math.floor(e/DEGREES)+1):
        for y in range(math.floor(s/DEGREES),math.floor(n/DEGREES)+1):
            key=(x,y)
            square=box(x*DEGREES,y*DEGREES,(x+1)*DEGREES,(y+1)*DEGREES)
            portion=region.intersection(square)
            if portion.area<=0 and key not in cells:continue
            entry={"scope":"interior" if region.covers(square) else "boundary","file":None}
            if key in cells:
                payload=encode(cells[key])
                filename=f"network-{x}_{y}-{sha256(payload).hexdigest()[:12]}.json"
                (target/filename).write_bytes(payload)
                size=len(gzip.compress(payload,mtime=0))
                entry.update(file=filename,gzipBytes=size)
                sizes.append(size)
            manifest["cells"][f"{x}:{y}"]=entry
    manifest_bytes=encode(manifest)
    (target/"manifest.json").write_bytes(manifest_bytes)
    return dict(region=name,relationIds=len(relation_ids),memberWays=way_count,
                indexedCells=len(sizes),emptyCells=len(manifest["cells"])-len(sizes),
                boundaryCells=sum(v["scope"]=="boundary" for v in manifest["cells"].values()),
                manifestGzip=len(gzip.compress(manifest_bytes,mtime=0)),cellsGzip=sum(sizes),maxCellGzip=max(sizes))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive",type=Path)
    parser.add_argument("istat_regions_shp",type=Path)
    parser.add_argument("region_code",type=int)
    parser.add_argument("new_output_dir",type=Path)
    args=parser.parse_args()
    output=args.new_output_dir.resolve()
    # Do not place staging artifacts under an application's public assets.
    if "public" in output.parts:parser.error("choose a new non-public staging folder")
    regions=load_regions(args.istat_regions_shp)
    with closing(sqlite3.connect(args.archive.resolve().as_uri()+"?mode=ro&immutable=1",uri=True)) as db:
        print(json.dumps(build(db,regions,args.region_code,output),ensure_ascii=False,sort_keys=True))

if __name__=="__main__":main()
