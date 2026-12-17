#!/usr/bin/env python3
"""Macro 2: reproducible reconciliation and review ledger; no publication/track synthesis.
Private input registries are kept outside the public repository.
"""
import argparse, collections, hashlib, json, math, pathlib, re, sqlite3
from audit_route_catalog_macro1 import flags, norm, hav, read_json, write_json, write_jsonl, jsonl
VERSION="route-catalog-reconcile-v1"
FAMILY={"itinerary","ferrata","alpine_route","ski_tour"}
THEME=re.compile(r"\b(sentiero natura|percorso geologic[oa]|via del vino|percors[oi] (?:natura|botanic[oi]|tematic[oi]|didattic[oi])|biodiversita)\b")
FROM_TO=re.compile(r"^da\s+\S.+?\s+a(?:l|lla|i|lle)?\s+\S.+")
STAGE=re.compile(r"\b(?:trekking|tappa|alta via|cammino|grande traversata|etappe|stage)\b")
GENERIC=re.compile(r"^(?:(?:sentier[oi]|weg|trail|route|path|percorso)\s*)?[a-z]?[0-9]+[a-z]?(?:\s*·.*)?$")
def read_many(root,pat): return [r for p in sorted(root.glob(pat)) for r in jsonl(p)]
def index(rows,key):return {r[key]:r for r in rows}
def multi(rows,key):
    d=collections.defaultdict(list)
    for r in rows:d[r[key]].append(r)
    return d
