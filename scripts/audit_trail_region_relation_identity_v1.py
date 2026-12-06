#!/usr/bin/env python3
"""Read-only comparison of one local G0 relation against OpenStreetMap /full XML."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

def edge(a,b):
    return tuple(sorted((a,b)))

def components(edges):
    g=defaultdict(set)
    for a,b in edges:
        g[a].add(b);g[b].add(a)
    pending=set(g);sizes=[]
    while pending:
        stack=[pending.pop()];count=0
        while stack:
            a=stack.pop();count+=1
            rest=g[a]&pending;pending-=rest;stack.extend(rest)
        sizes.append(count)
    return sorted(sizes,reverse=True),sum(len(q)==1 for q in g.values()),sum(len(q)>2 for q in g.values())

def audit(pack, osm_full, relation_id):
    m=json.loads((pack/"manifest.json").read_text())
    if m.get("quality")!="G0" or m.get("dataset")!="osm-region-network-g0" or m.get("isPublished") is not False:
        raise ValueError("Expected private regional G0 package")
    from_pack=defaultdict(set);cells=0
    for v in m["cells"].values():
        if not v["file"]:continue
        p=pack/v["file"]
        if p.parent!=pack:raise ValueError("Invalid cell path")
        raw=p.read_bytes()
        if sha256(raw).hexdigest()[:12]!=p.stem.split("-")[-1]:raise ValueError("Mismatched content-addressed cell")
        hit=False
        for w,rs,parts in json.loads(raw):
            if relation_id not in rs:continue
            hit=True
            for part in parts:
                from_pack[w].update(edge(tuple(a),tuple(b)) for a,b in zip(part,part[1:]) if a!=b)
        cells+=hit
    raw=osm_full.read_bytes()
    if b"<!DOCTYPE" in raw.upper():raise ValueError("Expected simple OpenStreetMap XML")
    root=ET.fromstring(raw)
    relation=root.find(f"./relation[@id='{relation_id}']")
    if relation is None:raise ValueError("Expected exact relation")
    tags={t.attrib["k"]:t.attrib["v"] for t in relation.findall("./tag")}
    declared={int(o.attrib["ref"]) for o in relation.findall("./member[@type='way']")}
    other_members=sum(o.attrib["type"]!="way" for o in relation.findall("./member"))
    loc={int(n.attrib["id"]):(float(n.attrib["lon"]),float(n.attrib["lat"])) for n in root.findall("./node")}
    by_geometry=defaultdict(lambda:defaultdict(set))
    for way in root.findall("./way"):
        w=int(way.attrib["id"])
        if w not in declared:continue
        nodes=[int(nd.attrib["ref"]) for nd in way.findall("./nd")]
        for a,b in zip(nodes,nodes[1:]):
            if a!=b and a in loc and b in loc:by_geometry[w][edge(loc[a],loc[b])].add(edge(a,b))
    matched=set();both=set()
    for w,lines in from_pack.items():
        for pair in lines:
            witness=by_geometry[w].get(pair,set())
            # Coincident nodes could be ambiguous. No match unless one exact pair of IDs.
            if len(witness)==1:
                matched.add((w,pair));both.update(witness)
    edges=set().union(*from_pack.values())
    def km(a,b):
        return 111.195*math.hypot((a[0]-b[0])*math.cos(math.radians((a[1]+b[1])/2)),a[1]-b[1])
    coordinate=components(edges);nodes=components(both)
    return {"relation":relation_id,"name":tags.get("name"),"ref":tags.get("ref"),"operator":tags.get("operator"),
            "xmlSha256":sha256(raw).hexdigest(),"osmVersion":int(relation.attrib["version"]),
            "archiveSnapshot":m.get("archiveSnapshot"),"cells":cells,"otherOsmMembers":other_members,
            "packageWays":len(from_pack),"osmWays":len(declared),"addedWayIds":sorted(declared-from_pack.keys()),
            "absentWayIds":sorted(from_pack.keys()-declared),
            "packageWayEdges":sum(map(len,from_pack.values())),"matchedWayEdges":len(matched),
            "geometryKm":round(sum(km(a,b) for a,b in edges),3),
            "coordinateComponents":coordinate[0],"verifiedNodeComponents":nodes[0],
            "nodeEndpoints":nodes[1],"nodeBranches":nodes[2],
            "publishable":False,"startAccessVerified":False}

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("pack",type=Path);p.add_argument("osm_full",type=Path);p.add_argument("relation_id",type=int)
    a=p.parse_args()
    print(json.dumps(audit(a.pack.resolve(),a.osm_full,a.relation_id),ensure_ascii=False,sort_keys=True))
