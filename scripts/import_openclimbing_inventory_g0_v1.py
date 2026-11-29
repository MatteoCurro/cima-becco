#!/usr/bin/env python3
"""Complete Italy climbing source inventory: original OSM entities and graph evidence.

Bibbia §§13–18,30–31. Keep EVERY area/crag/route/route_top source row, including
unnamed and ungraded routes. Explicit OSM member/parentId links are evidence,
not editorial 'sector' or safe approach assertions. No ferry/ferrata/gym bleed.
Only climbing_features is queried; never import OSM usernames/ticks/private tables.
"""
from __future__ import annotations

import argparse
from collections import Counter,defaultdict
from datetime import datetime,timezone
from pathlib import Path
import json
import re
import sqlite3
if __package__:
    from .import_openclimbing_sqlite_routes_v1 import (
        REQUIRED, SQLITE_HEADER, STAMP, LICENCE, OSM_TYPES,
        name_of, oid, safe_json, grade_field, reported_length,
        valid_coords, dump, signature,
    )
else:
    from import_openclimbing_sqlite_routes_v1 import (
        REQUIRED, SQLITE_HEADER, STAMP, LICENCE, OSM_TYPES,
        name_of, oid, safe_json, grade_field, reported_length,
        valid_coords, dump, signature,
    )

CHANNEL="CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
SOURCE_KINDS=("area","crag","route","route_top")
# Only public, factual OSM tags useful for rock climbing; never notes,
# user IDs, freeform route descriptions, route maps, or copyrighted topos.
TAG_HINT=re.compile(
    r"^(?:wikidata|wikipedia|website|url|ref(?::[a-zA-Z0-9_:-]+)?"
    r"|climbing:[a-zA-Z0-9_:-]+"
    r"|rock|ele|height|natural|geological|access|access:conditional"
    r"|wikimedia_commons(?::path)?|image|mapillary)$"
)
GRADE_TAG=re.compile(r"^climbing:grade:[a-zA-Z0-9_-]+$")
SOURCE_OPTIONAL_COLUMNS=frozenset((
    "line","materials","climbingTypes","inclinations",
    "familyFriendly","routesWithPhoto","hasImages"))
SOURCE_ENRICHMENT_FIELDS=frozenset((
    "sourceGeometryLineCoordinates","sourceMaterialsReported",
    "sourceClimbingTypesReported","sourceInclinationsReported",
    "sourceFamilyFriendlyReported","sourceRoutesWithPhotoReported",
    "sourceHasImagesReported"))

def source_geometry_line(raw):
    """Exact OSM [lon,lat] line; never manufacture pitches or approaches."""
    if not isinstance(raw,str) or len(raw)>100_000:return None
    try:points=json.loads(raw)
    except (ValueError,TypeError):return None
    if not isinstance(points,list) or not 2<=len(points)<=1500:return None
    if not all(isinstance(p,list) and len(p)==2
            and all(type(n) in (int,float) and n==n for n in p)
            and 5<=p[0]<=20 and 35<=p[1]<=49 for p in points):
        return None
    if len({(p[0],p[1]) for p in points})<2:return None
    return points

def source_label_tokens(raw):
    if not isinstance(raw,str) or len(raw)>350:return None
    labels=[x.strip() for x in raw.split(",") if x.strip()]
    if (not labels or len(labels)>12
            or any(len(x)>45 or not re.fullmatch(r"[A-Za-zÀ-ÿ0-9 _:+./()-]+",x)
                   for x in labels)):
        return None
    return list(dict.fromkeys(labels))

def source_columns_facts(row):
    """Read only schema-v12 public metadata columns when actually available."""
    cols=set(row.keys())
    result={}
    if "line" in cols:
        geo=source_geometry_line(row["line"])
        if geo is not None:result["sourceGeometryLineCoordinates"]=geo
    for column,field in (
        ("materials","sourceMaterialsReported"),
        ("climbingTypes","sourceClimbingTypesReported"),
        ("inclinations","sourceInclinationsReported")):
        if column in cols:
            vals=source_label_tokens(row[column])
            if vals:result[field]=vals
    for column,field in (
        ("familyFriendly","sourceFamilyFriendlyReported"),
        ("hasImages","sourceHasImagesReported")):
        if column in cols and row[column] in (0,1):
            result[field]=bool(row[column])
    if ("routesWithPhoto" in cols and type(row["routesWithPhoto"]) is int
            and 0<=row["routesWithPhoto"]<=50000):
        result["sourceRoutesWithPhotoReported"]=row["routesWithPhoto"]
    return result


