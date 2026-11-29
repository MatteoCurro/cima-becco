#!/usr/bin/env python3
"""Source-only Italian climbing routes from the official OpenClimbing OSM SQLite.

Bibbia §§13–18, 30–31. ODbL source; OpenClimbing is an OSM extract, NOT an
independent dataset. Reads ONLY climbing_features, never ticks/user tables.
No name/distance matching, no synthetic sectors, no G1/G2/SEO publication.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

SOURCE = "https://openclimbing.org/api/climbing-tiles/export"
STAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)\Z")
OSM_TYPES = {"node", "way", "relation"}
REQUIRED = {"type", "osmType", "osmId", "lat", "lon", "nameRaw",
            "name", "gradeTxt", "parentId", "members", "tags",
            "countryCode", "lengthMin", "lengthMax", "routeCount"}
SQLITE_HEADER = b"SQLite format 3\x00"
CHANNEL = "CLIMBING_OSM_ROUTE_RICH_SOURCE_G0_V1"
LICENCE = "ODbL-1.0"
FRENCH = re.compile(r"^[3-9][abc](?:\+)?$", re.I)
FRENCH_RANK = {f"{i}{c}{p}": i*6 + j*2 + int(bool(p))
               for i in range(3, 10) for j,c in enumerate("abc")
               for p in ("", "+")}
ALLOWED = {"area", "crag", "route"}
MAX_BYTES = 150_000_000


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, sort_keys=True, ensure_ascii=False, indent=2)+"\n",
                    encoding="utf-8")


def fetch_sqlite(path):
    """A POST is the official export action; redirect must remain on official host."""
    req = Request(SOURCE, data=b"", method="POST", headers={
        "User-Agent": "CimaBecco-Climbing-OSM/1.0 (https://www.cimabecco.it)"})
    path.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(req, timeout=150) as response, path.open("wb") as out:
        final = response.geturl()
        parts = urlsplit(final)
        if (parts.scheme != "https" or parts.netloc != "openclimbing.org"
                or not re.fullmatch(r"/download/openclimbing_\d{4}-\d\d-\d\d_\d{6}\.sqlite",parts.path)):
            raise ValueError("Unexpected OpenClimbing export redirect")
        n=0
        digest=sha256()
        while chunk := response.read(1024*1024):
            n += len(chunk)
            if n > MAX_BYTES:
                raise ValueError("Unbounded SQLite download")
            out.write(chunk)
            digest.update(chunk)
    if n<50_000 or path.open("rb").read(16)!=SQLITE_HEADER:
        raise ValueError("Downloaded payload is not a SQLite database")
    return {"url":final,"bytes":n,"sha256":digest.hexdigest()}


def safe_json(text, expected):
    try:
        val=json.loads(text) if isinstance(text,str) else expected()
        return val if isinstance(val,expected) else expected()
    except (ValueError,TypeError):
        return expected()


def name_of(row):
    value=row["name"] or row["nameRaw"]
    return value.strip()[:180] if isinstance(value,str) and value.strip() else None


def oid(row):
    t=row["osmType"]
    i=row["osmId"]
    if t not in OSM_TYPES or type(i) is not int or i<=0:
        raise ValueError("Invalid OSM source ID")
    return f"osm:{t}:{i}"


def valid_coords(row):
    lat,lon=row["lat"],row["lon"]
    return (type(lat) in (int,float) and type(lon) in (int,float)
            and 35<=lat<=49 and 5<=lon<=20)


def reported_length(x):
    return float(x) if type(x) in (int,float) and 0<x<=2500 else None


def grade_field(row, tags):
    txt=row["gradeTxt"]
    if not isinstance(txt,str) or not txt.strip():
        return None,None,None
    txt=txt.strip()[:48]
    grade_tags={k:v for k,v in tags.items()
                if isinstance(k,str) and re.fullmatch(r"climbing:grade:[A-Za-z0-9_-]+",k)
                and isinstance(v,str) and v.strip()}
    matching=sorted(k for k,v in grade_tags.items() if v.strip()==txt)
    if len(matching)==1:
        return txt,matching[0].removeprefix("climbing:grade:"),matching[0]
    if len(grade_tags)==1 and list(grade_tags.values())[0].strip()==txt:
        key=next(iter(grade_tags))
        return txt,key.removeprefix("climbing:grade:"),key
    # Raw grade remains visible with unknown system; never infer from digits.
    return txt,None,None


def route_from_row(row, checked):
    tags=safe_json(row["tags"],dict)
    grade,system,grade_tag=grade_field(row,tags)
    name=name_of(row)
    length_min,length_max=reported_length(row["lengthMin"]),reported_length(row["lengthMax"])
    if length_min is not None and length_max is not None and length_min>length_max:
        length_min=length_max=None
    sid=oid(row)
    typ=tags.get("climbing") if isinstance(tags.get("climbing"),str) else None
    return {
        "id":sid,"name":name,"gradeReported":grade,"gradeSystemReported":system,
        "gradeTag":grade_tag,"routeLengthMinM":length_min,"routeLengthMaxM":length_max,
        "climbingTypeReported":typ,"lat":row["lat"],"lng":row["lon"],
        "parentSourceId":None,"parentMethod":None,
        "sourceUrl":f"https://www.openstreetmap.org/{row['osmType']}/{row['osmId']}",
        "sourceProvider":"osm","sourceCatalogue":"openclimbing_export",
        "sourceLicence":LICENCE,"sourceCheckedAt":checked,
        "qualityGate":"G0","sourceOnly":True,"seoIndexable":False,
        "individualPageAllowed":False,"boltsCountReported":None,
        "quickdrawsRecommended":None,"anchorType":None,
        "accessVerified":False,"safetyVerified":False,
    }


def italy_rows(db, *, min_records=100):
    db.row_factory=sqlite3.Row
    columns={r[1] for r in db.execute("PRAGMA table_info(climbing_features)")}
    if not REQUIRED.issubset(columns):
        raise ValueError(f"SQLite schema drift: missing {sorted(REQUIRED-columns)}")
    if db.execute("PRAGMA quick_check").fetchone()[0]!="ok":
        raise ValueError("Corrupt OpenClimbing SQLite export")
    rows=db.execute(
        "SELECT * FROM climbing_features WHERE lower(countryCode)='it' "
        "AND type IN ('area','crag','route') ORDER BY osmType,osmId"
    ).fetchall()
    if len(rows)<min_records:
        raise ValueError(f"Suspicious or incomplete Italian extract: {len(rows)}")
    return rows


def extract(rows, checked):
    """Read exact OSM identity and declared relation membership; no spatial joins."""
    idx={}
    by_relation={}
    for row in rows:
        if not valid_coords(row):
            raise ValueError("OSM source record outside defensible Italy bounding box")
        sid=oid(row)
        if sid in idx: raise ValueError(f"Duplicate primary OSM ID {sid}")
        idx[sid]=row
        if row["osmType"]=="relation" and row["type"] in ("crag","area"):
            by_relation[row["osmId"]]=row
    explicit=defaultdict(set)
    for parent in by_relation.values():
        pid=oid(parent)
        members=safe_json(parent["members"],list)
        for m in members:
            if not isinstance(m,dict): continue
            typ,ref=m.get("type"),m.get("ref")
            if typ in OSM_TYPES and type(ref) is int and ref>0:
                child_id=f"osm:{typ}:{ref}"
                if child_id in idx and child_id!=pid:explicit[child_id].add(pid)

    route_rows=[x for x in rows if x["type"]=="route"]
    groups={}
    for row in rows:
        if row["type"] not in ("crag","area"): continue
        sid=oid(row)
        group={
            "id":sid,"kind":row["type"],"name":name_of(row),
            "lat":row["lat"],"lng":row["lon"],
            "routeCountReported":row["routeCount"] if type(row["routeCount"]) is int and 0<=row["routeCount"]<=50000 else None,
            "routesCensusedCount":0,"namedGradedRoutesCount":0,
            "gradeRangeOfCensusedRoutes":None,"gradeDistributionOfCensusedRoutes":{},
            "routeIds":[],"sourceUrl":f"https://www.openstreetmap.org/{row['osmType']}/{row['osmId']}",
            "sourceProvider":"osm","sourceCatalogue":"openclimbing_export",
            "sourceLicence":LICENCE,"sourceCheckedAt":checked,
            "qualityGate":"G0","sourceOnly":True,
            "seoIndexable":False,"individualPageAllowed":False,
            "geoMethod":"osm_node" if row["osmType"]=="node" else "osm_geometry_center_not_access",
            "identityVerified":False,"accessVerified":False,"hierarchyVerified":False,
        }
        if group["name"]:groups[sid]=group
    routes={}
    review=[]
    raw_grades=Counter()
    graded=assigned=0
    for row in route_rows:
        r=route_from_row(row,checked)
        if r["gradeReported"]:graded+=1
        if not r["name"] or not r["gradeReported"]:
            review.append({"id":r["id"],"reason":"route_missing_name_or_grade"})
            # Preserve route source in aggregate QA but do not create filler cards.
            continue
        raw_grades[(r["gradeSystemReported"] or "unknown",r["gradeReported"])]+=1
        parents=set(explicit.get(r["id"],set()))
        # parentId is an OSM relation ID, not an SQLite row primary key.
        if type(row["parentId"]) is int and row["parentId"] in by_relation:
            parents.add(oid(by_relation[row["parentId"]]))
        candidates=sorted(pid for pid in parents if pid in groups and groups[pid]["kind"]=="crag")
        if not candidates:
            review.append({"id":r["id"],"reason":"no_explicit_crag_parent",
                           "candidateAreaParents":sorted(p for p in parents if p in groups)})
            continue
        if len(candidates)>1:
            review.append({"id":r["id"],"reason":"multiple_explicit_crag_parents",
                           "candidateParentIds":candidates})
            continue
        r["parentSourceId"]=candidates[0]
        r["parentMethod"]="osm_relation_member_or_declared_parent_id_pending_review"
        routes[r["id"]]=r
        groups[candidates[0]]["routeIds"].append(r["id"])
        assigned+=1

    rich={}
    for sid,group in groups.items():
        route_list=[routes[rid] for rid in sorted(group["routeIds"])]
        group["routeIds"]=sorted(group["routeIds"])
        group["routesCensusedCount"]=len(route_list)
        group["namedGradedRoutesCount"]=sum(r["name"] is not None and
                                               r["gradeReported"] is not None for r in route_list)
        # Grade range ONLY if every comparable grade is on one explicitly named
        # French scale. This is a range of linked *censused* routes, never total
        # crag difficulty or recommended climbing safety.
        fr=[r["gradeReported"].lower() for r in route_list
            if r["gradeSystemReported"]=="french"
            and r["gradeReported"].lower() in FRENCH_RANK]
        if fr:
            group["gradeRangeOfCensusedRoutes"]={
                "system":"french","min":min(fr,key=FRENCH_RANK.get),
                "max":max(fr,key=FRENCH_RANK.get),"sampleSize":len(fr),
                "allRoutesCovered":len(fr)==len(route_list),
            }
        dist=Counter((r["gradeSystemReported"] or "unknown")+":"+r["gradeReported"]
                     for r in route_list)
        group["gradeDistributionOfCensusedRoutes"]=dict(sorted(dist.items()))
        if route_list:rich[sid]=group

    sourceCounts=Counter(row["type"] for row in rows)
    release={
        "schemaVersion":1,"releaseChannel":CHANNEL,"generatedAt":checked,
        "countryCode":"it","sourceOnlyCatalogue":True,
        "individualPagesAllowed":False,"seoIndexable":False,
        "isPublishedG1":False,"isPublishedG2":False,
        "canonicalAtlasEntitiesAdded":0,
        "sourceCountryRows":len(rows),"sourceTypeCounts":dict(sorted(sourceCounts.items())),
        "sourceRoutesSeen":len(route_rows),"sourceRoutesWithGrade":graded,
        "routesLinkedToExplicitCrag":assigned,
        "richCragCount":len(rich),
        "crags":sorted(rich.values(),key=lambda x:x["id"]),
        "routes":[routes[k] for k in sorted(routes)],
    }
    audit={
        "sourceCountryRows":len(rows),
        "sourceTypeCounts":dict(sorted(sourceCounts.items())),
        "routesWithGradeReported":graded,
        "routesLinkedWithNameAndGrade":len(routes),
        "cragsWithLinkedRoutes":len(rich),
        "routesHeldForReview":len(review),
        "reviewReasons":dict(sorted(Counter(x["reason"] for x in review).items())),
        "gradeExamplesBySourceScale":[{"system":k[0],"grade":k[1],"count":v}
           for k,v in raw_grades.most_common(20)],
        "noSyntheticSectorsOrRoutes":True,"crossProviderMerges":0,
        "publishedG1":0,"publishedG2":0,"seoPagesCreated":0,
    }
    return release,audit,review


def signature(record):
    return sha256(json.dumps({k:v for k,v in record.items() if k!="sourceCheckedAt"},
                             sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def merge_previous(new, previous):
    if previous is None:return new,{"changedHeldForReview":[],"previousRetained":0}
    if (previous.get("releaseChannel")!=CHANNEL or previous.get("seoIndexable") is not False
            or previous.get("individualPagesAllowed") is not False
            or previous.get("isPublishedG2") is not False):
        raise ValueError("Previous release quality gate incompatible")
    kept={}
    changed=[]
    for key in ("crags","routes"):
        before={r["id"]:r for r in previous[key]}
        out=dict(before)
        for r in new[key]:
            old=before.get(r["id"])
            if old is None:out[r["id"]]=r
            elif signature(old)!=signature(r):
                changed.append({"id":r["id"],"kind":key,"reason":"changed_existing_source_facts"})
        kept[key]=[out[k] for k in sorted(out)]
    # A reviewed-old crag cannot silently gain new route children while its
    # aggregate count/grade distribution remains held for review.
    allowed_route_ids={rid for crag in kept["crags"] for rid in crag["routeIds"]}
    filtered=[]
    for record in kept["routes"]:
        if record["id"] not in allowed_route_ids:
            changed.append({"id":record["id"],"kind":"routes",
                            "reason":"route_not_in_reviewed_crag_children"})
        else:
            filtered.append(record)
    new["crags"],new["routes"]=kept["crags"],filtered
    new["richCragCount"]=len(new["crags"])
    new["routesLinkedToExplicitCrag"]=len(new["routes"])
    if (new["crags"]==previous["crags"] and new["routes"]==previous["routes"]):
        new["generatedAt"]=previous["generatedAt"]
    return new,{"changedHeldForReview":changed,
                "previousRetained":len(previous["crags"])+len(previous["routes"])}


def run(db_path, *, output, audit_output, review_output=None, checked_at=None, previous_path=None, min_records=100):
    ts=checked_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts): raise ValueError("Checked-at must be an ISO UTC timestamp")
    if db_path.open("rb").read(16)!=SQLITE_HEADER:
        raise ValueError("Not SQLite")
    connection=sqlite3.connect(f"file:{db_path.resolve()}?mode=ro&immutable=1",uri=True)
    try:rows=italy_rows(connection,min_records=min_records)
    finally:connection.close()
    release,audit,review=extract(rows,ts)
    old=json.loads(previous_path.read_text(encoding="utf8")) if previous_path and previous_path.exists() else None
    release,retained=merge_previous(release,old)
    audit.update(retained)
    if not release["crags"] or len(release["routes"])<10:
        raise ValueError("Not enough route-rich records; fail closed")
    dump(output,release)
    dump(audit_output,audit)
    if review_output:dump(review_output,{"schemaVersion":1,"review":review})
    return release,audit


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sqlite",type=Path,required=True)
    cli.add_argument("--output",type=Path,default=Path("build/climbing-rich-g0/openclimbing-route-rich.json"))
    cli.add_argument("--audit-output",type=Path,default=Path("build/climbing-rich-g0/openclimbing-audit.json"))
    cli.add_argument("--review-output",type=Path,default=Path("build/climbing-rich-g0/openclimbing-review.json"))
    cli.add_argument("--previous",type=Path)
    cli.add_argument("--retrieved-at")
    args=cli.parse_args()
    release,audit=run(args.sqlite,output=args.output,audit_output=args.audit_output,
                       review_output=args.review_output,
                       checked_at=args.retrieved_at,previous_path=args.previous)
    print(json.dumps({"richCrags":release["richCragCount"],
        "linkedNamedGradedRoutes":len(release["routes"]),
        "allItalySourceRoutes":release["sourceRoutesSeen"],
        "routesWithSomeGrade":release["sourceRoutesWithGrade"],
        "heldForReview":audit["routesHeldForReview"],"G2":0},ensure_ascii=False))


if __name__=="__main__":
    main()
