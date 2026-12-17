#!/usr/bin/env python3
"""Macro 1: classification proposals only; no writes to the Atlas.

Reuses the national topology/access audit and C2C crosswalk. A source
document, a canonical entity and a geometry are different inventory units.
No title, geometry, distance or AI label establishes access or safety.
"""
import argparse, collections, gzip, hashlib, json, math, pathlib, re, sqlite3, unicodedata

VERSION = "route-catalog-macro1-v1"
KINDS = {"trail","itinerary","ferrata","alpine_route","ski_tour","trekking"}
FERRATA = re.compile(r"\b(?:ferrat[ae]|klettersteig|via ferrata)\b")
ACCESS = re.compile(r"\b(?:attacco|accesso|avvicinamento|bivio|innesto|vicino|approach|acces|approche|zustieg|abzweig)\b")
EQUIPPED = re.compile(r"\b(?:sentier[oi] attrezzat[oi]|sentier equipe|gesicherter steig)\b")
LOOP = re.compile(r"\b(?:anell[oi]|circuit[oi]?|boucle|rundweg|rundtour|loop|giro)\b")
TRAVERSE = re.compile(r"\b(?:traversat[ae]|traversee|uberschreitung|traverse)\b")
ALPINE = re.compile(r"\b(?:via normale|cresta|spigolo|couloir|goulotte|voie normale|arete|grat)\b")
BIKE = re.compile(r"\b(?:mtb|vtt|mountain\s*bi[kc]\w*|bici|bike|velo|e-bike)\b")
def norm(s):
    return "".join(x for x in unicodedata.normalize("NFKD",str(s or "").lower()) if not unicodedata.combining(x))
def flags(s):
    s=norm(s)
    f=bool(FERRATA.search(s))
    return {"ferrata_word":f,"ferrata_access_word":f and bool(ACCESS.search(s)),
            "equipped_word":bool(EQUIPPED.search(s)),"loop_word":bool(LOOP.search(s)),
            "traverse_word":bool(TRAVERSE.search(s)),"alpine_word":bool(ALPINE.search(s)),
            "bike_word":bool(BIKE.search(s))}
def digest(obj):
    return hashlib.sha256(json.dumps(obj,ensure_ascii=False,separators=(",",":"),sort_keys=True).encode()).hexdigest()
def jsonl(path):
    with open(path,encoding="utf-8") as f:
        for l in f:
            if l.strip(): yield json.loads(l)
def write_jsonl(path,rows):
    with open(path,"w",encoding="utf-8") as f:
        for r in rows: f.write(json.dumps(r,ensure_ascii=False,separators=(",",":"))+"\n")
def read_json(path): return json.loads(path.read_text(encoding="utf-8"))
def write_json(path,d): path.write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
def hav(a,b):
    x,y=map(math.radians,a[:2]); u,v=map(math.radians,b[:2])
    return 12742017*math.asin(math.sqrt(min(1,math.sin((y-v)/2)**2+math.cos(y)*math.cos(v)*math.sin((x-u)/2)**2)))
def geo(parts):
    # Preserve ordering, disjoint parts, direction and original samples.
    if not isinstance(parts,list) or not parts: return {"gate":"missing_line"}
    try:
        if any(len(part)<2 or any(len(p)<2 or not all(isinstance(v,(float,int)) and not isinstance(v,bool) and math.isfinite(v) for v in p[:2]) or abs(p[0])>180 or abs(p[1])>90 for p in part) for part in parts):
            return {"gate":"invalid_line"}
        steps=[hav(a,b) for line in parts for a,b in zip(line,line[1:])]
        gaps=[hav(a[-1],b[0]) for a,b in zip(parts,parts[1:])]
        if not steps or sum(steps)<=0: return {"gate":"invalid_line"}
        xy=[[list(p[:2]) for p in part] for part in parts]
        reverse=[list(reversed(part)) for part in reversed(xy)]
        return {"gate":"geometry_review" if max(gaps,default=0)>50 or max(steps)>500 else "line_candidate",
                "parts":len(parts),"points":sum(map(len,parts)),"length_m":round(sum(steps),1),
                "endpoint_distance_m":round(hav(parts[0][0],parts[-1][-1]),1),
                "max_gap_m":round(max(gaps,default=0),1),"max_step_m":round(max(steps),1),
                "geometry_sha256":digest(parts),"xy_sha256":digest(xy),
                "direction_independent_xy_sha256":min(digest(xy),digest(reverse))}
    except (TypeError,ValueError,IndexError,OverflowError): return {"gate":"invalid_line"}