def tagged_facts(tags):
    """Exact OSM metadata evidence for future source crosswalk, not verified facts.

    Never infer missing grade, sectors, gear, access or relations from text.
    """
    facts={}
    for key,value in sorted(tags.items()):
        if (not isinstance(key,str) or not TAG_HINT.fullmatch(key)
                or not isinstance(value,str) or not value.strip()):
            continue
        if len(facts)>=64:break
        facts[key]=value.strip()[:220]
    return facts



def source_rows(db, *, minimum=100):
    db.row_factory=sqlite3.Row
    cols={r[1] for r in db.execute("PRAGMA table_info(climbing_features)")}
    if not REQUIRED.issubset(cols):
        raise ValueError(f"Climbing SQLite schema drift: missing {sorted(REQUIRED-cols)}")
    if db.execute("PRAGMA quick_check").fetchone()[0]!="ok":
        raise ValueError("Corrupt source SQLite")
    rows=db.execute(
        "SELECT * FROM climbing_features "
        "WHERE lower(countryCode)='it' AND "
        "type IN ('area','crag','route','route_top') "
        "ORDER BY osmType,osmId"
    ).fetchall()
    if len(rows)<minimum:
        raise ValueError("Incomplete Italy source inventory")
    return rows


def relationship_evidence(rows, idx):
    """Build ONLY two exact-source evidence types; never spatial/onomastic joins."""
    parent_relations={
        row["osmId"]:row for row in rows
        if row["osmType"]=="relation" and row["type"] in ("area","crag")
    }
    incoming=defaultdict(dict)
    for parent in parent_relations.values():
        pid=oid(parent)
        for member in safe_json(parent["members"],list):
            if not isinstance(member,dict):continue
            typ,ref=member.get("type"),member.get("ref")
            if typ not in OSM_TYPES or type(ref) is not int or ref<=0:continue
            child=f"osm:{typ}:{ref}"
            if child not in idx or child==pid:continue
            role=member.get("role")
            role=role.strip()[:60] if isinstance(role,str) and role.strip() else None
            incoming[child].setdefault(pid,set()).add(("osm_relation_member",role))
    dangling=0
    for child,row in idx.items():
        parent_id=row["parentId"]
        if type(parent_id) is not int or parent_id<=0:continue
        p=parent_relations.get(parent_id)
        if p is None:
            dangling+=1
            continue
        pid=oid(p)
        if pid!=child:
            incoming[child].setdefault(pid,set()).add(("osm_declared_parent_id",None))
    return incoming,dangling


