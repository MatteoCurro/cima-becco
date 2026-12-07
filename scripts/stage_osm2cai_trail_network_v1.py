#!/usr/bin/env python3
"""Archive official OSM2CAI geometries as review-only network parts, never routes."""
import argparse
from collections import Counter
import gzip
import json
import math
from pathlib import Path
import re

def valid_id(value):
    return int(value) if re.fullmatch(r"[1-9][0-9]*",str(value)) else None

def plain(value,max_length=140):
    if isinstance(value,dict):
        value=value.get("it")
    if not isinstance(value,str):
        return None
    t=" ".join(value.split())
    return t if t and len(t)<=max_length and not any(ch in t for ch in "<>") else None

def number(value, lower, upper):
    if isinstance(value,bool) or not isinstance(value,(int,float,str)):
        return None
    if isinstance(value,str) and not re.fullmatch(r"-?\d+(?:\.\d+)?",value.strip()):
        return None
    try:
        n=float(value)
    except (ValueError,TypeError):
        return None
    return n if math.isfinite(n) and lower<=n<=upper else None

def network_parts(geometry):
    coordinates=geometry.get("coordinates")
    kind=geometry.get("type")
    if kind not in {"LineString","MultiLineString"} or not isinstance(coordinates,list):
        return None
    parts=[coordinates] if kind=="LineString" else coordinates
    if not parts or any(not isinstance(part,list) or len(part)<2 for part in parts):
        return None
    for part in parts:
        for point in part:
            if not isinstance(point,list) or len(point)<2 or any(isinstance(v,bool) or not isinstance(v,(int,float)) for v in point):
                return None
            if (not all(math.isfinite(v) for v in point) or not -180<=point[0]<=180 or
                not -90<=point[1]<=90):
                return None
    return parts

def itinerary_refs(value):
    if not isinstance(value,list):
        return []
    out=[]
    for row in value[:32]:
        if not isinstance(row,dict) or not valid_id(row.get("id")):
            continue
        out.append({"caiItineraryId":valid_id(row["id"]),"name":plain(row.get("name")),
                    "previousCaiRouteId":valid_id(row.get("previous")),
                    "nextCaiRouteId":valid_id(row.get("next"))})
    return out

def network_feature(feature,legacy):
    props=feature.get("properties") or {}
    cai_id=valid_id(props.get("id")); primary=valid_id(props.get("relation_id")); second=valid_id(props.get("osm_id"))
    status=valid_id(props.get("osm2cai_status")) or valid_id(props.get("sda"))
    if not cai_id or (primary and second and primary!=second) or status not in {1,2,3,4}:
        return None,"unresolved_identity"
    rid=primary or second
    parts=network_parts(feature.get("geometry") or {})
    if not parts:
        return None,"invalid_geometry"
    # Preserve separate geometry parts, never connect endpoints by proximity.
    availability=plain(props.get("issues_status"))
    as_of=plain(props.get("issues_last_update"),60)
    if not as_of or not re.match(r"[0-9]{4}-[0-9]{2}-[0-9]{2}(?:$|[T ])",as_of) or availability not in {"percorribile","non percorribile","percorribile parzialmente"}:
        availability=None
        as_of=None
    data={
      "caiId":cai_id,"osmId":rid,"atlasSlug":legacy.get(rid),"sda":status,
      "kind":"network","routingAllowed":False,"documentedRoadAccess":None,
      "name":plain(props.get("name")),"ref":plain(props.get("ref")),"rei":plain(props.get("ref_REI")),
      "startLabel":plain(props.get("from")),"endLabel":plain(props.get("to")),
      "caiItineraryRefs":itinerary_refs(props.get("itinerary")),
      "technicalCAI":plain(props.get("cai_scale")),"validationDate":plain(props.get("validation_date"),60),
      "sourceUpdatedAt":plain(props.get("updated_at"),60),
      "reported":{"distanceKm":number(props.get("distance"),0.001,1000),
          "forwardMinutes":number(props.get("duration_forward"),1,20000),
          "backwardMinutes":number(props.get("duration_backward"),1,20000),
          "gainM":number(props.get("ascent"),0,25000),"lossM":number(props.get("descent"),0,25000),
          "startAltitudeM":number(props.get("ele_from"),-100,6000),"finishAltitudeM":number(props.get("ele_to"),-100,6000)},
      "availabilitySourceStatus":availability,"availabilityReportedAt":as_of if availability else None,
      "sourceUrl":f"https://osm2cai.cai.it/api/v2/hiking-route/{cai_id}","parts":parts,
    }
    return data,"staged_as_network"

def main():
    arg=argparse.ArgumentParser(description=__doc__)
    for name in ("regions","manifest","output"):
        arg.add_argument(name,type=Path)
    opt=arg.parse_args()
    if opt.output.exists() or opt.output.resolve().is_relative_to(opt.regions.resolve()):
        raise ValueError("Scegli una nuova cartella di staging fuori dalla fonte")
    ids={}
    for slug in json.loads(opt.manifest.read_text())["lookup"]:
        match=re.fullmatch(r"osm-(?:hiking|ferrata)-([1-9][0-9]*)",slug)
        if match:
            rid=int(match[1])
            if rid in ids:
                raise ValueError("Relazione Atlas duplicata")
            ids[rid]=slug
    opt.output.mkdir()
    counts=Counter(); actual=set(); parts=0; raw=0; region_counts={}
    for path in sorted(opt.regions.glob("*.geojson")):
        if not path.stem.isdecimal():
            raise ValueError("ID regione non valido")
        source=json.loads(path.read_text())
        if source.get("type")!="FeatureCollection":
            raise ValueError("Export CAI non valido")
        rows=source["features"]; raw+=len(rows)
        emitted=0
        with gzip.open(opt.output/(path.stem+".network.jsonl.gz"),"wt",encoding="utf-8",compresslevel=3) as out:
            for feature in rows:
                data,status=network_feature(feature,ids); counts[status]+=1
                if data is None: continue
                actual.add(data["caiId"]); parts+=len(data["parts"]); emitted+=1
                out.write(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
        region_counts[path.stem]=emitted
    report={"published":False,"licence":"ODbL 1.0; © Club Alpino Italiano / INFOMONT; © OpenStreetMap contributors",
            "sourceRows":raw,"uniqueCaiIds":len(actual),"geometryParts":parts,"regionCounts":region_counts,
            "networkOnly":True,"routingEnabled":False,"counts":dict(counts)}
    (opt.output/"summary.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__":
    main()
