#!/usr/bin/env python3
"""Source-only adaptive climbing-site candidates from existing OSM inventory.

Never publishes canonical sites, changes route parents, invents grades, or
discards orphan/singleton crags. The immutable national SQLite is read-only.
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

EARTH_M = 6371008.8
INVENTORY_CHANNEL = "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
SITE_SCHEMA = "cimabecco.climbing-site-adaptive-candidates.g0.v1"
OSM_KEY = re.compile(r"^osm:(node|way|relation):([1-9]\d*)$")
SECTOR_NAME = re.compile(r"^(?:settore|sector|parete|placche|blocco)\b", re.IGNORECASE)
GEOM_BOUND = (35.0, 49.0, 5.0, 20.0)


def distance_m(a, b):
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlon / 2)**2
    return 2 * EARTH_M * math.asin(min(1, math.sqrt(h)))


def inventory_rows(blob):
    if (not isinstance(blob, dict) or blob.get("releaseChannel") != INVENTORY_CHANNEL
            or blob.get("sourceOnlyCatalogue") is not True
            or blob.get("seoIndexable") is not False
            or not isinstance(blob.get("records"), list)
            or blob.get("recordCount") != len(blob["records"])):
        raise ValueError("Unexpected incomplete/unsafe source inventory")
    rows = blob["records"]
    if not rows:
        raise ValueError("Empty inventory")
    seen = set()
    for row in rows:
        sid = row.get("id") if isinstance(row, dict) else None
        if (not isinstance(sid, str) or not OSM_KEY.fullmatch(sid)
                or sid in seen or row.get("qualityGate") != "G0"
                or row.get("sourceKind") not in {"area", "crag", "route", "route_top"}):
            raise ValueError("Invalid/duplicated original OSM object")
        seen.add(sid)
        lat, lon = row.get("lat"), row.get("lng")
        if (type(lat) not in (float, int) or type(lon) not in (float, int)
                or not(GEOM_BOUND[0] <= lat <= GEOM_BOUND[1])
                or not(GEOM_BOUND[2] <= lon <= GEOM_BOUND[3])):
            raise ValueError(f"Invalid coordinates for {sid}")
    return rows


def explicit_site_relations(connection):
    """Only site relations already selected in index v1; v2 extraction is separate."""
    if connection is None:
        return {}, {"available": False, "indexedSiteRelations": 0,
                    "warning": "National index unavailable"}
    meta = dict(connection.execute("SELECT key,value FROM metadata"))
    if json.loads(meta.get("schema", "null")) != "cimabecco.osm-national-source-index.g0.v1":
        raise ValueError("Unknown national SQLite index schema")
    site_relations = {}
    for oid, name, raw in connection.execute(
        "SELECT osm_id,name,tags_json FROM objects WHERE kind='relation'"
    ):
        tags = json.loads(raw)
        if (tags.get("type") == "site" and tags.get("site") == "climbing"):
            ident = f"osm:relation:{oid}"
            site_relations[ident] = {"id": ident, "name": name,
                                     "directMembers": []}
    # Do not issue unbounded queries for every source item.
    for parent, kind, child in connection.execute(
        "SELECT relation_osm_id,member_kind,member_osm_id FROM relation_members"
    ):
        key = f"osm:relation:{parent}"
        if key in site_relations and kind in {"n", "w", "r"}:
            k = {"n": "node", "w": "way", "r": "relation"}[kind]
            site_relations[key]["directMembers"].append(f"osm:{k}:{child}")
    return site_relations, {
        "available": True, "indexedSiteRelations": len(site_relations),
        "warning": "Index v1 may omit type=site/site=climbing relations lacking selected climbing tags",
    }


def adaptive_labels(units, *, min_cluster_size=2, min_samples=2):
    """HDBSCAN hierarchy with haversine metric, no national epsilon/radius."""
    if not units:
        return []
    if len(units) < min_cluster_size:
        return [-1] * len(units)
    from sklearn.cluster import HDBSCAN
    coordinates = [[math.radians(r["lat"]), math.radians(r["lng"])] for r in units]
    algo = HDBSCAN(min_cluster_size=min_cluster_size, min_samples=min_samples,
                   metric="haversine", algorithm="ball_tree",
                   cluster_selection_method="leaf")
    return [int(x) for x in algo.fit_predict(coordinates)]


class UnionFind:
    def __init__(self, size):
        self.parent = list(range(size))

    def find(self, i):
        while i != self.parent[i]:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def join(self, i, j):
        a, b = self.find(i), self.find(j)
        if a != b:
            self.parent[max(a, b)] = min(a, b)


def common_named_parent(members, by_id, *, kind):
    arrays = [
        set(r.get("uniqueCragParentSourceIds") if kind == "crag" else
            r.get("uniqueAreaParentSourceIds") or [])
        for r in members
    ]
    if not arrays:
        return []
    ids = set.intersection(*arrays)
    return [(key, by_id[key]["name"]) for key in sorted(ids)
            if key in by_id and by_id[key].get("name")]


def candidate_name(members, relations, by_id):
    """Prefer original named mother, never mint a toponym from proximity."""
    member_ids = set(r["id"] for r in members)
    direct = [
        v for v in relations.values()
        if v["name"] and len(member_ids.intersection(v["directMembers"])) >= 2
    ]
    if len(direct) == 1:
        return direct[0]["name"], "osm_site_relation", [direct[0]["id"]]
    if len(direct) > 1:
        return None, "multiple_osm_site_names", [x["id"] for x in direct]
    parents = common_named_parent(members, by_id, kind="crag")
    if len(parents) == 1:
        return parents[0][1], "shared_parent_crag", [parents[0][0]]
    parents = common_named_parent(members, by_id, kind="area")
    if len(parents) == 1:
        return parents[0][1], "shared_area_local_cluster_candidate", [parents[0][0]]
    original_names = sorted(set(
        r["name"].strip() for r in members
        if isinstance(r.get("name"), str) and r["name"].strip()
    ))
    # Text-only candidate: keep the exact shared prefix already present in
    # original names, but never treat it as a verified site name.
    if len(original_names) > 1:
        prefixes = [
            re.split(r"\s+[-–—]\s+|:\s+|,\s*(?=settore\b|sector\b|parete\b)",
                     name, maxsplit=1, flags=re.IGNORECASE)[0].strip()
            for name in original_names
        ]
        if (len(set(p.casefold() for p in prefixes)) == 1
                and len(prefixes[0]) >= 5
                and not SECTOR_NAME.search(prefixes[0])
                and any(name != prefixes[0] for name in original_names)):
            return prefixes[0], "shared_original_name_prefix_unverified", []
    if len(original_names) == 1 and not SECTOR_NAME.search(original_names[0]):
        return original_names[0], "source_crag_name_only", []
    if len(members) == 1 and len(original_names) == 1:
        return original_names[0], "single_source_crag_name", []
    return None, ("multiple_distinct_crag_names" if len(original_names)>1
                  else "unresolved_site_name"), []


def grouping(rows, source_sites, *, min_cluster_size=2, min_samples=2):
    """Candidate output, not canonical identity. No fixed distance cutoff."""
    by_id = {r["id"]: r for r in rows}
    units = sorted((r for r in rows if r["sourceKind"] == "crag"),
                   key=lambda r: r["id"])
    ids = {r["id"]: i for i, r in enumerate(units)}
    labels = adaptive_labels(units, min_cluster_size=min_cluster_size,
                             min_samples=min_samples)
    union = UnionFind(len(units))
    buckets = defaultdict(list)
    for i, label in enumerate(labels):
        buckets[("cluster", label) if label >= 0 else ("singleton", i)].append(i)
    for bucket in buckets.values():
        for idx in bucket[1:]:
            union.join(bucket[0], idx)
    # Original crag-in-crag nesting is source fact; keep source link.
    explicit_crag_pairs = 0
    for i, unit in enumerate(units):
        for pid in unit.get("uniqueCragParentSourceIds") or []:
            if pid in ids and pid != unit["id"]:
                union.join(i, ids[pid])
                explicit_crag_pairs += 1
    # OSM site relations: direct membership is stronger than density.
    site_relations_with_members = 0
    for site in source_sites.values():
        loc = sorted(ids[sid] for sid in site["directMembers"] if sid in ids)
        if len(loc) >= 2:
            site_relations_with_members += 1
            for idx in loc[1:]:
                union.join(loc[0], idx)
    grouped = defaultdict(list)
    for i, unit in enumerate(units):
        grouped[union.find(i)].append(unit)
    # Stable report IDs are ephemeral, NOT canonical ids.
    raw_groups = sorted(grouped.values(),
                        key=lambda cluster: min(r["id"] for r in cluster))
    source_to_group = {}
    candidates = []
    for seq, members in enumerate(raw_groups, 1):
        c_id = f"candidate:{seq:05}"
        pts = [(r["lat"], r["lng"]) for r in members]
        medoid = min(range(len(pts)), key=lambda i: (
            sum(distance_m(pts[i], p) for p in pts),
            members[i]["id"]))
        longest = max((distance_m(p, q) for i, p in enumerate(pts)
                       for q in pts[i+1:]), default=0.0)
        farthest = max((distance_m(pts[medoid], p) for p in pts), default=0.0)
        name, evidence, anchors = candidate_name(members, source_sites, by_id)
        original_names = sorted(set(r["name"] for r in members if r.get("name")))
        conflicting = (evidence in {"multiple_osm_site_names",
                                     "multiple_distinct_crag_names"})
        unverified_prefix = evidence == "shared_original_name_prefix_unverified"
        over_extended = len(members) >= 3 and longest > 2000
        reasons = (
            (["different_source_names"] if conflicting else []) +
            (["shared_name_prefix_only"] if unverified_prefix else []) +
            (["wide_geographic_span_qa"] if over_extended else []) +
            (["site_name_missing"] if not name else [])
        )
        status = ("review_evidence" if reasons and not (len(members)==1 and name)
                  else "named_source_candidate" if name
                  else "unnamed_spatial_candidate")
        source_crag_ids = [m["id"] for m in members]
        for sid in source_crag_ids:
            source_to_group[sid] = c_id
        candidates.append({
            "id": c_id, "nameCandidate": name, "nameEvidence": evidence,
            "evidenceSourceIds": anchors,
            "status": status, "reviewReasons": reasons,
            "cragCount": len(members),
            "sourceCragIds": source_crag_ids,
            "sourceCragNames": original_names[:36],
            "coordinates": {"lat": members[medoid]["lat"],
                            "lng": members[medoid]["lng"]},
            "maxMedoidDistanceM": round(farthest,1),
            "maxSpanM": round(longest,1),
            "siteRelationIds": sorted(sid for sid, site in source_sites.items()
                if set(site["directMembers"]).intersection(source_crag_ids)),
            "routeCountByExplicitCrag": 0,
            "gradedRouteCount": 0,
            "routeExamples": [],
            "possibleOverExtendedCluster": over_extended,
            "qualityGate": "G0", "canonicalId": None,
            "seoIndexable": False,
        })
    by_group = {c["id"]: c for c in candidates}
    route_assignment = Counter()
    route_ids = set()
    for row in rows:
        if row["sourceKind"] != "route":
            continue
        rid = row["id"]
        route_ids.add(rid)
        parents = row.get("uniqueCragParentSourceIds") or []
        groups = set(source_to_group[p] for p in parents if p in source_to_group)
        if len(groups)==1:
            target = by_group[next(iter(groups))]
            target["routeCountByExplicitCrag"] += 1
            if row.get("gradeReported"):
                target["gradedRouteCount"] += 1
            if len(target["routeExamples"]) < 6:
                target["routeExamples"].append({
                    "id": rid, "name": row.get("name"),
                    "gradeReported": row.get("gradeReported")})
            route_assignment["singleSiteThroughSourceCrag"] += 1
        elif len(groups)>1:
            route_assignment["multipleCandidateSites"] += 1
        elif row.get("uniqueAreaParentSourceIds"):
            route_assignment["areaOnlyOrNoKnownCrag"] += 1
        else:
            route_assignment["noConfirmedCragParent"] += 1
    assert sum(route_assignment.values()) == len(route_ids)
    assert sum(c["cragCount"] for c in candidates) == len(units)
    assert sum(c["routeCountByExplicitCrag"] for c in candidates) == \
        route_assignment["singleSiteThroughSourceCrag"]
    status = Counter(c["status"] for c in candidates)
    study = {}
    for term in ["rocca pendice", "lumignano", "arco", "finale"]:
        matching = sorted((u for u in units if term in
                           str(u.get("name") or "").casefold()),
                          key=lambda x: x["id"])
        study[term] = {
            "cragWithMatchingName": len(matching),
            "candidateIds": sorted(set(source_to_group[u["id"]]
                                       for u in matching)),
            "examples": [{"id":u["id"],"name":u.get("name")}
                         for u in matching[:10]],
        }
    # QA-only benchmark around the documented Rocca Pendice peak; not a
    # site seed, cluster radius, canonical identity, or climbing access point.
    peak = (45.3375, 11.685225)
    near_rocca = sorted(
        [(u, round(distance_m(peak,(u["lat"],u["lng"])),1))
         for u in units if distance_m(peak,(u["lat"],u["lng"])) <= 1800],
        key=lambda item:(item[1],item[0]["id"]))
    study["rocca_pendice_geographical_qa"] = {
        "referencePoint": {"lat":peak[0], "lng":peak[1],
                           "kind":"approximate_peak_not_crag_or_access",
                           "reference":"https://it.wikipedia.org/wiki/Rocca_Pendice"},
        "inspectionRadiusMeters":1800,
        "inspectionOnlyNotClusteringThreshold": True,
        "cragsInInspectionArea":len(near_rocca),
        "candidateIds":sorted(set(source_to_group[u["id"]] for u,_ in near_rocca)),
        "nearbySourceCrags":[{"id":u["id"],"name":u.get("name"),
                             "distanceFromApproxPeakM":dist,
                             "candidateId":source_to_group[u["id"]]}
                            for u,dist in near_rocca[:25]],
    }
    return candidates, {
        "sourceCountByKind": dict(sorted(Counter(r["sourceKind"] for r in rows).items())),
        "cragInputsToClustering": len(units),
        "siteCandidates": len(candidates),
        "multiCragCandidates": sum(c["cragCount"]>1 for c in candidates),
        "singletonCandidates": sum(c["cragCount"]==1 for c in candidates),
        "namedCandidates": sum(bool(c["nameCandidate"]) for c in candidates),
        "namedFromVerifiedSourceReferenceOnly": sum(
            bool(c["nameCandidate"]) and
            c["nameEvidence"] not in {"shared_original_name_prefix_unverified"}
            for c in candidates),
        "namedFromPrefixUnverified": sum(
            c["nameEvidence"]=="shared_original_name_prefix_unverified"
            for c in candidates),
        "candidateStatusCounts": dict(sorted(status.items())),
        "possibleOverExtendedClusters": sum(c["possibleOverExtendedCluster"]
                                            for c in candidates),
        "candidatesWithReviewReasons": sum(bool(c["reviewReasons"]) for c in candidates),
        "routesByExplicitCragGrouping": dict(sorted(route_assignment.items())),
        "sourceCragCragParentLinksUsed": explicit_crag_pairs,
        "sourceSiteRelationsGroupingMultipleCrags": site_relations_with_members,
        "caseStudies": study,
    }


def run(inventory, index, out, geojson, *, params=(2,3,4)):
    payload = json.loads(inventory.read_text(encoding="utf8"))
    rows = inventory_rows(payload)
    if out.exists() or geojson.exists():
        raise FileExistsError("Refusing to overwrite an existing audit")
    if index is None:
        relation_lookup, provenance = explicit_site_relations(None)
    else:
        with sqlite3.connect(f"file:{index.resolve()}?mode=ro", uri=True) as db:
            relation_lookup, provenance = explicit_site_relations(db)
    candidates, summary = grouping(rows, relation_lookup)
    sweeps = {}
    support = {}
    for min_size in params:
        if min_size == 2:
            sweeps["minClusterSize2"] = {
                "siteCandidates":summary["siteCandidates"],
                "multiCragCandidates":summary["multiCragCandidates"]}
            support[2] = {frozenset(c["sourceCragIds"]) for c in candidates}
        else:
            other, result = grouping(rows, relation_lookup,
                                     min_cluster_size=min_size,
                                     min_samples=2)
            support[min_size] = {frozenset(c["sourceCragIds"]) for c in other}
            sweeps[f"minClusterSize{min_size}"] = {
                "siteCandidates": result["siteCandidates"],
                "multiCragCandidates": result["multiCragCandidates"]}
    if support:
        summary["exactCandidateSetsStableAcrossAllParameters"] = len(
            set.intersection(*support.values()))
        if 2 in support and 3 in support:
            summary["exactCandidateSetsStableAtMinSize2And3"] = len(
                support[2] & support[3])
        summary["parameterSensitivityRequiresReview"] = (
            len({v["siteCandidates"] for v in sweeps.values()}) > 1)
    report = {
        "schema": SITE_SCHEMA,
        "inputSha256": hashlib.sha256(inventory.read_bytes()).hexdigest(),
        "computedAtUtc": datetime.now(timezone.utc).isoformat(),
        "clustering": {
            "method": "scikit-learn HDBSCAN haversine leaf",
            "maxDistanceThresholdMeters": None,
            "twoKilometerFlagIsQADiagnosticNotClusterCutoff": True,
            "parameters": {"minClusterSize": 2, "minSamples": 2},
            "sensitivity": sweeps,
        },
        "nationalIndexSiteRelations": provenance,
        "summary": summary,
        "siteCandidates": candidates,
        "quality": {
            "sourceItemsPreserved": len(rows),
            "canonicalSitesCreated": 0,
            "routeParentsChanged": 0,
            "oldRecordsDeleted": 0,
            "seoIndexable": False,
            "displayReady": False,
            "sourceOnly": True,
        },
        "warnings": [
            "HDBSCAN labels are proposed geographic groups, NOT real-world verified site identity",
            "Many OSM type=site/site=climbing relations may be absent from index v1",
            "Source crag can mean an actual crag or a smaller named sector",
            "Cluster IDs are ephemeral: do not use as canonical IDs or permanent URLs",
            "Do not infer one site from distance alone, especially multiple independent named crags",
            "Original OSM source observations/grades and existing JSON are unchanged",
        ],
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    geojson.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf8")
    geojson.write_text(json.dumps({
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature", "geometry": {
                "type": "Point", "coordinates": [
                    c["coordinates"]["lng"], c["coordinates"]["lat"]]},
            "properties": {
                "id":c["id"], "nameCandidate":c["nameCandidate"],
                "nameEvidence":c["nameEvidence"], "status":c["status"],
                "cragCount":c["cragCount"],
                "routeCountByExplicitCrag":c["routeCountByExplicitCrag"],
                "maxSpanM":c["maxSpanM"], "qualityGate":"G0",
                "seoIndexable":False,
            }} for c in candidates]}, ensure_ascii=False)+"\n",encoding="utf8")
    return report


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--inventory", type=Path,
                   default=Path("public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json"))
    p.add_argument("--national-index", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--geojson", type=Path, required=True)
    a = p.parse_args()
    r = run(a.inventory,a.national_index,a.out,a.geojson)
    print(json.dumps({"summary":r["summary"],
                      "siteRelations":r["nationalIndexSiteRelations"],
                      "sensitivity":r["clustering"]["sensitivity"],
                      "quality":r["quality"]}, ensure_ascii=False,indent=2))


if __name__ == "__main__":
    main()