def build_inventory(rows, checked_at):
    idx={}
    for row in rows:
        if row["type"] not in SOURCE_KINDS:
            raise ValueError("Unsupported row type in climbing inventory")
        sid=oid(row)
        if sid in idx:raise ValueError(f"Duplicate OSM source identity {sid}")
        if not valid_coords(row):
            raise ValueError(f"Invalid Italy locator for {sid}")
        idx[sid]=row
    incoming,dangling=relationship_evidence(rows,idx)
    records=[]
    kinds=Counter()
    route_state=Counter()
    nested_crag=0
    for sid,row in sorted(idx.items()):
        kind=row["type"]
        kinds[kind]+=1
        name=name_of(row)
        tags=safe_json(row["tags"],dict)
        grade,grade_scale,grade_tag=grade_field(row,tags) if kind=="route" else (None,None,None)
        candidates=[]
        for pid,evidences in sorted(incoming.get(sid,{}).items()):
            parent_kind=idx[pid]["type"]
            for method,role in sorted(evidences,key=lambda x:(x[0],x[1] or "")):
                candidates.append({
                    "parentSourceId":pid,"parentSourceKind":parent_kind,
                    "evidenceMethod":method,"memberRoleReported":role,
                })
        unique_parents=sorted({p["parentSourceId"] for p in candidates})
        crag_parents=sorted({p["parentSourceId"] for p in candidates
                             if p["parentSourceKind"]=="crag"})
        area_parents=sorted({p["parentSourceId"] for p in candidates
                             if p["parentSourceKind"]=="area"})
        if kind=="crag" and crag_parents:nested_crag+=1
        status=("multiple_crag_parents_pending_review" if len(crag_parents)>1
                else "single_crag_parent_source_only" if len(crag_parents)==1
                else "area_parent_source_only" if area_parents
                else "no_resolved_osm_parent")
        if kind=="route":
            route_state[status]+=1
            if not name:route_state["route_name_missing"]+=1
            if not grade:route_state["route_grade_missing"]+=1
        length_min=reported_length(row["lengthMin"])
        length_max=reported_length(row["lengthMax"])
        if length_min is not None and length_max is not None and length_min>length_max:
            length_min=length_max=None
        count=row["routeCount"]
        count=count if type(count) is int and 0<=count<=50_000 else None
        declared_parent=row["parentId"]
        declared_parent=declared_parent if type(declared_parent) is int and declared_parent>0 else None
        # Preserve unavailable OSM parent ID for later reconciliation, not as
        # a verified current relationship.
        original_members=[]
        if kind in ("area","crag"):
            for member in safe_json(row["members"],list):
                if not isinstance(member,dict):continue
                typ,ref=member.get("type"),member.get("ref")
                if typ not in OSM_TYPES or type(ref) is not int or ref<=0:continue
                role=member.get("role")
                original_members.append({
                    "sourceId":f"osm:{typ}:{ref}",
                    "roleReported":role.strip()[:60] if isinstance(role,str) and role.strip() else None
                })
        r={
            "id":sid,"sourceKind":kind,"name":name,
            "lat":row["lat"],"lng":row["lon"],
            "pointMethod":"osm_node" if row["osmType"]=="node" else "osm_geometry_center_not_access",
            "gradeReported":grade,"gradeSystemReported":grade_scale,
            "gradeSourceTag":grade_tag,
            "lengthMinReportedM":length_min,"lengthMaxReportedM":length_max,
            "routeCountReported":count,
            "originalSourceTags":tagged_facts(tags),
            "sourceGradeVariants":{k:v for k,v in tagged_facts(tags).items()
                                   if GRADE_TAG.fullmatch(k)},
            **source_columns_facts(row),
            "sourceDeclaredParentRelationOsmId":declared_parent,
            "originalMemberReferences":original_members,
            "parentEvidence":candidates,"uniqueParentSourceIds":unique_parents,
            "uniqueCragParentSourceIds":crag_parents,
            "uniqueAreaParentSourceIds":area_parents,
            "relationStatus":status,
            # A nested 'crag' is a possible sector in OSM, NOT a verified sector.
            "nestedCragSectorCandidate":kind=="crag" and bool(crag_parents),
            "sourceUrl":f"https://www.openstreetmap.org/{row['osmType']}/{row['osmId']}",
            "sourceProvider":"osm","sourceCatalogue":"openclimbing_export",
            "sourceLicence":LICENCE,"sourceCheckedAt":checked_at,
            "qualityGate":"G0","sourceOnly":True,"seoIndexable":False,
            "individualPageAllowed":False,"sectorIdentityVerified":False,
            "accessVerified":False,"safetyVerified":False,
        }
        records.append(r)
    report={
        "total":len(records),"bySourceType":dict(sorted(kinds.items())),
        "sourceRoutes":kinds["route"],
        "routesWithName":sum(bool(r["name"]) for r in records if r["sourceKind"]=="route"),
        "routesWithGrade":sum(bool(r["gradeReported"]) for r in records if r["sourceKind"]=="route"),
        "routesWithUniqueCragParent":route_state["single_crag_parent_source_only"],
        "routesWithMultipleCragParents":route_state["multiple_crag_parents_pending_review"],
        "routesWithOnlyAreaParent":route_state["area_parent_source_only"],
        "routesWithNoResolvedParent":route_state["no_resolved_osm_parent"],
        "routesWithoutName":route_state["route_name_missing"],
        "routesWithoutGrade":route_state["route_grade_missing"],
        "nestedCragsPossibleSectorsNotVerified":nested_crag,
        "unresolvedExternalParentReferences":dangling,
        "allExpectedSourceRowsPreserved":True,
        "noSpatialOrNameBasedParentLinks":True,
        "sectorIdentityAutomaticallyVerified":0,
        "publishedG1":0,"publishedG2":0,"seoPagesCreated":0,
    }
    release={
        "schemaVersion":1,"releaseChannel":CHANNEL,"generatedAt":checked_at,
        "countryCode":"it","sourceOnlyCatalogue":True,
        "seoIndexable":False,"individualPagesAllowed":False,
        "isPublishedG1":False,"isPublishedG2":False,
        "canonicalAtlasEntitiesAdded":0,
        "recordCount":len(records),"sourceSnapshotCount":len(records),
        "sourceTypeCounts":dict(sorted(kinds.items())),
        "records":records,
    }
    return release,report