def digest_file(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def route_fingerprints(c):
    return {k:{"n":len(rows),"fingerprint":hashlib.md5(",".join(":".join(r[x] for x in ("entity_id","atlas_id","publication_state","content_md5")) for r in sorted(rows,key=lambda x:x["entity_id"])).encode()).hexdigest()} for k,rows in multi(c,"kind").items()}
def xy(p):
    # C2C source is EPSG:3857; do not generate or connect points.
    if len(p)<2: raise ValueError("point")
    return [math.degrees(p[0]/6378137),math.degrees(math.atan(math.sinh(p[1]/6378137)))]
def point_geo(d):
    try:
        g=json.loads(d["geometry"]["geom"]);return xy(g["coordinates"]) if g["type"]=="Point" else None
    except (ValueError,TypeError,KeyError,OverflowError):return None
def parts_geo(d):
    try:
        g=json.loads(d["geometry"]["geom_detail"]);p=g["coordinates"]
        return [[xy(q) for q in l] for l in ([p] if g["type"]=="LineString" else p)] if g["type"] in ("LineString","MultiLineString") else []
    except (KeyError,TypeError,ValueError,OverflowError):return []
def point_dist(p,parts):
    # Local projection about the waypoint, sufficient for short corroboration distances.
    def local(q): return ((q[0]-p[0])*111195*math.cos(math.radians(p[1])),(q[1]-p[1])*111195)
    best=float("inf")
    for line in parts:
        for a,b in zip(line,line[1:]):
            ax,ay=local(a);bx,by=local(b);dx=bx-ax;dy=by-ay;v=dx*dx+dy*dy
            t=max(0,min(1,-(ax*dx+ay*dy)/v)) if v else 0
            best=min(best,math.hypot(ax+t*dx,ay+t*dy))
    return best
def access_mode(d,parts,wp_hits):
    if not parts or not all(parts):return "no_line"
    types=set(d.get("route_types") or [])
    closed=hav(parts[0][0],parts[-1][-1])<=40
    a=[w for w in wp_hits if w["type"]=="access" and w["start_m"]<=100]
    b=[w for w in wp_hits if w["type"]=="access" and w["end_m"]<=100]
    # Source explicitly associated, same version, position corroborated. No legal-access claim.
    if closed and a and types & {"loop","loop_hut","return_same_way"}:return "documented_closed_return"
    if not closed and a and "return_same_way" in types:return "documented_return_same_way"
    if not closed and a and b and "traverse" in types and any(x["id"]!=y["id"] for x in a for y in b):return "documented_traverse_two_access_points"
    return "return_or_access_unproved"
def same_source_loc(t,l):
    return bool(t and l and t["geometry"].get("geometry_sha256") and t["geometry"].get("geometry_sha256")==l.get("geometry_sha256") and not t.get("conflicting_geometry") and not t.get("conflicting_metadata") and not l.get("conflicting_geometry"))
def osm_shape(r,t,l,o,changes):
    if not same_source_loc(t,l):return "representation_conflict_or_missing"
    if t["source_file"] in changes:return "topology_snapshot_changed"
    if not o or o.get("classification")!="documented_access_candidate":return "no_exact_access_proof"
    if t["geometry"]["gate"]!="line_candidate":return "geometry_hold"
    if l.get("country") not in ("Italy","Italia","IT","italy"):return "territory_unproved"
    if not l.get("licence") or "odbl" not in str(l["licence"]).lower():return "rights_unproved"
    if t.get("activity") not in ("hike","trail","hiking"):return "activity_unproved"
    f=flags(r.get("display_name") or t.get("name"));name=norm(r.get("display_name") or t.get("name"))
    if f["ferrata_word"] or f["equipped_word"] or f["alpine_word"] or f["bike_word"] or str(r.get("reported_difficulty") or "").upper().startswith("EEA"):return "technical_not_day_hike"
    if STAGE.search(name):return "trekking_stage_not_day_hike"
    if GENERIC.match(name):return "generic_network_segment"
    proof=o.get("proof",[]);strong={"parking_node","parking_boundary_way","trailhead_node","explicit_foot_access_way"}
    if not proof or not all({x.get("type") for x in p.get("features",[])}&strong for p in proof):return "road_only_or_partial"
    g=t["geometry"]
    if t.get("source_loop") and g["endpoint_distance_m"]<=40 and len(proof)==1 and (f["loop_word"] or THEME.search(name) or l.get("official_description_url")):return "documented_named_loop"
    if not t.get("source_loop") and len({p["nodeId"] for p in proof})==2 and FROM_TO.search(name):return "documented_named_traverse"
    return "purpose_or_return_unproved"
def normalized_tech_name(s):
    return " ".join(x for x in re.findall(r"[a-z0-9]+",norm(s)) if x not in {"via","ferrata","ferrate","sentiero","attrezzato","attrezzata","klettersteig","di","da","del","della","al","alla","il","la","de","der","die","le","les"})
def ferrata_candidates(t,l,ferratas):
    if not same_source_loc(t,l) or not l.get("technical_xy"):return []
    name=normalized_tech_name(t.get("name"));parts=l["technical_xy"];out=[]
    if len(name)<4:return []
    for f in ferratas:
        fn=normalized_tech_name(f["display_name"])
        if not fn:continue
        geo_value=f.get("geo") or {}
        point=geo_value.get("point") or geo_value
        if not isinstance(point.get("lng"),(float,int)) or not isinstance(point.get("lat"),(float,int)):continue
        q=[point["lng"],point["lat"]]
        if min(hav(q,l["start"]),hav(q,l["end"]))>5000:continue
        a=set(name.split());b=set(fn.split());score=len(a&b)/len(a|b)
        if name!=fn and (len(a&b)<2 or score<0.6):continue
        distance=point_dist(q,parts)
        if distance<=500:
            out.append({"entity_id":f["entity_id"],"atlas_id":f["atlas_id"],"name":f["display_name"],"name_evidence":"normalized_exact" if name==fn else "token_similarity","point_distance_m":round(distance,1),"point_role":point.get("role"),"relation":"technical_identity_candidate_not_proof"})
    return sorted(out,key=lambda r:r["point_distance_m"])
def main():
    p=argparse.ArgumentParser()
    for x in ("macro1","db","archive","locations","out"):p.add_argument("--"+x,type=pathlib.Path,required=True)
    a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    canonical=list(jsonl(a.macro1/"canonical-decisions.jsonl"));source=list(jsonl(a.macro1/"c2c-source-decisions.jsonl"))
    tracked=index(jsonl(a.macro1/"tracked-routes.jsonl"),"slug");top=index(jsonl(a.macro1/"osm-topology-decisions.jsonl"),"slug");locations=index(jsonl(a.locations),"slug")
    by_atlas=index(canonical,"atlas_id");by_entity=index(canonical,"entity_id")
    prior=index(read_many(a.db,"review-*.jsonl"),"entity_id");prior_positive=index(read_json(a.db/"prior-positive.json"),"entity_id");assets=multi(read_many(a.db,"candidate-assets-*.jsonl"),"atlas_id")
    rights={(x["external_id"],x["content_sha256"]):x for x in read_many(a.db,"c2c-rights-*.jsonl")}
    wlinks=multi(read_many(a.db,"waypoints-*.jsonl"),"external_id")
    ferratas=read_many(a.db,"ferratas-*.jsonl");relations=read_many(a.db,"relations-*.jsonl")
    existing_edges={(r["from_entity_id"],r["to_entity_id"],r["relation_type"]) for r in relations}
    daily=index(read_many(a.db,"osmday-*.jsonl"),"slug")
    osm_changes=set(read_json(a.db/"osm-changed.json")["changed"]);c2c_changes=set(read_json(a.db/"c2c-changed.json")["changed"])
    if len(locations)!=len(tracked) or set(locations)!=set(tracked):raise ValueError("tracked snapshot drift")
    if len(canonical)!=len(by_entity) or len(canonical)!=len(by_atlas):raise ValueError("canonical identity collision")
    if len(rights)!=11286 or len(prior)!=180:raise ValueError("DB export drift/incomplete")
    con=sqlite3.connect(a.archive.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("pragma quick_check").fetchone()[0]!="ok":raise ValueError("archive integrity")
    wp={}
    for i,version,raw,sha in con.execute("select id,version,payload_json,sha256 from detail where kind='waypoints'"):
        if hashlib.sha256(raw.encode()).hexdigest()!=sha:raise ValueError("waypoint archive drift")
        d=json.loads(raw);pt=point_geo(d)
        if pt:wp[i]=(version,sha,d.get("waypoint_type"),pt)
    sourceby=index(source,"source_id");sources=[];edges=[];trail_source=collections.defaultdict(list)
    for ident,version,raw,sha in con.execute("select id,version,payload_json,sha256 from detail where kind='routes' order by id"):
        s=sourceby[ident];d=json.loads(raw)
        if s["sha256"]!=sha or hashlib.sha256(raw.encode()).hexdigest()!=sha or version!=s["source_version"]:raise ValueError("C2C source drift")
        r=rights.get((str(ident),sha));rights_state=r["rights_status"] if r else "not_registered"
        if r and (str(version)!=r["source_version"] or r["territorial_scope"]!=s["scope"]):raise ValueError("registered source version/scope mismatch")
        if not r and s["family"]!="excluded_bike":raise ValueError("source DB record absent")
        geometry=s["geometry"]["gate"];parts=parts_geo(d) if geometry=="line_candidate" else []
        if parts and (hav(parts[0][0],s["geometry"]["start"])>2 or hav(parts[-1][-1],s["geometry"]["end"])>2):raise ValueError("archive projection differs")
        hits=[]
        if parts:
            for assoc in (d.get("associations") or {}).get("waypoints",[]):
                w=wp.get(assoc.get("document_id"))
                if not w or assoc.get("version")!=w[0] or w[2]!=assoc.get("waypoint_type"):continue
                dist=point_dist(w[3],parts);start=hav(w[3],parts[0][0]);end=hav(w[3],parts[-1][-1])
                hits.append({"id":assoc["document_id"],"version":w[0],"sha256":w[1],"type":w[2],"line_m":round(dist,1),"start_m":round(start,1),"end_m":round(end,1)})
        mode=access_mode(d,parts,hits)
        ls=s["canonical_links"];identity=[l for l in ls if l["relation"]=="identity" and l["kind"]==s["family"]]
        compatible=[l for l in ls if l["relation"] in ("describes","evidence")];matches=[]
        for m in s.get("matches",[]):
            t=tracked.get(m["trail_id"]);l=locations.get(m["trail_id"])
            stable=same_source_loc(t,l) and t["source_file"] not in c2c_changes
            matches.append({**m,"current_source_stable":stable,"canonical_entity_id":by_atlas.get(m["trail_id"],{}).get("entity_id")})
        eq=[m for m in matches if m["relation_candidate"]=="possible_equivalent_review" and m["current_source_stable"]]
        peers=s.get("peers",[])
        if s["family"]=="excluded_bike":decision="excluded_activity"
        elif geometry!="line_candidate":decision="archive_only_no_usable_line" if geometry=="missing_line" else "hold_geometry"
        elif len(identity)==1:decision="retain_existing_identity"
        elif len(identity)>1:decision="hold_multiple_canonical_identities"
        elif s["scope"]=="border_route_review":decision="hold_territory"
        elif s["family"] not in FAMILY:decision="hold_mixed_or_specialist_activity"
        elif eq and s["family"]=="ferrata":decision="technical_line_vs_hiking_route_review"
        elif eq:decision="same_experience_or_component_review"
        elif peers:decision="source_variant_or_duplicate_review"
        elif compatible:decision="retain_source_evidence_not_identity"
        elif s["family"]=="ferrata":decision="technical_ferrata_vs_complete_itinerary_review"
        elif mode=="return_or_access_unproved":decision="hold_access_return"
        elif any(m["current_source_stable"] for m in matches):decision="shared_network_component_new_experience_review"
        else:decision="independent_experience_candidate"
        if identity:
            for l in identity:
                c=by_entity.get(l["entity_id"])
                if not c or c["atlas_id"]!=l["atlas_id"]:raise ValueError("identity link drift")
                for hit in hits:
                    wl=[w for w in wlinks.get(str(hit["id"]),[]) if w["relation"]=="identity" and w["source_version"]==str(hit["version"]) and w["content_sha256"]==hit["sha256"] and w["publication_state"]=="published"]
                    if len(wl)!=1 or hit["line_m"]>50:continue
                    w=wl[0];kind=w["kind"]
                    if kind=="summit" and d.get("main_waypoint_id")==hit["id"]:role="documented_primary_summit"
                    elif kind in ("summit","refuge","bivouac","pass"):role="documented_associated_waypoint_on_track"
                    else:continue
                    edges.append({"from_entity_id":c["entity_id"],"to_entity_id":w["entity_id"],"from_atlas":c["atlas_id"],"to_atlas":w["atlas_id"],"role":role,"source_route":ident,"source_version":version,"waypoint":hit,"existing_relation_types":sorted({e[2] for e in existing_edges if e[:2] in ((c["entity_id"],w["entity_id"]),(w["entity_id"],c["entity_id"]))}),"publication_allowed":False})
        for l in ls:
            if l["kind"]=="trail":trail_source[l["entity_id"]].append({"source_id":ident,"relation":l["relation"],"access_mode":mode,"disposition":decision,"rights_status":rights_state,"family":s["family"],"stable_equivalence":any(m["trail_id"]==l["atlas_id"] for m in eq)})
        sources.append({"source_id":ident,"source_version":version,"sha256":sha,"scope":s["scope"],"family":s["family"],"activities":s["activities"],"geometry_gate":geometry,"rights_status":rights_state,"license":r.get("license") if r else None,"retrieved_at":r.get("retrieved_at") if r else None,"decision":decision,"access_mode":mode,"waypoint_evidence":hits,"canonical_links":ls,"matches":matches,"peer_candidates":peers,"rights_gate":"hold" if rights_state!="approved" else "verify_attribution_before_publication","publication_allowed":False,"passability_verified":False})
    if len(sources)!=len(source):raise ValueError("archive cardinality mismatch")
    tracked_decisions=[];td={}
    for slug,t in sorted(tracked.items()):
        l=locations[slug];o=top.get(slug);c=by_atlas.get(slug)
        shape=osm_shape(c or {},t,l,o,osm_changes)
        conflict=not same_source_loc(t,l)
        f=t["semantic_flags"]
        technical=f["ferrata_word"] or f["equipped_word"] or t.get("activity")=="ferrata" or t["candidate"] in ("equipped_or_technical_review","ferrata_identity_review")
        ferr=ferrata_candidates(t,l,ferratas) if technical else []
        if conflict:decision="hold_source_conflict"
        elif t["geometry"]["gate"]!="line_candidate":decision="hold_geometry"
        elif f["ferrata_access_word"]:decision="ferrata_access_component"
        elif technical:decision="ferrata_identity_review" if ferr or t.get("activity")=="ferrata" or f["ferrata_word"] else "equipped_trail_not_automatically_ferrata"
        elif f["alpine_word"]:decision="alpine_or_hiking_review"
        elif f["bike_word"]:decision="excluded_activity_review"
        elif shape in ("documented_named_loop","documented_named_traverse"):decision="documented_experience_candidate"
        elif shape=="trekking_stage_not_day_hike":decision="network_or_trekking_stage"
        elif t.get("exact_geometry_peer_count",0)>0:decision="shared_exact_geometry_hold_identity"
        elif slug in daily or t["candidate"] in ("itinerary_access_review","itinerary_shape_review","itinerary_access_candidate"):decision="network_pending_purpose_access_return"
        else:decision="network_only"
        x={"slug":slug,"canonical_entity_id":c["entity_id"] if c else None,"source_file":t["source_file"],"geometry_sha256":t["geometry"].get("geometry_sha256"),"source_updated_at":l.get("source_updated_at"),"country":l.get("country"),"license":l.get("licence"),"source_url":l.get("source_url"),"official_description_url":l.get("official_description_url"),"decision":decision,"geometry_gate":t["geometry"]["gate"],"access_purpose_gate":shape,"access_proof":o.get("proof",[]) if o else [],"exact_geometry_peers":t.get("exact_geometry_peers",[]),"day_hint":daily.get(slug,{}).get("tier"),"ferrata_identity_candidates":ferr,"publication_allowed":False}
        tracked_decisions.append(x);td[slug]=x
    result=[]
    for c in canonical:
        k=c["kind"];ident=c["entity_id"];x=td.get(c["atlas_id"]);previous=prior.get(ident);sources_for_trail=trail_source.get(ident,[])
        if k!="trail":
            if k=="ferrata":decision="retain_ferrata_dossier_technical_line_unverified" if not any(f["entity_id"]==ident and f.get("tech_geometry") is True for f in ferratas) else "retain_ferrata_with_documented_technical_line"
            else:decision="retain_existing_typed_entity"
            status=None
        elif previous:
            # Upgrade only prior machine-generated G0 reviews with exact archived geometry comparison,
            # unchanged hash, no human author, and explicit access/purpose; preserve conflicting official facts.
            old=prior_positive.get(ident,{});proof=old.get("evidence",{});comparison=proof.get("geometry_comparison_v1",{})
            conflict_note=any("diverse" in norm(n.get("note")) or "verificare chiusura" in norm(n.get("note")) for n in proof.get("corroborating_sources",[]))
            if x and x["decision"]=="documented_experience_candidate" and not x["exact_geometry_peers"] and previous["reviewed_by"] is None and previous["publication_status"]=="needs_review" and previous["source_content_md5"]==c["content_md5"] and old.get("reviewed_at")==previous["reviewed_at"] and proof.get("audit_run")==49724150060 and comparison.get("exact_geometry_sha256") is True and not conflict_note and len(assets.get(c["atlas_id"],[]))==1 and assets[c["atlas_id"]][0].get("metadata",{}).get("verified") is True:
                decision="upgrade_machine_review_documented_candidate";status="itinerary_candidate"
            else:decision="preserve_prior_editorial_review";status=None
        elif x and x["decision"]=="documented_experience_candidate" and len(assets.get(c["atlas_id"],[]))==1 and assets[c["atlas_id"]][0].get("metadata",{}).get("verified") is True:
            if x["exact_geometry_peers"]:decision="hold_exact_geometry_identity";status="needs_review"
            else:decision=x["decision"];status="itinerary_candidate"
        elif c["candidate"]=="documented_itinerary_proposal_review":
            decision="retain_documented_proposal_archive_review";status="needs_review"
        elif x and x["decision"]=="network_only" and not sources_for_trail:decision="retain_network_only";status="network_only"
        elif x and x["decision"]=="network_or_trekking_stage":decision=x["decision"];status="network_only"
        elif x:decision=x["decision"];status="needs_review"
        else:decision="canonical_geometry_or_source_unmatched";status="needs_review"
        result.append({"entity_id":ident,"atlas_id":c["atlas_id"],"kind":k,"display_name":c["display_name"],"path":c["path"],"publication_state":c["publication_state"],"content_md5":c["content_md5"],"decision":decision,"stage_review_status":status,"previous_review":previous,"tracked_decision":x["decision"] if x else None,"c2c_source_evidence":sources_for_trail,"candidate_source_asset_sha256":assets.get(c["atlas_id"],[{}])[0].get("sha256"),"correlated_policy":"network_context_only_until_cutover" if k=="trail" else "typed_documented_relations_only","publication_allowed":False})
    # Existing relations retain their original semantics. Explicit association is not a departure/destination.
    relation_decisions=[{**r,"decision":"retain_typed_existing_relation" if r["relation_type"] in ("part_of","next_stage","serves","alternative_to","destination_summit") else "documented_association_not_access_or_proximity","publication_allowed":False} for r in relations]
    # Same pair can be documented by several source versions; keep each evidentiary row, not duplicate relations.
    for name,rows in (("canonical-reconciliation",result),("c2c-reconciliation",sources),("tracked-reconciliation",tracked_decisions),("poi-associations",edges),("existing-relations",relation_decisions)):write_jsonl(a.out/(name+".jsonl"),rows)
    summary={"schema":VERSION,"publication_allowed":False,"canonical_fingerprints":route_fingerprints(canonical),"canonical_count":len(result),"canonical_decisions":dict(collections.Counter(r["decision"] for r in result)),"staged_review_counts":dict(collections.Counter(r["stage_review_status"] for r in result if r["stage_review_status"])),"preserved_prior_reviews":sum(r["decision"]=="preserve_prior_editorial_review" for r in result),"upgraded_prior_machine_reviews":sum(r["decision"]=="upgrade_machine_review_documented_candidate" for r in result),"tracked_count":len(tracked_decisions),"tracked_decisions":dict(collections.Counter(r["decision"] for r in tracked_decisions)),"c2c_count":len(sources),"c2c_decisions":dict(collections.Counter(r["decision"] for r in sources)),"c2c_documented_access_modes":dict(collections.Counter(r["access_mode"] for r in sources)),"c2c_current_rights":dict(collections.Counter(r["rights_status"] for r in sources)),"existing_relations_count":len(relations),"poi_evidence_rows":len(edges),"poi_distinct_pairs":len({(r["from_entity_id"],r["to_entity_id"]) for r in edges}),"poi_pairs_without_existing_relation":len({(r["from_entity_id"],r["to_entity_id"]) for r in edges if not r["existing_relation_types"]}),"ferrata_source_candidates_with_named_point_match":sum(bool(r["ferrata_identity_candidates"]) for r in tracked_decisions),"notes":["All statuses are staged, never access, current conditions, rights approval, or publication.","Source coordinate equivalence is not identity. C2C metadata is not copied into public texts.","OSM exact nodes are the archived 2026-11-29 snapshot, not current field verification; changed source files are held.","Existing human reviews are untouched; only exact-geometry prior machine reviews may be upgraded with old evidence retained. Canonical entities/URLs/assets remain untouched.","No new tracks: archive SHA of a tile is not the route SHA; both source route hash and archive reference are kept."]}
    write_json(a.out/"report.json",summary);print(json.dumps(summary,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
