import argparse
import json
from pathlib import Path
import math
import sqlite3

from shapely.geometry import LineString, Point
from shapely.ops import transform
from pyproj import CRS, Transformer

from stage_trail_region_network_g0_v1 import DEGREES, archive_members, load_regions

def check(db, polygon, package, lng, lat, radius):
    # Independent metric projection for this offline parity proof. The app
    # will still use its existing geographic radius matcher.
    local=CRS.from_proj4(f"+proj=aeqd +lat_0={lat} +lon_0={lng} +datum=WGS84 +units=m")
    project=Transformer.from_crs(4326,local,always_xy=True).transform
    within=lambda p:any(transform(project,LineString(s)).distance(Point(0,0))<=radius for s in p)
    dy=radius/110000
    dx=dy/math.cos(math.radians(lat+dy))
    files=[]
    actual=set()
    expected=set()
    manifest=json.loads((package/"manifest.json").read_text())
    bytes_=0
    for x in range(math.floor((lng-dx)/DEGREES),math.floor((lng+dx)/DEGREES)+1):
        for y in range(math.floor((lat-dy)/DEGREES),math.floor((lat+dy)/DEGREES)+1):
            entry=manifest["cells"].get(f"{x}:{y}",{})
            if not entry.get("file"):continue
            files.append(entry["file"])
            bytes_+=entry["gzipBytes"]
            for _,ids,lines in json.loads((package/entry["file"]).read_text()):
                if within(lines):actual.update(ids)
    for _,ids,lines in archive_members(db,polygon):
        if within(lines):expected.update(ids)
    if actual!=expected:raise AssertionError((sorted(expected-actual),sorted(actual-expected)))
    return { "matches":len(actual), "cellFiles":len(files), "cellBytesGzip":bytes_ }

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("archive",type=Path);p.add_argument("shp",type=Path);p.add_argument("package",type=Path)
    a=p.parse_args()
    idx=load_regions(a.shp)
    polygon=idx.polygons[12]
    with sqlite3.connect(a.archive.resolve().as_uri()+"?mode=ro&immutable=1",uri=True) as db:
        for label,lng,lat in (("Gran Sasso",13.559,42.442),("Maiella",14.178,42.114),("Pescasseroli",13.788,41.809),("fuori regione",12.49,41.89)):
            print(label,check(db,polygon,a.package,lng,lat,3000),flush=True)
