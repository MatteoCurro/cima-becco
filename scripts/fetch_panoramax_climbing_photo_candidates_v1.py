#!/usr/bin/env python3
"""Find Panoramax STAC image metadata near 60 existing G1 crag points.

The federated API is public. No image is downloaded; distance + view:azimuth
are suggestions only, NOT proof that a picture depicts a wall.
"""
from __future__ import annotations
import argparse
import json
import math
from pathlib import Path
import time
from urllib.error import HTTPError,URLError
from urllib.parse import urlencode
from urllib.request import Request,urlopen

API="https://api.panoramax.xyz/api/search"
SCHEMA="cimabecco.photo-candidates-source.v1"
PILOT="cimabecco.climbing-photo-engine-pilot-g0.v1"
UA="CimaBeccoPhotoPilot/1.0 (https://www.cimabecco.it; provenance metadata audit)"
MAX_RESPONSE=3_000_000


def bbox(lat:float,lon:float,radius_m:float)->list[float]:
    if not (35<=lat<=49 and 5<=lon<=20 and 100<=radius_m<=3000):
        raise ValueError("Outside allowed photo pilot")
    dlat=radius_m/111200
    dlon=radius_m/(111200*max(.3,math.cos(math.radians(lat))))
    return [round(lon-dlon,6),round(lat-dlat,6),
            round(lon+dlon,6),round(lat+dlat,6)]


def parse_items(payload:object,limit:int=15)->list[dict]:
    if not isinstance(payload,dict) or not isinstance(payload.get("features"),list):
        raise ValueError("Unexpected Panoramax STAC response")
    found=[]
    for item in payload["features"][:max(0,min(limit,30))]:
        if not isinstance(item,dict) or not isinstance(item.get("id"),str) or not item["id"]:
            continue
        geo=item.get("geometry")
        if not isinstance(geo,dict) or geo.get("type")!="Point":
            continue
        coords=geo.get("coordinates")
        if not isinstance(coords,list) or len(coords)<2:continue
        try:lon,lat=float(coords[0]),float(coords[1])
        except (TypeError,ValueError):continue
        if not (35<=lat<=49 and 5<=lon<=20):continue
        props=item.get("properties") or {}
        if not isinstance(props,dict):props={}
        raw={
            "id":item["id"],
            "geometry":{"type":"Point","coordinates":[lon,lat]},
            "properties":{
                "view:azimuth":props.get("view:azimuth"),
                "datetime":props.get("datetime"),
                "license":item.get("license") or props.get("license"),
            },
            "links":[x for x in item.get("links",[]) if isinstance(x,dict)
                     and x.get("rel") in ("self","license") and
                     isinstance(x.get("href"),str) and
                     x["href"].startswith("https://")],
            "rightsVerified":False,
            "publicationAllowed":False,
            "assetKind":"source-metadata-only",
        }
        if not any(x["rel"]=="self" for x in raw["links"]):continue
        found.append({"provider":"panoramax","raw":raw})
    return found


def request_json(url):
    req=Request(url,headers={"User-Agent":UA,"Accept":"application/geo+json,application/json"})
    with urlopen(req,timeout=16) as response:
        if response.status!=200:raise ValueError("Panoramax returned non-200")
        raw=response.read(MAX_RESPONSE+1)
    if len(raw)>MAX_RESPONSE:raise ValueError("Panoramax response too large")
    return json.loads(raw)


def fetch_at(lat,lon,radius_m=1000,limit=12):
    if not 1<=limit<=30:raise ValueError("Too many requested photos")
    params={"bbox":",".join(map(str,bbox(lat,lon,radius_m))),"limit":limit}
    return parse_items(request_json(API+"?"+urlencode(params)),limit=limit)


def gather(pilot,max_sites=60,radius_m=1000,limit=12,pace_seconds=.25):
    if pilot.get("schema")!=PILOT or pilot.get("approvedForPublic") is not False:
        raise ValueError("Need previous nonpublishing curated crag pilot")
    if not 1<=max_sites<=60:raise ValueError("Invalid pilot size")
    found={}
    errors=[]
    by_crag={}
    for site in pilot["sites"][:max_sites]:
        point=site.get("point") or {}
        site_id=site["siteId"]
        try:
            new=fetch_at(float(point["lat"]),float(point["lon"]),radius_m,limit)
            by_crag[site_id]=len(new)
            for item in new:
                found.setdefault(item["raw"]["id"],item)
        except (HTTPError,URLError,TimeoutError,OSError,ValueError,KeyError) as error:
            errors.append({"siteId":site_id,"code":type(error).__name__})
        if pace_seconds:time.sleep(pace_seconds)
    return {"schema":SCHEMA,"qualityGate":"G0","approvedForPublic":False,
            "source":"Panoramax federated STAC API (metadata only)",
            "siteQueries":min(max_sites,len(pilot["sites"])),
            "candidatePhotoCount":len(found),"siteCandidateCounts":by_crag,
            "errors":errors,"photos":list(found.values())}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pilot",type=Path,default=Path("build/climbing-photo/pilot-60.json"))
    p.add_argument("--output",type=Path,default=Path("build/climbing-photo/panoramax-candidates-g0.json"))
    p.add_argument("--max-sites",type=int,default=60)
    p.add_argument("--radius",type=int,default=1000)
    p.add_argument("--limit",type=int,default=12)
    args=p.parse_args()
    pilot=json.loads(args.pilot.read_text(encoding="utf-8"))
    output=gather(pilot,max_sites=args.max_sites,radius_m=args.radius,limit=args.limit)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:output[k] for k in ("siteQueries","candidatePhotoCount","siteCandidateCounts")},sort_keys=True))
    if output["siteQueries"] and len(output["errors"])==output["siteQueries"]:
        raise RuntimeError("All Panoramax queries failed")


if __name__=="__main__":
    main()