def merge_additive_source_tags(old, fresh):
    """Import additional factual tags for identical OSM identity/facts.

    Changed values and parent evidence remain in the review queue. A newly
    whitelisted tag does not require manually editing thousands of records.
    """
    volatile={"sourceCheckedAt","sourceTagsCheckedAt","originalSourceTags",
              "sourceGradeVariants"}|SOURCE_ENRICHMENT_FIELDS
    if ({k:v for k,v in old.items() if k not in volatile}
            != {k:v for k,v in fresh.items() if k not in volatile}):
        return None
    old_tags=old.get("originalSourceTags",{})
    new_tags=fresh.get("originalSourceTags",{})
    old_grades=old.get("sourceGradeVariants",{})
    new_grades=fresh.get("sourceGradeVariants",{})
    if not all(isinstance(v,dict) for v in
               (old_tags,new_tags,old_grades,new_grades)):
        return None
    # A removed or modified source tag is a change of facts (especially
    # restrictions/access), never a safe additive metadata migration.
    if (any(key not in new_tags or new_tags[key]!=value
            for key,value in old_tags.items())
            or any(key not in new_grades or new_grades[key]!=value
                   for key,value in old_grades.items())):
        return None
    extra={k:v for k,v in new_tags.items() if k not in old_tags}
    # Existing lines and source-derived flags must never disappear or silently
    # change in the live catalogue; these are source facts too.
    if any(key not in fresh or fresh[key]!=old[key]
           for key in SOURCE_ENRICHMENT_FIELDS if key in old):
        return None
    source_extra={k:fresh[k] for k in SOURCE_ENRICHMENT_FIELDS
                  if k not in old and k in fresh}
    if not extra and not source_extra and old_grades==new_grades:return old
    merged={**old,**source_extra,
            "originalSourceTags":dict(sorted({**old_tags,**extra}.items())),
            "sourceGradeVariants":dict(sorted({**old_grades,**new_grades}.items())),
            "sourceTagsCheckedAt":fresh.get("sourceCheckedAt")}
    return merged


def preserve_previous(current, previous):
    if previous is None:return current,{"previousRetained":0,"changedHeldForReview":[]}
    if (previous.get("releaseChannel")!=CHANNEL
            or previous.get("seoIndexable") is not False
            or previous.get("individualPagesAllowed") is not False
            or previous.get("isPublishedG2") is not False):
        raise ValueError("Unsafe earlier inventory")
    prior=previous.get("records")
    if not isinstance(prior,list) or previous.get("recordCount")!=len(prior):
        raise ValueError("Invalid earlier inventory count")
    before={}
    for r in prior:
        if not isinstance(r,dict) or not isinstance(r.get("id"),str) or r["id"] in before:
            raise ValueError("Invalid or duplicate previous ID")
        before[r["id"]]=r
    merged=dict(before)
    held=[]
    enriched=[]
    for r in current["records"]:
        old=before.get(r["id"])
        if old is None:
            merged[r["id"]]=r
        elif signature(old)!=signature(r):
            extension=merge_additive_source_tags(old,r)
            if extension is not None:
                merged[r["id"]]=extension
                if extension is not old:enriched.append(r["id"])
            else:
                held.append({"id":r["id"],"reason":"changed_source_fields_or_parent_links"})
    records=[merged[k] for k in sorted(merged)]
    current["records"]=records
    current["recordCount"]=len(records)
    current["sourceTypeCounts"]=dict(sorted(Counter(r["sourceKind"] for r in records).items()))
    if records==prior:current["generatedAt"]=previous["generatedAt"]
    return current,{"previousRetained":len(prior),
                    "sourceTagsSafelyExtended":len(enriched),
                    "changedHeldForReview":held}


def run(source, *, output, audit_output, checked_at=None, previous_path=None,minimum=100):
    ts=checked_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts):raise ValueError("Expected exact UTC checked-at timestamp")
    if source.open("rb").read(16)!=SQLITE_HEADER:
        raise ValueError("Invalid SQLite signature")
    db=sqlite3.connect(f"file:{source.resolve()}?mode=ro&immutable=1",uri=True)
    try:rows=source_rows(db,minimum=minimum)
    finally:db.close()
    release,audit=build_inventory(rows,ts)
    old=json.loads(previous_path.read_text(encoding="utf8")) if previous_path and previous_path.is_file() else None
    release,retained=preserve_previous(release,old)
    audit.update(retained)
    if release["recordCount"]<minimum:
        raise ValueError("Inventory incomplete; do not publish")
    dump(output,release)
    dump(audit_output,audit)
    return release,audit


def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sqlite",required=True,type=Path)
    cli.add_argument("--output",type=Path,
                     default=Path("build/climbing-rich-g0/openclimbing-all-sources-g0.json"))
    cli.add_argument("--audit-output",type=Path,
                     default=Path("build/climbing-rich-g0/all-sources-audit.json"))
    cli.add_argument("--previous",type=Path)
    cli.add_argument("--retrieved-at")
    args=cli.parse_args()
    release,audit=run(args.sqlite,output=args.output,audit_output=args.audit_output,
                      previous_path=args.previous,
                      checked_at=args.retrieved_at)
    print(json.dumps({"sourceRecords":release["recordCount"],
                      "routes":audit["sourceRoutes"],"graded":audit["routesWithGrade"],
                      "nestedCragSectorCandidates":audit["nestedCragsPossibleSectorsNotVerified"],
                      "reviewedParentLinks":0},ensure_ascii=False))


if __name__=="__main__":
    main()
