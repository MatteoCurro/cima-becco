"""One-off read-only trail access audit using the archived OSM snapshot.
No provider crawl, no publication, no fabricated GPX. Exact node connections
are documentary candidates, not a guarantee of current access or safety.
"""
import argparse, collections, json, math, re, pathlib
ROOT=pathlib.Path("public/data")
ROUTE=re.compile(r"^osm-hiking-([1-9][0-9]*)$")
ROAD={"residential","living_street","unclassified","tertiary","tertiary_link","pedestrian"}
BLOCK={"no","private","customers","permit","military","forestry","agricultural","destination"}
TECH={"alpine_hiking","demanding_alpine_hiking","difficult_alpine_hiking"}
def dist(a,b):
    if not a or not b:return float("inf")
    lon1,lat1=map(math.radians,a);lon2,lat2=map(math.radians,b)
    h=math.sin((lat2-lat1)/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 12742017*math.asin(math.sqrt(min(1,h)))
def allowed(t):
    return not any(t.get(k,"").lower() in BLOCK for k in ("access","foot","access:conditional","foot:conditional")) and not any(k in t for k in ("access:conditional","foot:conditional")) and t.get("highway") not in {"motorway","motorway_link","trunk","trunk_link","via_ferrata","construction","proposed"} and t.get("abandoned")!="yes" and t.get("disused")!="yes"
def collect(root):
    out={}
    files=list(sorted((root/"routes-tiles").glob("*.json")))
    if (root/"routes.json").exists(): files.append(root/"routes.json")
    for f in files:
        d=json.loads(f.read_text()); rows=d if isinstance(d,list) else d.get("routes",[])
        for r in rows:
            m=ROUTE.fullmatch(r.get("slug",""));pts=r.get("coordinates")
            if not m or r.get("source")!="curated" or r.get("activity") not in ("hike","trail") or not isinstance(pts,list) or len(pts)<2 or not all(isinstance(p,list) and len(p)>=2 and all(isinstance(n,(int,float)) and math.isfinite(n) for n in p[:2]) for p in (pts[0],pts[-1])):continue
            if r.get("caiDifficulty") in ("EEA","EEA-F","EEA-PD","EEA-D"): continue
            if not isinstance(r.get("distanceM"),(int,float)) or not math.isfinite(r["distanceM"]) or r["distanceM"]<=0:continue
            rec={"id":int(m[1]),"slug":r["slug"],"start":pts[0][:2],"end":pts[-1][:2],"distanceM":r["distanceM"],"loop":r.get("loop") is True}
            prior=out.get(rec["id"])
            if prior and prior!=rec:raise ValueError("conflicting public route geometry: "+r["slug"])
            out[rec["id"]]=rec
    return out
def topology(members,ways,tag):
    if tag.get("route") not in ("hiking","foot") or not allowed(tag):return None,"relation_restricted_or_not_hiking"
    if any(k=="r" or (k=="w" and role not in ("","forward","backward")) for k,_,role in members):return None,"nested_or_variant"
    ids=[i for k,i,_ in members if k=="w"]
    if not ids or len(ids)!=len(set(ids)):return None,"empty_or_duplicate_members"
    edges=set();adj=collections.defaultdict(set);xy={};length=0
    for i in ids:
        w=ways.get(i)
        if not w or not w["complete"]:return None,"missing_member_geometry"
        t=w["tags"]
        if not allowed(t) or t.get("sac_scale") in TECH or t.get("via_ferrata_scale") or t.get("via_ferrata")=="yes" or t.get("trail_visibility") in ("bad","horrible","no"):return None,"restriction_or_technical_review"
        if t.get("oneway:foot") in ("yes","-1"):return None,"direction_review"
        nodes=w["nodes"];xy[nodes[0]]=w["first"];xy[nodes[-1]]=w["last"];length+=w["length"]
        for a,b in zip(nodes,nodes[1:]):
            edge=tuple(sorted((a,b)))
            if a==b or edge in edges:return None,"repeated_edge"
            edges.add(edge);adj[a].add(b);adj[b].add(a)
    if not edges or any(len(n)>2 or not n for n in adj.values()):return None,"branching"
    q=[next(iter(adj))];seen=set()
    while q:
        n=q.pop()
        if n in seen:continue
        seen.add(n);q.extend(adj[n]-seen)
    if len(seen)!=len(adj):return None,"disconnected"
    ends=sorted(n for n,v in adj.items() if len(v)==1)
    if len(ends) not in (0,2):return None,"invalid_ends"
    return {"ends":ends,"xy":xy,"length":length},None
def anchor_nodes(rec,graph):
    if abs(graph["length"]-rec["distanceM"])>max(150,rec["distanceM"]*0.12):return None,"geometry_length_mismatch"
    ends=graph["ends"];xy=graph["xy"]
    if len(ends)==2:
        if rec["loop"]:return None,"loop_topology_mismatch"
        a,b=ends
        if dist(rec["start"],xy.get(a))>40 or dist(rec["end"],xy.get(b))>40:a,b=b,a
        if dist(rec["start"],xy.get(a))>40 or dist(rec["end"],xy.get(b))>40:return None,"endpoint_geometry_mismatch"
        return [a,b],None
    if not rec["loop"] or dist(rec["start"],rec["end"])>40:return None,"loop_geometry_mismatch"
    n=min(xy,key=lambda k:dist(rec["start"],xy[k]))
    if dist(rec["start"],xy[n])>40:return None,"loop_start_not_aligned"
    return [n],None
def main():
    ap=argparse.ArgumentParser();ap.add_argument("action",choices=("collect","audit"));ap.add_argument("--root",type=pathlib.Path,default=ROOT);ap.add_argument("--out",type=pathlib.Path,required=True);ap.add_argument("--extract",type=pathlib.Path);ap.add_argument("--pbf",type=pathlib.Path);a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    records=collect(a.root)
    if not records:raise SystemExit("No public hiking relations")
    if a.action=="collect":
        (a.out/"relation-ids.txt").write_text("".join(f"r{i}\n" for i in sorted(records)))
        print(json.dumps({"input":len(records)}));return
    if not a.extract or not a.pbf:ap.error("audit requires --extract and --pbf")
    import osmium
    class Relations(osmium.SimpleHandler):
        def __init__(self):super().__init__();self.relations={};self.ways={}
        def way(self,w):
            nodes=[int(n.ref) for n in w.nodes];t=dict(w.tags)
            valid=len(nodes)>=2 and all(n.location.valid() for n in w.nodes)
            result={"nodes":nodes,"tags":t,"complete":valid}
            if valid:
                points=[(n.location.lon,n.location.lat) for n in w.nodes]
                result.update(first=points[0],last=points[-1],length=sum(dist(a,b) for a,b in zip(points,points[1:])))
            self.ways[int(w.id)]=result
        def relation(self,r):
            if r.id in records:self.relations[int(r.id)]=(dict(r.tags),[(str(m.type)[0],int(m.ref),str(m.role or "")) for m in r.members])
    h=Relations();h.apply_file(str(a.extract),locations=True,idx="flex_mem")
    if not h.relations:raise ValueError("No requested relations in extract; cannot interpret audit")
    targets={};results=[];anchors=set()
    for i,rec in records.items():
        rel=h.relations.get(i);g,reason=topology(rel[1],h.ways,rel[0]) if rel else (None,"relation_missing")
        if g is not None:ns,reason=anchor_nodes(rec,g)
        else:ns=None
        if ns:
            targets[i]=ns;anchors.update(ns)
        else:results.append({"slug":rec["slug"],"classification":"review","reason":reason})
    # Exact shared OSM node: never promote a nearest parking/road by buffer.
    class Access(osmium.SimpleHandler):
        def __init__(self):super().__init__();self.hits=collections.defaultdict(set);self.blocked=set()
        def node(self,n):
            if n.id not in anchors:return
            t=dict(n.tags)
            if not allowed(t) or (t.get("barrier") and t.get("foot") not in ("yes","designated","permissive")):self.blocked.add(int(n.id));return
            if t.get("amenity")=="parking" and t.get("access") in ("yes","permissive","public"):self.hits[int(n.id)].add(("parking_node",int(n.id)))
            if t.get("highway")=="trailhead":self.hits[int(n.id)].add(("trailhead_node",int(n.id)))
        def way(self,w):
            t=dict(w.tags)
            if not allowed(t):return
            classification=None
            if t.get("highway") in ROAD:classification="mapped_road_way"
            elif t.get("highway")=="service" and t.get("foot") in ("yes","designated","permissive") and t.get("service")!="driveway":classification="explicit_foot_access_way"
            elif t.get("amenity")=="parking" and t.get("access") in ("yes","permissive","public"):classification="parking_boundary_way"
            if classification:
                for n in w.nodes:
                    if n.ref in anchors:self.hits[int(n.ref)].add((classification,int(w.id)))
    access=Access();access.apply_file(str(a.pbf))
    for i,ns in targets.items():
        proof=[{"nodeId":n,"features":[{"type":k,"osmId":v} for k,v in sorted(access.hits.get(n,set()))]} for n in ns]
        ok=all(p["features"] and p["nodeId"] not in access.blocked for p in proof)
        results.append({"slug":records[i]["slug"],"classification":"documented_access_candidate" if ok else "review","reason":"exact_osm_topology_and_access_nodes" if ok else "access_unproved_or_restricted","proof":proof})
    counts=collections.Counter(r["reason"] for r in results)
    report={"schema":"cimabecco.trail-access-audit.v1","sourceSnapshot":"20261129","publicationAllowed":False,"passability":"not-verified","records":len(results),"relationsFound":len(h.relations),"missingRelations":len(records)-len(h.relations),"candidates":sum(r["classification"]=="documented_access_candidate" for r in results),"reasons":dict(counts)}
    if len(results)!=len(records) or len({r["slug"] for r in results})!=len(records):raise ValueError("audit lost routes")
    (a.out/"report.json").write_text(json.dumps(report,indent=2)+"\n")
    (a.out/"decisions.json").write_text(json.dumps(sorted(results,key=lambda r:r["slug"]),ensure_ascii=False)+"\n")
    print(json.dumps(report))
if __name__=="__main__":main()