def access_evidence(top):
    if not top: return "no_audit"
    if top.get("classification")!="documented_access_candidate": return top.get("reason","review")
    proof=top.get("proof",[])
    # A mapped road is only contextual; exact mapped public parking or
    # trailhead/explicit pedestrian way is stronger documentary evidence.
    types=[{f.get("type") for f in p.get("features",[])} for p in proof]
    strong={"parking_node","parking_boundary_way","trailhead_node","explicit_foot_access_way"}
    if types and all(t & strong for t in types): return "all_explicit_access_candidates"
    if any(t & strong for t in types): return "partial_explicit_access_candidates"
    return "mapped_road_only"
def trail_label(row,top=None,geom=None):
    f=flags(row.get("display_name") or row.get("name"))
    a=access_evidence(top)
    grade=str(row.get("reported_difficulty") or row.get("caiDifficulty") or "").upper()
    act=str(row.get("activity") or "").lower()
    loop=row.get("source_loop") is True or row.get("loop") is True
    if geom and geom.get("gate") in ("missing_line","invalid_line"): return "geometry_review",f,a
    if f["bike_word"] or act in ("mtb","bike","cycling"): return "excluded_activity_review",f,a
    if row.get("proposal_kind") and row.get("proposal_start"): return "documented_itinerary_proposal_review",f,a
    if act in ("ferrata","via_ferrata"): return "ferrata_identity_review",f,a
    if f["ferrata_access_word"]: return "ferrata_access_candidate",f,a
    if f["equipped_word"] or grade.startswith("EEA"): return "equipped_or_technical_review",f,a
    if f["ferrata_word"]: return "ferrata_identity_review",f,a
    if f["alpine_word"]: return "alpine_or_hiking_review",f,a
    if geom and geom.get("gate")=="geometry_review": return "geometry_review",f,a
    if a=="all_explicit_access_candidates": return "itinerary_access_candidate",f,a
    if loop or f["loop_word"] or f["traverse_word"]: return "itinerary_shape_review",f,a
    if a in ("partial_explicit_access_candidates","mapped_road_only") or row.get("endpoint_hint") is True:
        return "itinerary_access_review",f,a
    return "network_context_only",f,a
def canonical(row,top,c2c,tracked):
    k=row["kind"]; ident=row["atlas_id"]
    t=top.get(ident); g=tracked.get(ident)
    cs=c2c.get(row["entity_id"],[])
    c=cs[0] if len(cs)==1 else None
    if k=="trail": label,f,a=trail_label(row,t,g.get("geometry") if g else None)
    else:
        f=flags(row.get("display_name"));a=access_evidence(t)
        if len(cs)>1: label="existing_entity_multiple_source_review"
        elif c and c["disposition"] in ("archive_missing_line","geometry_review","territory_review","excluded_bike","activity_review"):
            label="existing_entity_source_gate_review"
        elif k=="ferrata": label="existing_ferrata_reconciliation_review"
        elif k=="trekking": label="trekking_project_or_stage_review"
        else: label="existing_experience_reconciliation_review"
    return {**row,"candidate":label,"semantic_flags":f,"access_evidence":a,
            "topology_audit_reason":t.get("reason") if t else None,
            "geometry_evidence":g.get("geometry") if g else None,
            "source_c2c_ids":[v["source_id"] for v in cs],
            "related_display_policy":"network_context_only" if k=="trail" else "typed_verified_experience_only",
            "publication_allowed":False,"passability_verified":False}
