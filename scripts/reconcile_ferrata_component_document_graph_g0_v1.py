#!/usr/bin/env python3
"""Crosswalk Geofabrik source components ↔ source documents, never automatic sameAs.

Consumes two existing independent G0 reports, no scraping or recomputation of
national PBF. Exact OSM IDs and physical node topology are source evidence;
name and official-tour-point proximity are review-only. Outdooractive excluded.
See AGENTS.md and MODELLO_METADATI_E_LAYOUT.md §§1,12,30-32.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlparse

SCHEMA = "cimabecco.ferrata-national-component-source-crosswalk.g0.v1"
TOPOLOGY_SCHEMA = "cimabecco.ferrata-geofabrik-national-relations.g0.v1"
REVIEW_CHANNEL = "FERRATA_NATIONAL_SOURCE_CROSSWALK_G0_V1"
EXPECTED_DOC_FAMILIES = {
    "vieferrate_article": 249, "veneto_ferrata_2016": 54,
    "veneto_equipped_2016": 28, "veneto_amendment_2022": 8,
    "cortina_article": 26, "atlas_g2_anchor": 17,
}
STOP = frozenset("""via vie ferrata ferrate klettersteig klettersteige
    sentiero sentieri attrezzato attrezzata attrezzati attrezzate
    percorso percorsi itinerario itinerari route trail ruta
    monte mont monti cima cime cimae alpe alta alto valle val
    del dello della delle degli dei di da de a al allo alla alle
    il la lo le gli un una e ed su nel nella per con von der die
    nuovo nuova vecchio variante strada numero nord sud est ovest""".split())
DOC_FAMILIES = set(EXPECTED_DOC_FAMILIES)
MAX_PER_SOURCE = 15


def normalize(value):
    raw = unicodedata.normalize("NFKD", str(value or "").casefold())
    plain = "".join(c for c in raw if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", plain))


def tokens(value):
    return frozenset(x for x in normalize(value).split()
                     if len(x) >= 3 and x not in STOP)


def haversine_km(lon, lat, lng, latitude):
    dy = math.radians(latitude - lat)
    dx = math.radians(lng - lon)
    a = (math.sin(dy / 2) ** 2 + math.cos(math.radians(lat))
         * math.cos(math.radians(latitude)) * math.sin(dx / 2) ** 2)
    return round(12742.0176 * math.asin(min(1, math.sqrt(a))), 2)


def distinct_name_evidence(source_name, target_name, frequency):
    left, right = tokens(source_name), tokens(target_name)
    common = left & right
    if not common:
        return None
    # Distinctive names only; 'Ferrata' or 'Sentiero' never identifies a site.
    if len(left) == len(right) == 1 and len(next(iter(common))) < 5:
        return None
    if left == right and (len(left) >= 2 or len(next(iter(left))) >= 5):
        return {"rank": 90, "reason": "exact_distinctive_source_name",
                "sharedTokens": sorted(common)}
    similarity = len(common) / len(left | right)
    if len(common) >= 2 and similarity >= .5:
        return {"rank": 65, "reason": "multiple_distinctive_name_tokens",
                "sharedTokens": sorted(common)}
    strong = [t for t in common if len(t) >= 7 and frequency.get(t, 0) <= 3]
    if strong and similarity >= .33:
        return {"rank": 35, "reason": "rare_distinctive_name_token_review",
                "sharedTokens": sorted(strong)}
    return None


def check_contract(topology, review, strict=True):
    if (topology.get("schema") != TOPOLOGY_SCHEMA or
        topology.get("qualityGate") != "G0" or topology.get("isPublished") is not False
        or topology.get("routingAllowed") is not False
        or topology.get("canonicalFerrataSameAsVerified") != 0):
        raise ValueError("Unexpected original Geofabrik G0 topology contract")
    if (review.get("releaseChannel") != REVIEW_CHANNEL or
        review.get("qualityGate") != "G0" or review.get("isPublished") is not False
        or review.get("sameAsCrossSourceVerified") != 0):
        raise ValueError("Unexpected national documentary G0 identity contract")
    if not topology.get("sourcePbfSha256") or len(topology["sourcePbfSha256"]) != 64:
        raise ValueError("Missing pinned Geofabrik source digest")
    component_rows = topology.get("exactNodeSourceComponents", [])
    source_ways = topology.get("physicalSourceWays", [])
    rel_rows = topology.get("ferrataRelatedSourceRelations", [])
    sources = review.get("sourceRecords", [])
    pairs = review.get("candidatePairs", [])
    if (len(source_ways) != topology["counts"]["physicalWayCandidates"]
        or len(component_rows) != topology["counts"]["sourceOnlyTechnicalWayComponents"]
        or len(rel_rows) != topology["counts"]["allRelevantSourceRelations"]
        or len(sources) != review["counts"]["sourceRowsTotal"]
        or len(pairs) != review["counts"]["reviewCandidatePairs"]):
        raise ValueError("Source records/geometry changed since G0 reports")
    if strict:
        if len(source_ways) != 1243 or len(component_rows) != 664 or len(rel_rows) != 409:
            raise ValueError("National Geofabrik baseline changed; diff first")
        actual = Counter(r["family"] for r in sources if r["family"] in DOC_FAMILIES)
        if actual != EXPECTED_DOC_FAMILIES:
            raise ValueError("Document family baseline changed; diff first")


def build(topology, review, *, strict=True):
    check_contract(topology, review, strict=strict)
    ways = {}
    for row in topology["physicalSourceWays"]:
        oid = row["osmId"]
        if oid in ways or row["sourceId"] != f"osm:way:{oid}":
            raise ValueError("Invalid/duplicate OSM physical way identity")
        ways[oid] = row
    comps = {}
    membership = {}
    for row in topology["exactNodeSourceComponents"]:
        cid, ids = row["sourceComponentId"], row["wayOsmIds"]
        if cid in comps or not ids or len(ids) != len(set(ids)) or ids != sorted(ids):
            raise ValueError("Duplicate, unordered or empty source component")
        for wid in ids:
            if wid not in ways or wid in membership or ways[wid]["sourceComponentId"] != cid:
                raise ValueError("Source node-connected component does not partition physical ways")
            membership[wid] = cid
        comps[cid] = row
    if set(ways) != set(membership):
        raise ValueError("Lost physical way from connected component graph")

    relations = {}
    comp_rel = defaultdict(set)
    edges = []
    for row in topology["ferrataRelatedSourceRelations"]:
        rid = row["sourceId"]
        if rid in relations or rid != f"osm:relation:{row['osmId']}":
            raise ValueError("Invalid/duplicate OSM relation")
        relations[rid] = row
        # Preserve *every* direct OSM member, including node, ordinary
        # path, nested relation, original order, forward/backward role and
        # missing-index state. A hiking-tour way is never promoted to ferrata.
        technical = set(row["physicalFerrataWayOsmIds"])
        actual_physical = []
        previous_ordinal = -1
        original_members = row.get("originalMembership")
        if not isinstance(original_members, list):
            raise ValueError("Source relation lost original OSM member ordering")
        for member in original_members:
            ordinal = member.get("ordinal")
            sid = member.get("sourceId")
            if type(ordinal) is not int or ordinal <= previous_ordinal:
                raise ValueError("Invalid original OSM relation member ordering")
            previous_ordinal = ordinal
            if not isinstance(sid, str) or not re.fullmatch(
                    r"osm:(way|node|relation):[1-9][0-9]*", sid):
                raise ValueError("Invalid original OSM member source ID")
            kind = sid.split(":")[1]
            if kind == "way":
                oid = int(sid.rsplit(":", 1)[1])
                if oid in technical:
                    if oid not in membership:
                        raise ValueError("Missing indexed technical way in relation")
                    cid = membership[oid]
                    comp_rel[cid].add(rid)
                    actual_physical.append(oid)
                    relation_kind = "osm_relation_direct_technical_way_member"
                else:
                    relation_kind = "osm_relation_non_technical_or_unclassified_member"
            elif kind == "relation":
                relation_kind = "osm_nested_relation_member"
            else:
                relation_kind = "osm_node_member_of_relation_source_only"
            edges.append({"from": rid, "to": sid, "kind": relation_kind,
                          "originalMemberOrdinal": ordinal,
                          "originalMemberRole": member.get("originalRole") or "",
                          "originalMemberIndexed": member.get("indexed") is True,
                          "originalSourceCategory": member.get("sourceCategory"),
                          "evidence": "exact_original_osm_relation_member_id",
                          "sourceOnly": True, "samePhysicalFerrataVerified": False})
        if sorted(actual_physical) != sorted(row["physicalFerrataWayOsmIds"]):
            raise ValueError("OSM relation member export differs from original technical way list")
    for wid, cid in sorted(membership.items()):
        edges.append({"from": f"osm:way:{wid}", "to": cid,
                      "kind": "osm_way_part_of_exact_node_connected_source_component",
                      "evidence": "same_original_osm_node_id_provenance",
                      "sourceOnly": True, "samePhysicalFerrataVerified": False})

    source_components = []
    by_name = defaultdict(set)
    frequency = Counter()
    for cid, component in sorted(comps.items()):
        names = []
        name_ids = set()
        original_grades = set()
        bounds = []
        total_mapped_2d = 0.0
        for wid in component["wayOsmIds"]:
            way = ways[wid]
            if way.get("nameOriginal") and (way["nameOriginal"], way["sourceId"]) not in name_ids:
                names.append({"value": way["nameOriginal"], "sourceId": way["sourceId"],
                              "nameRole": "physical_way_tagged_name"})
                name_ids.add((way["nameOriginal"], way["sourceId"]))
            if way.get("originalGrade") is not None:
                original_grades.add(str(way["originalGrade"]))
            if way.get("bbox"):
                bounds.append(way["bbox"])
            if way.get("sourceMapped2dLengthM") is not None:
                total_mapped_2d += way["sourceMapped2dLengthM"]
        for rid in sorted(comp_rel[cid]):
            relation = relations[rid]
            # Non-technical hiking tour title is not a physical ferrata alias!
            if (relation["declaresFerrataRoute"] and
                relation["sourceComponentIds"] == [cid] and
                relation.get("nameOriginal")):
                names.append({"value": relation["nameOriginal"], "sourceId": rid,
                              "nameRole": "single_component_declared_ferrata_relation_name"})
        bbox = ([min(b[0] for b in bounds), min(b[1] for b in bounds),
                 max(b[2] for b in bounds), max(b[3] for b in bounds)]
                if bounds else None)
        summary = {
            "sourceComponentId": cid, "sourceWayIds": [f"osm:way:{x}" for x in component["wayOsmIds"]],
            "wayCount": component["wayCount"],
            "sourceParentRelationIds": sorted(comp_rel[cid]),
            "sourceDeclaredFerrataRelationIds": sorted(
                rid for rid in comp_rel[cid] if relations[rid]["declaresFerrataRoute"]),
            "originalNamesWithProvenance": names,
            "originalOSMGrades": sorted(original_grades),
            "hasMultipleDifferentOSMGrades": len(original_grades) > 1,
            "bbox": bbox, "sourceMapped2dLengthM": round(total_mapped_2d, 1),
            "technicalDevelopmentM": None,
            "exactNodeConnected": True,
            "physicalFerrataIdentityVerified": False,
            "atlasId": None, "routingAllowed": False, "qualityGate": "G0",
        }
        source_components.append(summary)
        for entry in names:
            for tok in tokens(entry["value"]):
                by_name[tok].add(cid)
    frequency = Counter({term: len(sources) for term, sources in by_name.items()})
    by_comp_id = {c["sourceComponentId"]: c for c in source_components}

    source_index = {}
    for r in review["sourceRecords"]:
        sid = r["sourceId"]
        if sid in source_index:
            raise ValueError("Duplicate source record in national ledger")
        source_index[sid] = r
    direct_pair_index = defaultdict(list)
    for pair in review["candidatePairs"]:
        l, r = pair["leftSourceId"], pair["rightSourceId"]
        if l not in source_index or r not in source_index or l == r:
            raise ValueError("Bad source pair reference")
        direct_pair_index[l].append((r, pair))
        direct_pair_index[r].append((l, pair))

    # Convert source keys to exact components only when the key refers to a
    # tagged physical way, or a *single-component declared ferrata* relation.
    # Never extend a name match through a hiking tour or ambiguous relation.
    def components_for_osm_source(source_id):
        m = re.fullmatch(r"osm:way:([1-9][0-9]*)", source_id)
        if m:
            cid = membership.get(int(m.group(1)))
            return [cid] if cid else []
        row = relations.get(source_id)
        if (row and row["declaresFerrataRoute"]
            and len(row["sourceComponentIds"]) == 1):
            return list(row["sourceComponentIds"])
        return []

    # An official G2 dossier point is a *tour reference*, not the cable entry.
    def reference_distance(doc, component):
        point = doc.get("geo")
        bbox = component["bbox"]
        if not isinstance(point, dict) or not bbox:
            return None
        lat, lng = point.get("lat"), point.get("lng")
        if type(lat) not in (float, int) or type(lng) not in (float, int):
            return None
        return haversine_km((bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2, lng, lat)

    documents = []
    verified_osm_component_edges = 0
    for doc in sorted((r for r in source_index.values() if r["family"] in DOC_FAMILIES),
                      key=lambda x: (x["family"], x["sourceId"])):
        matches = {}
        def add(cid, evidence, source_ref, reason, rank, shared):
            if cid not in by_comp_id:
                raise ValueError("Unknown technical component in review")
            pair = matches.setdefault(cid, {
                "sourceComponentId": cid, "rankForTriageOnly": 0,
                "sharedDistinctiveTerms": set(), "evidence": set(),
                "originalOsmNameSourceIds": set(), "officialTourReferenceDistanceKm": None,
                "sameFerrataVerified": False, "sameAsAtlasVerified": False,
                "routingAllowed": False})
            pair["rankForTriageOnly"] = max(pair["rankForTriageOnly"], rank)
            pair["sharedDistinctiveTerms"].update(shared)
            pair["evidence"].add(evidence + ":" + reason)
            pair["originalOsmNameSourceIds"].add(source_ref)

        # Existing source-to-source document name hypotheses remain review only.
        for other_id, pair in direct_pair_index[doc["sourceId"]]:
            candidate_components = components_for_osm_source(other_id)
            for cid in candidate_components:
                reason = "+".join(pair.get("evidence") or ["previous_documentary_candidate"])
                add(cid, "preexisting_source_review", other_id, reason,
                    20, pair.get("sharedDistinctiveTokens", []))

        # New declared ferrata route aliases + physical way names, which can
        # exist only in the larger Geofabrik national index (not OpenClimbing).
        query_terms = tokens(doc.get("nameOriginal"))
        candidate_ids = set()
        for token in query_terms:
            if frequency.get(token, 0) <= 100:
                candidate_ids.update(by_name.get(token, ()))
        for cid in sorted(candidate_ids):
            for alias in by_comp_id[cid]["originalNamesWithProvenance"]:
                reason = distinct_name_evidence(doc.get("nameOriginal"), alias["value"], frequency)
                if reason:
                    add(cid, "independent_source_name_vs_original_osm_name",
                        alias["sourceId"], reason["reason"], reason["rank"], reason["sharedTokens"])

        options = []
        for cid, candidate in matches.items():
            distance = reference_distance(doc, by_comp_id[cid])
            if distance is not None:
                candidate["officialTourReferenceDistanceKm"] = distance
                # Reject only gross incompatibility with an actual G2 tour
                # reference. Never treat proximity alone as identity proof.
                if distance > 30:
                    candidate["evidence"].add("official_tour_reference_farther_than_30km")
                    candidate["rankForTriageOnly"] = max(0, candidate["rankForTriageOnly"] - 40)
                else:
                    candidate["evidence"].add("official_tour_reference_within_30km_not_entry")
                    candidate["rankForTriageOnly"] += 10
            candidate["evidence"] = sorted(candidate["evidence"])
            candidate["sharedDistinctiveTerms"] = sorted(candidate["sharedDistinctiveTerms"])
            candidate["originalOsmNameSourceIds"] = sorted(candidate["originalOsmNameSourceIds"])
            options.append(candidate)
        options.sort(key=lambda r: (-r["rankForTriageOnly"],
                                     r["officialTourReferenceDistanceKm"] if
                                     r["officialTourReferenceDistanceKm"] is not None else 9999,
                                     r["sourceComponentId"]))
        if not options:
            status = "no_document_to_physical_component_evidence"
        elif len(options) > 1:
            status = "ambiguous_multiple_physical_component_candidates"
        else:
            status = "single_component_candidate_not_identity_verified"
        # Docs with source-only legal history are not current official status.
        documents.append({
            "sourceId": doc["sourceId"], "family": doc["family"],
            "nameOriginal": doc.get("nameOriginal"),
            "sourceUrl": doc.get("sourceUrl"),
            "sourceGroupOriginal": doc.get("groupOriginal"),
            "sourceMunicipalityOriginal": doc.get("municipalityOriginal"),
            "sourceRegionEvidence": doc.get("regionEvidence"),
            "sourceRecordHasGeographicPoint": bool(doc.get("geo")),
            "sourceDocumentStatus": status,
            "candidateComponentCount": len(options),
            "candidatePhysicalComponents": options[:MAX_PER_SOURCE],
            "otherCandidatesNotShown": max(0, len(options)-MAX_PER_SOURCE),
            "sourceDocumentG0StillRetained": True,
            "physicalIdentityVerified": False,
            "sameAsAtlasVerified": False,
        })

    # Preserve all original source pair hypotheses in original form; no loss
    # of Veneto-Cortina curated name links or contradictory regional names.
    source_pairs = review["candidatePairs"]
    source_counts = Counter(d["family"] for d in documents)
    if strict and source_counts != EXPECTED_DOC_FAMILIES:
        raise ValueError("Source document group count regression")
    changed_grades = [c["sourceComponentId"] for c in source_components
                      if c["hasMultipleDifferentOSMGrades"]]
    audit = {
        "schema": SCHEMA, "qualityGate": "G0",
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "isPublished": False, "seoIndexable": False, "routingAllowed": False,
        "newG1": 0, "newG2": 0, "newVerifiedCanonicalSameAs": 0,
        "sourcePbfSha256": topology["sourcePbfSha256"],
        "sourceAttribution": "© OpenStreetMap contributors; Geofabrik Italy, ODbL 1.0",
        "counts": {
            "physicalSourceWayCount": len(ways), "exactSourceComponentCount": len(source_components),
            "relatedSourceRelationCount": len(relations),
            "typedExactOsmTopologyEdges": len(edges),
            "originalRelationMemberEdgesRetained": sum(len(r["originalMembership"])
                                                       for r in relations.values()),
            "originalIndexedRelationMemberEdgesRetained": sum(
                bool(m.get("indexed")) for r in relations.values()
                for m in r["originalMembership"]),
            "sourceDocumentCount": len(documents),
            "sourceDocumentsByFamily": dict(sorted(source_counts.items())),
            "vieferrateDocumentsPreserved": source_counts["vieferrate_article"],
            "documentaryOriginalCandidatePairsPreserved": len(source_pairs),
            "documentsWithPhysicalCandidates": sum(x["candidateComponentCount"] > 0 for x in documents),
            "documentsWithoutPhysicalCandidates": sum(x["candidateComponentCount"] == 0 for x in documents),
            "vieferrateWithPhysicalCandidates": sum(
                x["family"] == "vieferrate_article" and x["candidateComponentCount"] > 0
                for x in documents),
            "officialG2WithPhysicalCandidates": sum(
                x["family"] == "atlas_g2_anchor" and x["candidateComponentCount"] > 0
                for x in documents),
            "ambiguousDocuments": sum(x["candidateComponentCount"] > 1 for x in documents),
            "componentsWithSeveralOsmGradeTags": len(changed_grades),
            "physicalComponentsWithAnySourceRelation": sum(bool(c["sourceParentRelationIds"])
                                                          for c in source_components),
            "physicalComponentsWithoutSourceRelation": sum(not c["sourceParentRelationIds"]
                                                           for c in source_components),
            "newG1": 0, "newG2": 0, "verifiedSameAs": 0,
        },
        "originalOsmSourceComponents": source_components,
        "exactOsmSourceEdges": edges,
        "crossSourceDocumentaryCandidates": documents,
        "originalNationalCandidatePairs": source_pairs,
        "originalSourceRecordsSha256": review.get("sourceDigestsSha256", {}),
        "interpretation": [
            "Component is a graph of way segments sharing ORIGINAL OSM node IDs; NOT a unique ferrata.",
            "Route relation membership is exact OSM source evidence, NOT proof of continuous cable.",
            "A hiking relation name never propagates onto a physical ferrata component as a ferrata alias.",
            "VieFerrate source article names and territories are documentary hints, not independently geocoded paths.",
            "Official G2 tour reference location is NOT technical entrance, exit or verified cable.",
            "Grade conflicts stay original OSM values; no SAC/CAI/A-F conversions.",
            "Original G0 national document pairs all preserved; candidate links require identity review.",
            "No G1/G2/SEO/routing promotion, no implied closures or operational safety.",
        ],
    }
    return audit


def run(topology_path, review_path, out):
    topology = json.loads(Path(topology_path).read_text(encoding="utf-8"))
    review = json.loads(Path(review_path).read_text(encoding="utf-8"))
    audit = build(topology, review)
    out = Path(out).resolve()
    if any(x in out.parts for x in ("public", "src")):
        raise ValueError("G0 review outputs must not be published")
    out.mkdir(parents=True, exist_ok=True)
    (out / "component-document-graph-g0.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    summary = {k: audit[k] for k in ("schema", "qualityGate", "generatedAtUtc",
        "isPublished", "seoIndexable", "routingAllowed", "newG1", "newG2",
        "newVerifiedCanonicalSameAs", "sourcePbfSha256", "sourceAttribution",
        "counts", "interpretation")}
    (out / "coverage-g0.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    # CSV is an actionable review queue, not a publishable directory of ferratas.
    with (out / "document-review-queue-g0.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(("sourceId", "sourceFamily", "sourceNameOriginal",
                    "sourceTerritoryOriginal", "sourceUrl", "reviewStatus",
                    "componentSourceId", "candidateRankForTriageOnly",
                    "sharedNameTokens", "evidence", "sourceTourReferenceDistanceKm",
                    "samePhysicalFerrataVerified"))
        for item in audit["crossSourceDocumentaryCandidates"]:
            options = item["candidatePhysicalComponents"] or [None]
            for cand in options:
                w.writerow((item["sourceId"], item["family"], item["nameOriginal"],
                    item["sourceGroupOriginal"] or item["sourceMunicipalityOriginal"] or "",
                    item["sourceUrl"], item["sourceDocumentStatus"],
                    cand["sourceComponentId"] if cand else "",
                    cand["rankForTriageOnly"] if cand else "",
                    ";".join(cand["sharedDistinctiveTerms"]) if cand else "",
                    ";".join(cand["evidence"]) if cand else "",
                    cand["officialTourReferenceDistanceKm"] if cand else "",
                    "FALSE"))
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--topology", type=Path, required=True)
    parser.add_argument("--national-review", type=Path, required=True)
    parser.add_argument("--out", type=Path,
                        default=Path("build/via-ferrata-g0/component-document-graph"))
    args = parser.parse_args()
    print(json.dumps(run(args.topology, args.national_review, args.out)["counts"],
                     ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
