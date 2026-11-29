#!/usr/bin/env python3
"""Cross-catalogue ferrata relationship evidence G0, never public atlas edges.

Reuse existing stable Atlas entity IDs and verified official named places.
An exact name match is an IDENTITY CANDIDATE, not proof that the ferrata
reaches, passes, accesses, or is geographically connected to that entity.
Missing/ambiguous entities remain in the audit; no proximity-only matches.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
FERRATE = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
CATALOGUES = {
    "summit": ROOT / "public/data/atlas/summits-v1.json",
    "refuge": ROOT / "public/data/atlas/refuges-v1.json",
    "shelter": ROOT / "public/data/atlas/shelters-v1.json",
    "municipality": ROOT / "public/data/atlas/municipalities-v1.json",
    "settlement": ROOT / "public/data/atlas/settlements-v1.json",
    "natural_feature": ROOT / "public/data/atlas/natural-features-v1.json",
}
SAT = ROOT / "public/data/atlas/trail-sat-verified-references-v1.json"
OUT = ROOT / "build/via-ferrata-g0/atlas-relation-evidence"
CHANNEL = "FERRATA_TYPED_ATLAS_RELATION_CANDIDATES_G0_V1"
SUPPORTED_ROLES = {
    "approach_area", "return_area", "route_area", "summit_area",
    "source_named_waypoint", "source_named_support_place",
}
ROLE_TYPES = {
    "summit_area": {"summit"},
    "source_named_support_place": {"refuge", "shelter"},
    "approach_area": set(CATALOGUES),
    "return_area": set(CATALOGUES),
    "route_area": set(CATALOGUES),
    "source_named_waypoint": set(CATALOGUES),
}
SAT_REF = re.compile(r"\bSAT[\s\-]+([EO]?\d{3,4}[A-Z]?)\b", re.I)


def norm(value):
    if not isinstance(value, str):
        return ""
    folded = unicodedata.normalize("NFKD", value.casefold())
    clean = "".join(ch for ch in folded if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[a-z0-9]+", clean))


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def entities(doc):
    return doc.get("entities", []) if isinstance(doc.get("entities"), list) else []


def names(target):
    candidates = [target.get("name"), target.get("displayName")]
    for field in ("aliases", "localNames"):
        for row in target.get(field, []):
            candidates.append(row if isinstance(row, str) else row.get("value"))
    # CAI releases store the documented refuge alias as a provenance-backed
    # scalar/list fact, not a top-level field; retain this candidate only.
    alias_fact = target.get("facts", {}).get("aliases")
    alias_value = alias_fact.get("value") if isinstance(alias_fact, dict) else None
    if isinstance(alias_value, str):
        candidates.append(alias_value)
    elif isinstance(alias_value, list):
        candidates.extend(v for v in alias_value if isinstance(v, str))
    return {norm(x) for x in candidates if norm(x)}


def coordinates(obj):
    geo = obj.get("geo")
    if not isinstance(geo, dict):
        return None
    point = geo.get("point", geo)
    if isinstance(point, dict) and all(isinstance(point.get(k), (int, float)) for k in ("lat", "lng")):
        if -90 <= point["lat"] <= 90 and -180 <= point["lng"] <= 180:
            return point
    return None


def straight_km(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, (a["lat"], a["lng"], b["lat"], b["lng"]))
    delta = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return round(2 * 6371.0088 * math.asin(min(1, math.sqrt(delta))), 2)


def catalogue_index(catalogues):
    index = defaultdict(list)
    counts = {}
    for kind, doc in catalogues.items():
        if kind not in CATALOGUES:
            raise ValueError("Unknown target kind: " + kind)
        # Refuges/shelters use the earlier Atlas G0/G1 catalogue contract,
        # which has no isPublished flag. Use them for REVIEW ONLY: no links.
        trusted_canonical_catalogue = doc.get("isPublished") is True
        legacy_g0_catalogue = (
            kind == "refuge" and (
                (doc.get("releaseChannel") == "OSM_ONLY_G0"
                 and doc.get("schemaVersion") == "1.0") or
                (doc.get("releaseChannel") == "OSM_CAI_REFUGES"
                 and doc.get("schemaVersion") == "1.1")
            )
        )
        legacy_shelters = (
            kind == "shelter" and doc.get("releaseChannel") == "CAI_OSM_BIVOUACS_SHELTERS"
            and doc.get("schemaVersion") == "2.0"
        )
        if not (trusted_canonical_catalogue or legacy_g0_catalogue or legacy_shelters):
            counts[kind] = 0
            continue
        rows = entities(doc)
        seen = set()
        for target in rows:
            identity = target.get("id")
            slug = target.get("slug")
            if not isinstance(identity, str) or not identity or not isinstance(slug, str) or not slug:
                continue
            if identity in seen:
                raise ValueError("Duplicate canonical Atlas identity in " + kind)
            seen.add(identity)
            target_kind = target.get("kind")
            if target_kind and target_kind != kind:
                # Bivouacs and social cabins share the shelters release catalogue.
                supported_subtypes = (kind == "natural_feature" and
                    target_kind in {"natural_feature", "mountain_pass", "lake"}) or (
                    kind == "shelter" and target_kind in {"bivouac", "shelter"})
                if not supported_subtypes:
                    continue
            for name in names(target):
                index[(name, kind)].append({
                    "kind": kind, "id": identity, "slug": slug,
                    "name": target.get("displayName") or target.get("name"),
                    "qualityGate": target.get("quality", {}).get("gate", "unknown"),
                    "seoIndexable": target.get("quality", {}).get("seoIndexable") is True,
                    "catalogueIsPublished": trusted_canonical_catalogue,
                    "geo": coordinates(target),
                })
        counts[kind] = len(seen)
    return index, counts


def sat_reference_numbers(doc):
    records = doc.get("records", {})
    items = records.values() if isinstance(records, dict) else records if isinstance(records, list) else []
    out = defaultdict(list)
    for item in items:
        number = item.get("sourceReference", {}).get("number")
        if isinstance(number, str) and number:
            out[number.upper()].append({
                "satReference": number,
                "routeSlug": item.get("routeSlug"),
                "sourceUrl": item["sourceReference"].get("sourceUrl"),
                "qualityGate": item.get("quality", {}).get("gate"),
                "traversableVerified": item.get("quality", {}).get("traversableVerified") is True,
            })
    return out


def build(ferrata_doc, catalogues, sat_doc=None, checked_at=None):
    if ferrata_doc.get("isPublished") is not True or ferrata_doc.get("releaseChannel") != "FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1":
        raise ValueError("Source must be the canonical published ferrata G2 register")
    index, cat_counts = catalogue_index(catalogues)
    sat = sat_reference_numbers(sat_doc or {})
    rows, sat_mentions = [], []
    source_count, processed = 0, set()
    for ferrata in entities(ferrata_doc):
        if ferrata.get("quality", {}).get("gate") != "G2" or ferrata.get("relations") != []:
            raise ValueError("Expected G2 ferrata with no unreviewed graph edges")
        slug, fid = ferrata["slug"], ferrata["id"]
        if (slug, fid) in processed:
            raise ValueError("Repeated G2 ferrata identity")
        processed.add((slug, fid))
        origin = ferrata["geo"]["point"]
        source_url = ferrata["sources"][0]["url"]
        for place in ferrata.get("sourceNamedPlaces", []):
            source_count += 1
            name, role = place["name"], place["role"]
            if role not in SUPPORTED_ROLES or not norm(name):
                raise ValueError("Unexpected or empty source named place")
            pool = []
            for kind in sorted(ROLE_TYPES[role]):
                pool.extend(index.get((norm(name), kind), []))
            pool = list({(x["kind"], x["id"]): x for x in pool}.values())
            pool.sort(key=lambda x: (x["kind"], x["id"]))
            status = ("unresolved_no_canonical_target" if not pool else
                      "one_exact_name_candidate" if len(pool) == 1 else
                      "ambiguous_exact_name_candidates")
            candidates = [{
                "targetId": t["id"], "targetKind": t["kind"],
                "targetSlug": t["slug"], "targetDisplayName": t["name"],
                "targetQualityGate": t["qualityGate"],
                "targetSeoIndexable": t["seoIndexable"],
                "targetCataloguePublished": t["catalogueIsPublished"],
                "tourReferenceStraightLineKmNotRoute": (
                    straight_km(origin, t["geo"]) if t["geo"] else None),
                "identityVerified": False, "routingAllowed": False,
            } for t in pool]
            rows.append({
                "ferrataId": fid, "ferrataSlug": slug, "sourceName": name,
                "sourcePlaceRole": role, "sourceUrl": source_url,
                "evidence": "explicit_place_name_in_reviewed_official_tour_dossier",
                "matchStatus": status, "candidates": candidates,
                "sourceMentionVerified": True, "sameAtlasEntityVerified": False,
                "spatialRelationVerified": False, "accessibleFromVerified": False,
                "ascendsToVerified": False, "routingAllowed": False,
                "publishAsAtlasRelation": False,
            })
        seen_sat = set()
        for field in ("approachDescription", "returnDescription", "description"):
            for number in SAT_REF.findall(ferrata.get(field, "")):
                reference = number.upper()
                if reference in seen_sat:
                    continue
                seen_sat.add(reference)
                sat_mentions.append({
                    "ferrataId": fid, "ferrataSlug": slug, "originalTextReference": "SAT " + reference,
                    "sourceDescriptionField": field,
                    "sourceUrl": source_url,
                    "matchedSatRecords": sat.get(reference, []),
                    "trailRelationVerified": False, "traversableVerified": False,
                    "routeContinuityVerified": False, "routingAllowed": False,
                    "publishAsAtlasRelation": False,
                })
    rows.sort(key=lambda x: (x["ferrataSlug"], x["sourcePlaceRole"], norm(x["sourceName"])))
    sat_mentions.sort(key=lambda x: (x["ferrataSlug"], x["originalTextReference"]))
    stats = Counter(x["matchStatus"] for x in rows)
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "generatedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "sourceAttribution": "Only official named places and existing Atlas identity candidates; Atlas licences retained in original entity catalogues",
        "sourceMentionRows": rows,
        "satTrailTextReferences": sat_mentions,
        "counts": {
            "ferrataG2SourceDossiers": len(processed),
            "sourceNamedPlaceMentions": source_count,
            "oneExactNameCandidate": stats["one_exact_name_candidate"],
            "ambiguousNamesToReview": stats["ambiguous_exact_name_candidates"],
            "unresolvedMissingTargets": stats["unresolved_no_canonical_target"],
            "candidateAtlasTargetMentions": sum(len(x["candidates"]) for x in rows),
            "satTextReferences": len(sat_mentions),
            "satTextReferencesWithCatalogueRecord": sum(bool(x["matchedSatRecords"]) for x in sat_mentions),
            "targetCatalogueEntities": cat_counts,
            "verifiedSemanticAtlasRelations": 0,
            "publishedNewAtlasRelations": 0,
        },
        "autoPromoteIdentity": False, "autoInferAccessOrAscent": False,
        "autoInferNearOrRouteContinuity": False, "routingAllowed": False,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--min-official", type=int, default=17)
    a = p.parse_args()
    ferrata = load(FERRATE)
    catalogues = {kind: load(path) for kind, path in CATALOGUES.items()}
    sat = load(SAT) if SAT.exists() else {}
    output = build(ferrata, catalogues, sat)
    if output["counts"]["ferrataG2SourceDossiers"] < a.min_official:
        raise SystemExit("Official dossier coverage regression")
    if output["counts"]["sourceNamedPlaceMentions"] < a.min_official:
        raise SystemExit("Official named place coverage regression")
    if any(row["publishAsAtlasRelation"] or row["spatialRelationVerified"]
           or row["accessibleFromVerified"] for row in output["sourceMentionRows"]):
        raise SystemExit("G0 relations must never be promoted")
    if not str(a.out.resolve()).startswith(str((ROOT / "build").resolve()) + "/"):
        raise SystemExit("G0 output must stay under build/")
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "review.json").write_text(json.dumps(output, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(output["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