def archive_rows(db, cross, links):
    con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("pragma quick_check").fetchone()[0]!="ok": raise ValueError("archive integrity")
    byid={str(x["source_id"]):x for x in cross}
    if len(byid)!=len(cross): raise ValueError("duplicate crosswalk source ID")
    seen=set()
    for ident,version,scope,raw,sha in con.execute("select id,version,scope,payload_json,sha256 from detail where kind='routes' order by id"):
        key=str(ident);x=byid.get(key); d=json.loads(raw)
        if not x or hashlib.sha256(raw.encode()).hexdigest()!=sha or sha!=x["sha256"] or scope!=x["scope"]: raise ValueError("source/crosswalk mismatch "+key)
        if key in seen: raise ValueError("ambiguous archive version "+key)
        seen.add(key)
        locales=[l for l in d.get("locales",[]) if isinstance(l,dict)]
        names=[" ".join(str(l.get(k) or "") for k in ("title_prefix","title")) for l in locales]
        title_scan=[flags(n) for n in names]
        title_flags={f: any(v[f] for v in title_scan) for f in flags("")}
        fields=("description","summary","gear","remarks","access","route_history","approach","descent","slope")
        available={field:sorted({str(l["lang"]) for l in locales if l.get("lang") and isinstance(l.get(field),str) and l[field].strip()}) for field in fields}
        # Only lexical evidence flags, not source text or inferred facts.
        context=[l[field] for l in locales for field in fields if isinstance(l.get(field),str)]
        context_scan=[flags(z) for z in context]
        context_flags={f:any(v[f] for v in context_scan) for f in flags("")}
        associated=links.get((key,sha),[])
        yield {"source_id":ident,"source_version":version,"sha256":sha,"scope":scope,
               "family":x["family"],"activities":x["activities"],"route_types":d.get("route_types") or [],
               "configuration":d.get("configuration") or [],"geometry":x["geometry"],
               "main_waypoint_id":d.get("main_waypoint_id"),"source_language_fields":available,
               "title_flags":title_flags,"description_flags":context_flags,
               "disposition":x["status"],"match_count":x.get("match_count",0),"peer_count":x.get("peer_count",0),
               "matches":x.get("matches",[]),"peers":x.get("peers",[]),"canonical_links":associated,
               "publication_allowed":False,"passability_verified":False}
    if seen!=set(byid): raise ValueError("crosswalk coverage differs from archive")
