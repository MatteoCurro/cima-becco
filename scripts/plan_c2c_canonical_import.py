#!/usr/bin/env python3
"""Read-only plan from the final C2C archive; never publish or invent links."""
import argparse, collections, hashlib, json, pathlib, sqlite3
from geometry_gate_c2c import geometry_check, BIKE

VERSION="c2c-canonical-it-v2"
ITALY={"italy_geometry","italy_reference_point"}
ALPINE={"mountain_climbing","snow_ice_mixed","ice_climbing"}
WAYPOINT={"summit":"summit","pass":"pass","lake":"lake","hut":"refuge","bivouac":"bivouac","climbing_outdoor":"climbing_crag","climbing_indoor":"gym"}
TEXT_FIELDS=("title","title_prefix","summary","description","approach","route","descent","gear","remarks","access","history","first_ascent","fa")
def classify(kind, doc):
    if kind=="waypoints":
        return WAYPOINT.get(doc.get("waypoint_type"),"waypoint_review")
    acts=set(doc.get("activities") or [])
    titles=[" ".join(str(l.get(k) or "") for k in ("title_prefix","title")) for l in doc.get("locales",[]) if isinstance(l,dict)]
    if "mountain_biking" in acts or any(BIKE.search(t) for t in titles):
        return "excluded_bike"
    if "skitouring" in acts:
        # Ski ascent is a distinct canonical family, not a summer itinerary.
        # Mixed technical activities may describe a different variant.
        if acts & (ALPINE | {"via_ferrata","rock_climbing"}):
            return "ski_alpine_mixed_review"
        return "ski_tour"
    if acts & ALPINE and "via_ferrata" in acts:
        return "mixed_route_review"
    if acts & ALPINE:
        return "alpine_route"
    if "via_ferrata" in acts:
        return "ferrata"
    if "rock_climbing" in acts:
        # A linked crag is evidence, not proof of a sport route. Require the
        # primary waypoint itself to be an explicitly typed climbing site.
        main=doc.get("main_waypoint_id")
        if any(w.get("document_id")==main and w.get("waypoint_type")=="climbing_outdoor"
               for w in (doc.get("associations") or {}).get("waypoints",[]) if isinstance(w,dict)):
            return "climbing_route_review"
        return "alpine_or_sport_review"
    if "hiking" in acts:
        return "itinerary"
    return "route_review"
def locale_plan(doc):
    locales=[(i,l) for i,l in enumerate(doc.get("locales",[])) if isinstance(l,dict)]
    available=sorted({l["lang"] for _,l in locales if isinstance(l.get("lang"),str) and l["lang"]})
    plan={}
    for field in TEXT_FIELDS:
        candidates=[(i,l) for i,l in locales if isinstance(l.get(field),str) and l[field].strip() and l.get("lang")]
        if not candidates:continue
        # Use Italian where available, including field-level fallback rather
        # than treating a partly translated locale as complete.
        i,l=next(((i,l) for i,l in candidates if l["lang"]=="it"),sorted(candidates,key=lambda x:(-len(x[1][field]),str(x[1]["lang"]),x[0]))[0])
        plan[field]={"source_locale_index":i,"original_language":l["lang"],"status":"italian_available" if l["lang"]=="it" else "translation_pending"}
    return {"target_language":"it","source_languages":available,"fields":plan,
            "translation_pending":any(f["status"]=="translation_pending" for f in plan.values())}
def destination_candidate(doc,waypoints):
    main=doc.get("main_waypoint_id")
    w=waypoints.get(main)
    if w=="summit":
        return {"source_waypoint_id":main,"relation":"destination_summit_candidate","evidence":"main_waypoint_id","requires_canonical_match":True,"requires_destination_verification":True}
    return None
