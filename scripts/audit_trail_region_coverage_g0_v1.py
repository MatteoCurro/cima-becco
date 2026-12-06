#!/usr/bin/env python3
"""Compare OSM hiking relations by actual regional line intersections. Offline audit only."""
import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import re
import sqlite3
import zlib

import shapefile
from pyproj import CRS, Transformer
from shapely.geometry import LineString, shape
from shapely.ops import transform
from shapely.prepared import prep
from shapely.strtree import STRtree

class RegionIndex:
    def __init__(self, names, polygons):
        self.names=names
        self.polygons=polygons
        self.prepared=[prep(poly) for poly in polygons]
        self.tree=STRtree(polygons)

    def places(self, coordinates):
        if len(coordinates)<2:return set()
        line=LineString([p[:2] for p in coordinates])
        hits=set()
        for index in self.tree.query(line):
            p=self.prepared[index]
            # Do not count tangency at one point or a box-only overlap.
            if (p.covers(line) and line.length>0) or (p.intersects(line) and self.polygons[index].intersection(line).length>0):
                hits.add(self.names[index][0])
        return hits

def load_regions(shp):
    source=CRS.from_wkt(shp.with_suffix(".prj").read_text())
    project=Transformer.from_crs(source,4326,always_xy=True).transform
    records=[]
    with shapefile.Reader(str(shp),encoding="utf-8") as regions:
        for record in regions.iterShapeRecords():
            attrs=record.record.as_dict()
            geom=transform(project,shape(record.shape.__geo_interface__))
            if not geom.is_valid or geom.is_empty:raise ValueError("Invalid ISTAT region")
            code=int(attrs["COD_REG"])
            records.append(((code,attrs["DEN_REG"]),geom))
    records.sort(key=lambda item:item[0][0])
    if [m[0][0] for m in records]!=list(range(1,21)):raise ValueError("Expected 20 regions with unique ISTAT codes")
    return RegionIndex([m for m,g in records],[g for m,g in records])

def archive_counts(db, index):
    membership=db.execute("""
        SELECT m.member_osm_id,group_concat(DISTINCT m.relation_osm_id)
        FROM objects o CROSS JOIN relation_members m ON m.relation_osm_id=o.osm_id
        WHERE o.kind='relation' AND o.primary_category='hiking_route_relation' AND m.member_kind='w'
        GROUP BY m.member_osm_id
    """)
    result=defaultdict(set)
    for way, ids in membership:
        row=db.execute("SELECT geometry_zlib FROM objects WHERE kind='way' AND osm_id=? AND geometry_complete=1",(way,)).fetchone()
        if row is None or row[0] is None:continue
        regions=index.places(json.loads(zlib.decompress(row[0])))
        if not regions:continue
        ids=[int(x) for x in ids.split(",")]
        for region in regions:result[region].update(ids)
    return result

def legacy_counts(data,index):
    manifest=json.loads((data/"routes-manifest.json").read_text())
    known=re.compile(r"^osm-(?:hiking|foot)-(\d+)$")
    result=defaultdict(set)
    # File paths must remain under the known input folder and come from its tile manifest.
    names=sorted({f for tile in manifest["tiles"] for f in tile["files"]})
    for name in names:
        if not re.fullmatch(r"routes-tiles/[a-z\d_]+\.json",name):raise ValueError("Invalid tile filename")
        for route in json.loads((data/name).read_text())["routes"]:
            ident=known.fullmatch(route.get("slug",""))
            if not ident:continue
            for part in route.get("segments") or [route["coordinates"]]:
                for region in index.places(part):
                    result[region].add(int(ident[1]))
    return manifest,result

def compare(regions, archive, legacy):
    return [dict(code=code,region=name,archiveMappedRelations=len(archive.get(code,set())),
             legacyMappedRelations=len(legacy.get(code,set())),
             commonOsmIds=len(archive.get(code,set()) & legacy.get(code,set())))
            for code,name in regions.names]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive",type=Path)
    parser.add_argument("istat_regions_shp",type=Path)
    parser.add_argument("legacy_data_dir",type=Path)
    args=parser.parse_args()
    idx=load_regions(args.istat_regions_shp)
    with closing(sqlite3.connect(args.archive.resolve().as_uri()+"?mode=ro&immutable=1",uri=True)) as db:
        meta={k:json.loads(v) for k,v in db.execute("SELECT key,value FROM metadata")}
        if meta.get("stage")!="G0" or meta.get("publishable") is not False:raise ValueError("Expected national G0")
        a=archive_counts(db,idx)
    manifest,b=legacy_counts(args.legacy_data_dir,idx)
    rows=compare(idx,a,b)
    print(json.dumps(dict(archiveSnapshot=meta["sourceSnapshot"],regions=rows,
          note="Source-only counts of intersected relations; not validated routes or operational coverage. A relation may contribute to more than one region.",
          legacyRecordCount=manifest.get("routeCount"),legacySnapshot=manifest.get("generatedAt")),ensure_ascii=False,indent=2))

if __name__=="__main__":main()