def tracked_inventory(repo, out, topology):
    # Same source families as the existing full-crosswalk adapter.
    paths=sorted((repo/"public/data/routes-tiles").glob("*.json"))+sorted((repo/"data/osm2cai").glob("new-routes-bulk-*-part-*.json.gz"))
    paths += [p for p in (repo/"public/data/routes.json",repo/"data/osm2cai/new-routes-v1.json",repo/"data/osm2cai/new-routes-v2.json.gz") if p.is_file()]
    byid={}; bad=0; raw_n=0
    for p in paths:
        doc=json.loads(gzip.open(p,"rt",encoding="utf-8").read() if p.suffix==".gz" else p.read_text(encoding="utf-8"))
        rows=doc.get("routes",[]) if isinstance(doc,dict) else doc
        if not isinstance(rows,list): raise ValueError("bad route dataset "+str(p))
        for r in rows:
            raw_n+=1
            if not isinstance(r,dict) or not isinstance(r.get("slug"),str) or not r["slug"]: bad+=1;continue
            slug=r["slug"];geom=geo(r.get("segments") or ([r.get("coordinates")] if r.get("coordinates") else []))
            data=byid.setdefault(slug,[])
            label,semantic,a=trail_label(r,topology.get(slug),geom)
            if not slug.startswith("osm-hiking-") and str(r.get("activity")).lower() not in ("hike","trail","ferrata","via_ferrata","mtb","bike","cycling"):
                label="other_tracked_activity_review"
            data.append({"slug":slug,"source_file":str(p.relative_to(repo)),"name":r.get("name"),
              "activity":r.get("activity"),"source":r.get("source"),"source_loop":r.get("loop"),"ref":r.get("caiRef"),
              "geometry":geom,"candidate":label,"semantic_flags":semantic,"access_evidence":a})
    rows=[];groups=collections.defaultdict(list); conflicts=0
    for slug,records in sorted(byid.items()):
        r=records[0]
        fingerprint={v["geometry"].get("geometry_sha256") for v in records}
        metadata={(v["activity"],v["name"],v["source_loop"]) for v in records}
        r["representations"]=len(records);r["conflicting_geometry"]=len(fingerprint)>1;r["conflicting_metadata"]=len(metadata)>1
        if r["conflicting_geometry"] or r["conflicting_metadata"]:
            r["candidate"]="source_representation_conflict_review";conflicts+=1
            r["representations_evidence"]=[{k:v.get(k) for k in ("source_file","activity","name","geometry")} for v in records]
        k=r["geometry"].get("direction_independent_xy_sha256")
        if k and not r["conflicting_geometry"]:groups[k].append(slug)
        rows.append(r)
    for r in rows:
        k=r["geometry"].get("direction_independent_xy_sha256")
        r["exact_geometry_peer_count"]=len(groups.get(k,[]))-1 if k and not r["conflicting_geometry"] else 0
        if r["exact_geometry_peer_count"]>0:r["exact_geometry_peers"]=[s for s in groups[k] if s!=r["slug"]]
        r["publication_allowed"]=False
    if not rows: raise ValueError("empty tracked inventory")
    write_jsonl(out/"tracked-routes.jsonl",rows)
    summary={"schema":VERSION,"raw_rows":raw_n,"unique_slugs":len(rows),"invalid_identifier_rows":bad,
      "conflicts":conflicts,"exact_geometry_peer_groups":sum(len(g)>1 for g in groups.values()),"candidate_counts":dict(collections.Counter(r["candidate"] for r in rows))}
    write_json(out/"tracked-summary.json",summary);print(json.dumps(summary))
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--topology",type=pathlib.Path,required=True);p.add_argument("--out",type=pathlib.Path,required=True)
    p.add_argument("--repo",type=pathlib.Path);p.add_argument("--tracked",type=pathlib.Path)
    p.add_argument("--db-dir",type=pathlib.Path);p.add_argument("--archive",type=pathlib.Path);p.add_argument("--crosswalk",type=pathlib.Path)
    p.add_argument("--links",type=pathlib.Path)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    topo_rows=read_json(a.topology);top={r["slug"]:r for r in topo_rows}
    if len(top)!=len(topo_rows):raise ValueError("duplicate topology inventory")
    if a.repo:tracked_inventory(a.repo,a.out,top)
    if not a.db_dir:return
    if not a.archive or not a.crosswalk or not a.links:p.error("canonical audit requires archive/crosswalk/source links")
    trpath=a.tracked or a.out/"tracked-routes.jsonl"
    tr={r["slug"]:r for r in jsonl(trpath)} if trpath.exists() else {}
    links=collections.defaultdict(list)
    for l in jsonl(a.links):links[(l["external_id"],l["content_sha256"])].append(l)
    c2c=list(archive_rows(a.archive,read_json(a.crosswalk),links))
    byc=collections.defaultdict(list)
    for r in c2c:
        for entity_id in {l["entity_id"] for l in r["canonical_links"]}: byc[entity_id].append(r)
    rows=[r for p in sorted(a.db_dir.glob("db-page-*.jsonl")) for r in jsonl(p)]
    if not rows or len({r["entity_id"] for r in rows})!=len(rows): raise ValueError("empty or duplicated DB inventory")
    result=[canonical(r,top,byc,tr) for r in rows]
    dbslugs={r["atlas_id"] for r in rows}
    # Topology-only inventory is not an extra count of canonical entities.
    extra=[{**r,"candidate":tr.get(r["slug"],{}).get("candidate","source_metadata_pending"),
           "canonical_present":r["slug"] in dbslugs,"publication_allowed":False} for r in topo_rows]
    write_jsonl(a.out/"canonical-decisions.jsonl",result)
    write_jsonl(a.out/"c2c-source-decisions.jsonl",c2c)
    write_jsonl(a.out/"osm-topology-decisions.jsonl",extra)
    report={"schema":VERSION,"publication_allowed":False,"canonical_entities":len(result),
     "canonical_by_kind":dict(collections.Counter(r["kind"] for r in result)),
     "canonical_candidates":{k:dict(collections.Counter(r["candidate"] for r in result if r["kind"]==k)) for k in sorted(KINDS)},
     "trail_access_evidence":dict(collections.Counter(r["access_evidence"] for r in result if r["kind"]=="trail")),
     "canonical_with_tracked_geometry":sum(bool(r["geometry_evidence"]) for r in result),
     "c2c_source_documents":len(c2c),"c2c_source_documents_linked":sum(bool(r["canonical_links"]) for r in c2c),
     "c2c_dispositions":{k:dict(collections.Counter(r["disposition"] for r in c2c if r["family"]==k)) for k in sorted({r["family"] for r in c2c})},
     "topology_audited":len(extra),"topology_in_canonical":sum(r["canonical_present"] for r in extra),
     "topology_not_in_canonical":sum(not r["canonical_present"] for r in extra),
     "topology_no_tracked_metadata":sum(r["candidate"]=="source_metadata_pending" for r in extra),
     "tracked_inventory_slugs":len(tr),
     "notes":["Counts are different inventory units; do not sum them as unique routes.","All proposals only. No publication, legal access, current conditions or safety claim.","Geometry matching is not identity. Raw source text stays in archive.","Network proximity is cartographic context, never a suggested itinerary or verified access."]}
    write_json(a.out/"report.json",report);print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