def inspect(db,out):
    con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("PRAGMA quick_check").fetchone()[0]!="ok":raise ValueError("archive integrity")
    by_waypoint={i:json.loads(raw).get("waypoint_type") for i,raw in con.execute("SELECT id,payload_json FROM detail WHERE kind='waypoints'")}
    by_kind=collections.Counter(); by_scope=collections.Counter(); by_lang=collections.Counter(); translations=collections.Counter()
    geometry=collections.Counter(); license_ids=collections.Counter(); actions=collections.Counter(); edges=collections.Counter(); history=collections.Counter(); fields=collections.Counter()
    total=0
    for kind,i,version,scope,raw,sha in con.execute("SELECT kind,id,version,scope,payload_json,sha256 FROM detail ORDER BY kind,id"):
        if hashlib.sha256(raw.encode()).hexdigest()!=sha:raise ValueError(f"source hash mismatch {kind}/{i}")
        d=json.loads(raw)
        if d.get("document_id")!=i:raise ValueError("source identity mismatch")
        family=classify(kind,d); loc=locale_plan(d)
        by_kind[family]+=1;by_scope[scope]+=1;total+=1
        for lang in loc["source_languages"]:by_lang[lang]+=1
        for name,value in loc["fields"].items():
            fields[name]+=1
            if value["status"]=="translation_pending":translations[value["original_language"]]+=1
        if loc["translation_pending"]:actions["translation_pending_documents"]+=1
        if not loc["fields"]:actions["no_text_fields"]+=1
        lic=d.get("license");lic=lic if isinstance(lic,dict) else {}
        license_ids[str(lic.get("id") or "unknown")]+=1
        if scope not in ITALY:actions["territory_review"]+=1
        if kind=="routes":
            gate=geometry_check(d)["gate"];geometry[family+":"+gate]+=1
            if family=="itinerary" and gate!="line_candidate":actions["itinerary_archive_only_no_valid_track"]+=1
            if family=="ski_tour":
                if gate!="line_candidate":actions["ski_tour_archive_only_no_valid_track"]+=1
                if destination_candidate(d,by_waypoint):edges["ski_destination_summit_candidate"]+=1
            if family=="alpine_route":
                if destination_candidate(d,by_waypoint):edges["alpine_destination_summit_candidate"]+=1
                # Record explicit historical field presence, never infer persons
                # from authors/contributors or create ascents from a name match.
                for field in ("history","first_ascent","fa"):
                    if field in loc["fields"]:history[field]+=1
        for name,refs in (d.get("associations") or {}).items():
            if isinstance(refs,list):edges["source_association:"+str(name)]+=len(refs)
    report={"schema":VERSION,"total":total,"families":dict(by_kind),"territory":dict(by_scope),
            "source_language_documents":dict(by_lang),"translation_pending_fields":dict(translations),"text_field_presence":dict(fields),
            "geometry":dict(geometry),"license_ids":dict(license_ids),"actions":dict(actions),"source_relation_candidates":dict(edges),
            "alpine_history_fields":dict(history),"publication_allowed":False,"writes":0,
            "notes":["No locale creates another entity.","Original source is immutable; only Italian editorial copy is intended for publication.","Primary summit is a candidate until actual destination and canonical ID are verified.","No nearby-settlement edges.","Classification is conservative; no automatic equivalence or destination inference."]}
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))
def self_test():
    assert classify("routes",{"activities":["skitouring"]})=="ski_tour"
    assert classify("routes",{"activities":["hiking","skitouring"]})=="ski_tour"
    assert classify("routes",{"activities":["skitouring","mountain_climbing"]})=="ski_alpine_mixed_review"
    assert classify("routes",{"activities":["snowshoeing"]})=="route_review"
    assert classify("routes",{"activities":["mountain_climbing","rock_climbing"]})=="alpine_route"
    assert classify("routes",{"activities":["rock_climbing"]})=="alpine_or_sport_review"
    assert classify("routes",{"activities":["hiking","mountain_biking"]})=="excluded_bike"
    assert classify("routes",{"activities":["via_ferrata","hiking"]})=="ferrata"
    assert classify("routes",{"activities":["rock_climbing"],"main_waypoint_id":42,"associations":{"waypoints":[{"document_id":42,"waypoint_type":"climbing_outdoor"}]}})=="climbing_route_review"
    p=locale_plan({"locales":[{"lang":"fr","title":"Titre","description":"Description","descent":"Retour"},{"lang":"it","title":"Titolo","description":" "}]})
    assert p["fields"]["title"]["original_language"]=="it" and p["fields"]["description"]["original_language"]=="fr" and p["translation_pending"]
    assert destination_candidate({"main_waypoint_id":42},{42:"summit"})["requires_destination_verification"]
    assert destination_candidate({"main_waypoint_id":42},{42:"locality"}) is None
    print("C2C canonical plan self-test passed")
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--db",type=pathlib.Path);p.add_argument("--out",type=pathlib.Path);p.add_argument("--self-test",action="store_true");a=p.parse_args()
    if a.self_test:self_test()
    else:inspect(a.db,a.out)
