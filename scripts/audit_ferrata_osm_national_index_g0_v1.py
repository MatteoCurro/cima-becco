#!/usr/bin/env python3
"""Ferrata OSM Italia: physical way, source relations and exact node topology G0.

Read-only over the existing Geofabrik national SQLite release. No Overpass,
duplicate PBF, heuristic 'same ferrata' or G1/G2 promotion. Bibbia §§1,12,30-32.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import unicodedata
import zlib

SCHEMA="cimabecco.osm-national-source-index.g0.v1"
CHANNEL="cimabecco.ferrata-geofabrik-national-relations.g0.v1"
IGNORE=set("via vie ferrata ferrate klettersteig sentiero sentieri attrezzato attrezzata percorso route monte cima del dello della delle dei degli di da de a al e il la le per nella con variante".split())
def decompress(blob):
    return json.loads(zlib.decompress(blob)) if blob is not None else None
def terms(name):
    s=unicodedata.normalize("NFKD",(name or "").casefold())
    s="".join(c for c in s if not unicodedata.combining(c))
    return {t for t in re.findall(r"[a-z0-9]+",s) if len(t)>=4 and t not in IGNORE}
def km(a, b):
    lon,lat=a
    y,z=math.radians(lat),math.radians(b["lat"])
    h=math.sin((z-y)/2)**2+math.cos(y)*math.cos(z)*math.sin(math.radians(b["lng"]-lon)/2)**2
    return 2*6371.0088*math.asin(min(1,math.sqrt(h)))
def length_m(points):
    return round(sum(1000*km(p,{"lng":q[0],"lat":q[1]}) for p,q in zip(points,points[1:])),1)

def meta(con):
    d={k:json.loads(v) for k,v in con.execute("SELECT key,value FROM metadata")}
    if d.get("schema")!=SCHEMA or d.get("stage")!="G0" or d.get("publishable") is not False:
        raise ValueError("Unexpected national OSM source index schema/stage")
    if not re.fullmatch(r"[0-9a-f]{64}",d.get("sourcePbfSha256","")):
        raise ValueError("Missing verified source SHA256")
    return d

def physical(con):
    result={}
    for row in con.execute("""SELECT osm_id,name,tags_json,geometry_complete,geometry_zlib,
         osm_node_ids_zlib,source_updated_at,version,bbox_min_lon,bbox_min_lat,bbox_max_lon,bbox_max_lat
         FROM objects WHERE kind='way' AND primary_category='ferrata_physical_candidate' ORDER BY osm_id"""):
        oid,name,tags,complete,blob,nodes,updated,version,l1,a1,l2,a2=row
        tag=json.loads(tags); coordinates=decompress(blob); sequence=decompress(nodes) or []
        if (type(oid) is not int or oid<=0 or bool(complete)!=bool(coordinates) or
            (coordinates is not None and len(coordinates)!=len(sequence)) or
            any(type(n) is not int or n<=0 for n in sequence)):
            raise ValueError("Invalid source way geometry/node sequence")
        result[oid]={
          "sourceId":f"osm:way:{oid}","osmId":oid,"nameOriginal":name,
          "originalGrade":tag.get("via_ferrata_scale"),
          "originalSourceTags":{k:tag[k] for k in (
              "highway","via_ferrata","via_ferrata_scale","sac_scale","access","foot") if k in tag},
          "sourceUpdatedAt":updated,"osmVersion":version,
          "geometryComplete":coordinates is not None,
          "sourceNodeCount":len(sequence),
          "nodeIds":sequence,"line":coordinates,
          "bbox":[l1,a1,l2,a2] if l1 is not None else None,
          "sourceMapped2dLengthM":length_m(coordinates) if coordinates else None,
          "technicalDevelopmentM":None,"technicalEntryPoint":None,"technicalExitPoint":None,
          "sourceUrl":f"https://www.openstreetmap.org/way/{oid}"}
    return result

class Union:
    def __init__(self,ids):self.parent={x:x for x in ids}
    def root(self,n):
        while self.parent[n]!=n:
            self.parent[n]=self.parent[self.parent[n]]
            n=self.parent[n]
        return n
    def join(self,x,y):
        a,b=self.root(x),self.root(y)
        if a!=b:self.parent[max(a,b)]=min(a,b)

def components(ways):
    union=Union(ways);owners={}
    for oid,way in sorted(ways.items()):
        for node in set(way["nodeIds"]):
            first=owners.setdefault(node,oid)
            union.join(oid,first)
    groups=defaultdict(list)
    for oid in sorted(ways):groups[union.root(oid)].append(oid)
    return [{"sourceComponentId":f"osm:technical-source-component:{min(rows)}",
             "wayOsmIds":rows,"wayCount":len(rows),
             "allGeometryComplete":all(ways[x]["geometryComplete"] for x in rows),
             "sameFerrataVerified":False,"routingAllowed":False}
            for rows in sorted(groups.values(),key=min)]

def relationships(con,ways):
    relations={}
    # Include explicitly tagged ferrata relations, nominal ones and any actual parents of ferrata ways.
    sql="""SELECT osm_id,name,tags_json,primary_category FROM objects
       WHERE kind='relation' AND (primary_category='ferrata_route_relation'
           OR lower(name) LIKE '%ferrat%' OR lower(name) LIKE '%klettersteig%')"""
    for oid,name,tags,category in con.execute(sql):
        relations[oid]=(name,json.loads(tags),category)
    sql="""SELECT DISTINCT r.osm_id,r.name,r.tags_json,r.primary_category
       FROM relation_members m
       JOIN objects w ON w.kind='way' AND w.osm_id=m.member_osm_id
       JOIN objects r ON r.kind='relation' AND r.osm_id=m.relation_osm_id
       WHERE m.member_kind='w' AND w.primary_category='ferrata_physical_candidate'"""
    for oid,name,tags,category in con.execute(sql):
        relations[oid]=(name,json.loads(tags),category)
    r={}
    for oid,(name,tags,category) in sorted(relations.items()):
        r[oid]={"sourceId":f"osm:relation:{oid}","osmId":oid,"nameOriginal":name,
          "sourceCategory":category,"originalRouteTag":tags.get("route"),
          "originalTypeTag":tags.get("type"),
          "originalGrade":tags.get("via_ferrata_scale"),
          "declaresFerrataRoute":tags.get("route") in ("via_ferrata","ferrata"),
          "nameLooksLikeFerrata":bool(re.search(r"ferrat|klettersteig",name or "",re.I)),
          "physicalFerrataWayOsmIds":[],"ordinaryOrUnclassifiedWayOsmIds":[],
          "nestedRelationOsmIds":[],"nodeMembers":0,"unindexedMembers":0,
          "originalMembership":[],"sourceComponentIds":[],
          "sameAsVerified":False,"routingAllowed":False,
          "sourceUrl":f"https://www.openstreetmap.org/relation/{oid}"}
    # Preserve original order and roles (includes 'ordinary' ways in ferrata route relations).
    ids=sorted(r)
    for start in range(0,len(ids),250):
        chunk=ids[start:start+250]
        sql=f"""SELECT m.relation_osm_id,m.ordinal,m.member_kind,m.member_osm_id,m.role,
                  o.kind,o.primary_category FROM relation_members m LEFT JOIN objects o
           ON o.kind=CASE m.member_kind WHEN 'w' THEN 'way' WHEN 'n' THEN 'node'
                   WHEN 'r' THEN 'relation' END AND o.osm_id=m.member_osm_id
           WHERE m.relation_osm_id IN ({','.join('?' for _ in chunk)})
           ORDER BY m.relation_osm_id,m.ordinal"""
        for rid,ordinal,kind,oid,role,indexed,category in con.execute(sql,chunk):
            row=r[rid]; typ={"w":"way","r":"relation","n":"node"}.get(kind)
            if not typ:raise ValueError("Unexpected OSM relation member kind")
            row["originalMembership"].append({
              "ordinal":ordinal,"sourceId":f"osm:{typ}:{oid}",
              "originalRole":role,"indexed":bool(indexed),"sourceCategory":category})
            if not indexed:row["unindexedMembers"]+=1
            if kind=="w" and oid in ways:row["physicalFerrataWayOsmIds"].append(oid)
            elif kind=="w":row["ordinaryOrUnclassifiedWayOsmIds"].append(oid)
            elif kind=="r":row["nestedRelationOsmIds"].append(oid)
            else:row["nodeMembers"]+=1
    return r

def compare_existing(con,original):
    d={"sourceCount":0,"indexedExactId":0,"notIndexedByNationalTagFilter":0,
       "indexedOtherCategoryThanExpected":0,"notIndexedExamples":[]}
    if original is None:return d
    rows=original.get("records",[])
    if not isinstance(rows,list) or len(rows)<500:raise ValueError("Incomplete prior OpenClimbing ferrata G0")
    for item in rows:
        sid=item["id"]
        m=re.fullmatch(r"osm:(node|way|relation):([1-9][0-9]*)",sid)
        if not m:raise ValueError("Invalid previous OSM ID")
        kind,oid=m.group(1),int(m.group(2))
        got=con.execute("SELECT primary_category FROM objects WHERE kind=? AND osm_id=?",(kind,oid)).fetchone()
        d["sourceCount"]+=1
        if not got:
            d["notIndexedByNationalTagFilter"]+=1
            if len(d["notIndexedExamples"])<36:d["notIndexedExamples"].append(sid)
        else:
            d["indexedExactId"]+=1
            if (kind=="way" and got[0]!="ferrata_physical_candidate") or (
                    kind=="relation" and got[0]!="ferrata_route_relation"):
                d["indexedOtherCategoryThanExpected"]+=1
    if d["indexedExactId"]+d["notIndexedByNationalTagFilter"]!=d["sourceCount"]:
        raise ValueError("Crosswalk loss")
    return d

def guide_review(dossiers, ways, relations):
    if dossiers is None:return []
    entities=dossiers.get("entities",[])
    if len(entities)<17:raise ValueError("Existing official G2 dossiers missing")
    review=[]
    for entry in entities:
        point=entry.get("geo",{}).get("point") or {}
        if not all(type(point.get(k)) in (int,float) for k in ("lat","lng")):
            raise ValueError("G2 geo reference missing")
        original_terms=terms(entry.get("name"))
        options=[]
        for way in ways.values():
            shared=sorted(original_terms & terms(way["nameOriginal"]))
            if not shared or not way["bbox"]:continue
            bb=way["bbox"]
            dist=km(((bb[0]+bb[2])/2,(bb[1]+bb[3])/2),point)
            if dist<=30:options.append({
               "osmSourceId":way["sourceId"],"sharedNameTokens":shared,
               "distanceFromTourReferenceKm":round(dist,2),"sameFerrataVerified":False})
        for relation in relations.values():
            shared=sorted(original_terms & terms(relation["nameOriginal"]))
            bbs=[ways[x]["bbox"] for x in relation["physicalFerrataWayOsmIds"] if ways[x]["bbox"]]
            if not shared or not bbs:continue
            xy=(sum((b[0]+b[2])/2 for b in bbs)/len(bbs),
                sum((b[1]+b[3])/2 for b in bbs)/len(bbs))
            dist=km(xy,point)
            if dist<=30:options.append({
               "osmSourceId":relation["sourceId"],"sharedNameTokens":shared,
               "distanceFromTourReferenceKm":round(dist,2),"sameFerrataVerified":False})
        options.sort(key=lambda x:(-len(x["sharedNameTokens"]),x["distanceFromTourReferenceKm"],x["osmSourceId"]))
        review.append({"atlasId":entry["id"],"slug":entry["slug"],
           "sourcePointRole":point.get("role"),"candidateOsmSources":options[:12],
           "otherCandidateCount":max(0,len(options)-12),"osmIdentityVerified":False})
    return review

def analyze(con,openclimbing=None,dossiers=None):
    m=meta(con);ways=physical(con)
    if not ways:raise ValueError("No indexed physical ferrata ways")
    relations=relationships(con,ways);connected=components(ways)
    which={oid:c["sourceComponentId"] for c in connected for oid in c["wayOsmIds"]}
    parents=defaultdict(list);ferrata_parents=defaultdict(list)
    for r in relations.values():
        r["sourceComponentIds"]=sorted({which[x] for x in r["physicalFerrataWayOsmIds"]})
        for oid in r["physicalFerrataWayOsmIds"]:
            parents[oid].append(r["sourceId"])
            if r["declaresFerrataRoute"]:ferrata_parents[oid].append(r["sourceId"])
    features=[]
    for oid,w in ways.items():
        w["sourceComponentId"]=which[oid]
        w["parentRelationSourceIds"]=sorted(parents.get(oid,[]))
        w["declaredFerrataParentSourceIds"]=sorted(ferrata_parents.get(oid,[]))
        if w["geometryComplete"]:
            features.append({"type":"Feature",
               "geometry":{"type":"LineString","coordinates":w["line"]},
               "properties":{"sourceId":w["sourceId"],"nameOriginal":w["nameOriginal"],
                 "originalGrade":w["originalGrade"],"sourceComponentId":which[oid],
                 "parentRelationSourceIds":w["parentRelationSourceIds"],
                 "length2dMappedM_notTechnicalDevelopment":w["sourceMapped2dLengthM"],
                 "sourceOnly":True,"routingAllowed":False,"qualityGate":"G0"}})
        w["osmNodeSequenceSha256"]=hashlib.sha256(json.dumps(
           w.pop("nodeIds"),separators=(",",":")).encode()).hexdigest()
        del w["line"]
    review=guide_review(dossiers,ways,relations)
    prior=compare_existing(con,openclimbing)
    sizes=Counter(c["wayCount"] for c in connected)
    parent_types=Counter((r["originalRouteTag"] or "not_tagged")
        for r in relations.values() if r["physicalFerrataWayOsmIds"])
    counts={
      "physicalWayCandidates":len(ways),
      "physicalWaysWithFullSourceLine":len(features),
      "physicalWaysWithOwnName":sum(bool(w["nameOriginal"]) for w in ways.values()),
      "physicalWaysWithOwnGrade":sum(w["originalGrade"] is not None for w in ways.values()),
      "declaredFerrataRelations":sum(r["declaresFerrataRoute"] for r in relations.values()),
      "allRelevantSourceRelations":len(relations),
      "relationsContainingPhysicalFerrataWays":sum(bool(r["physicalFerrataWayOsmIds"]) for r in relations.values()),
      "declaredFerrataRelationsWithoutPhysicalWay":sum(r["declaresFerrataRoute"] and not r["physicalFerrataWayOsmIds"] for r in relations.values()),
      "relationsMixPhysicalFerrataAndOtherWays":sum(bool(r["physicalFerrataWayOsmIds"]) and bool(r["ordinaryOrUnclassifiedWayOsmIds"]) for r in relations.values()),
      "declaredFerrataRelationsWithDisconnectedTechnicalComponents":sum(r["declaresFerrataRoute"] and len(r["sourceComponentIds"])>1 for r in relations.values()),
      "waysWithAnyIndexedParentRelation":len(parents),
      "waysWithDeclaredFerrataParentRelation":len(ferrata_parents),
      "waysWithoutDeclaredFerrataParentRelation":len(ways)-len(ferrata_parents),
      "waysWithoutAnyIndexedParentRelation":len(ways)-len(parents),
      "sourceOnlyTechnicalWayComponents":len(connected),
      "sourceOnlyConnectedMultiWayComponents":sum(c["wayCount"]>1 for c in connected),
      "largestSourceConnectedComponentWayCount":max(c["wayCount"] for c in connected),
      "componentSizeDistribution":dict(sorted((str(k),v) for k,v in sizes.items())),
      "routeTagOfRelationsContainingPhysicalWay":dict(sorted(parent_types.items())),
      "existingOfficialDossiersCompared":len(review),
      "officialDossiersWithNameAndVicinityCandidates":sum(bool(x["candidateOsmSources"]) for x in review)}
    report={"schema":CHANNEL,"checkedAtUtc":datetime.now(timezone.utc).isoformat(),
      "snapshot":m.get("sourceSnapshot"),"sourcePbfSha256":m["sourcePbfSha256"],
      "attribution":m.get("attribution"),"licence":m.get("licence"),
      "qualityGate":"G0","isPublished":False,"seoIndexable":False,"routingAllowed":False,
      "canonicalFerrataSameAsVerified":0,"newG1":0,"newG2":0,
      "counts":counts,"priorOpenClimbingExactIdReview":prior,
      "physicalSourceWays":list(ways.values()),
      "ferrataRelatedSourceRelations":list(relations.values()),
      "exactNodeSourceComponents":connected,"officialG2CandidateReview":review,
      "interpretation":[
         "Source-connected technical ways are NOT verified unique ferratas.",
         "A ferrata route relation may contain ordinary paths; they are not technical lines.",
         "OSM ways and OpenClimbing share one origin; exact OSM IDs are not independent confirmation.",
         "A source name and 30 km proximity to the start of a tourist tour do NOT verify identity.",
         "National index is a selected/tag-filtered subset of full Italy Geofabrik PBF.",
         "Computed 2D map length is NOT the technical development or length of equipped cable.",
         "No inferred entry, exit, safety, open/closed status, G1/G2 or routing."]}
    geo={"type":"FeatureCollection","name":"OSM source ferrata technical candidate ways, G0 non-routable","features":features}
    return report,geo

def run(index,original,official,out):
    out=Path(out).resolve()
    if "public" in out.parts or "src" in out.parts:
        raise ValueError("Source-only audit must not write to published web paths")
    con=sqlite3.connect(f"file:{Path(index).resolve()}?mode=ro",uri=True)
    try:
        con.execute("PRAGMA query_only=ON")
        report,geo=analyze(con,json.loads(Path(original).read_text()),
                           json.loads(Path(official).read_text()))
    finally:con.close()
    if report["counts"]["physicalWayCandidates"]<500 or report["counts"]["declaredFerrataRelations"]<10:
        raise ValueError("Incomplete national ferrata geometry or relations")
    if len(geo["features"])!=report["counts"]["physicalWaysWithFullSourceLine"]:
        raise ValueError("Lost way geometry")
    out.mkdir(parents=True,exist_ok=True)
    (out/"source-relations.json").write_text(json.dumps(report,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    (out/"physical-source-lines.geojson").write_text(json.dumps(geo,ensure_ascii=False,separators=(",",":"))+"\n")
    summary={k:report[k] for k in ("schema","checkedAtUtc","snapshot","sourcePbfSha256","attribution",
       "licence","qualityGate","isPublished","seoIndexable","routingAllowed","counts",
       "priorOpenClimbingExactIdReview","interpretation")}
    (out/"summary.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    return summary

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--index",type=Path,required=True)
    p.add_argument("--openclimbing",type=Path,default=Path("public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json"))
    p.add_argument("--dossiers",type=Path,default=Path("public/data/atlas/ferrata-dossiers-v1.json"))
    p.add_argument("--out",type=Path,default=Path("build/via-ferrata-g0/geofabrik-national-relations"))
    a=p.parse_args()
    print(json.dumps(run(a.index,a.openclimbing,a.dossiers,a.out)["counts"],ensure_ascii=False,sort_keys=True))
if __name__=="__main__":main()
