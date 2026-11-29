#!/usr/bin/env python3
"""Cima Becco: validated G1 identities -> informational G2 ferrata dossiers.

Only verified, individually named official route-sheet identities can promote.
An official *tour* is not an inspected physical via-ferrata section. No GPX,
OSM relation auto-match, access guarantee, live opening or arbitrary grades.
No network access, no cron; reproducible from curated audited registry.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "scripts/ferrata_official_profiles_v1.json"
OUTPUT = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
CHANNEL = "FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1"
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
IDENT = re.compile(r"^cb-ferrata-[0-9]{4}$")
SOURCE = re.compile(
    r"^https://www\.valgardena\.it/it/outdoor/base/outdoor/"
    r"[a-z0-9-]+/([1-9][0-9]*)/$"
)
SOURCE_TRENTINO = re.compile(
    r"^https://www\\.visittrentino\\.info/it/guida/tour/"
    r"[a-z0-9-]+_tour_([1-9][0-9]*)$"
)


def _source_identity(url):
    """Exact first-party canonical URL, one provider and original numeric tour id."""
    match = SOURCE.fullmatch(url)
    if match:
        return "valgardena", match.group(1), "valgardena:outdoor:"
    match = SOURCE_TRENTINO.fullmatch(url)
    if match:
        return "visittrentino", match.group(1), "visittrentino:tour:"
    return None


def _source_prefix(item):
    source = _source_identity(str(item["officialUrl"]))
    if source is None:
        raise ValueError("Unknown first-party source")
    return source[2] + item["officialId"]

FACT_UNITS = {
    "distanceKm": "km", "durationMin": "min",
    "gainM": "m", "lossM": "m", "highestM": "m", "lowestM": "m",
}
TOUR_FIELDS = tuple(FACT_UNITS)
REQUIRED_TEXT = {
    "shortSummary": 95, "description": 350,
    "approach": 90, "return": 60, "planning": 100,
}


def _source_fact(value, key, item, method="reported"):
    if value is None:
        return None
    return {
        "value": value, "unit": FACT_UNITS.get(key) if key != "technicalDifficulty" else "original_letter_grade",
        "method": method,
        "sourceId": _source_prefix(item) + ":" + key,
        "sourceUrl": item["officialUrl"],
        "licence": item["sourceLicence"], "retrievedAt": item["checkedAt"],
        "sourceUpdatedAt": None, "validFrom": None, "validUntil": None,
        "confidence": "official_page_reported",
    }


def _assert_profile(item):
    if not isinstance(item, dict):
        raise ValueError("Invalid profile object")
    if item.get("kind") != "via_ferrata" or not IDENT.fullmatch(str(item.get("id", ""))):
        raise ValueError("Ferrata subtype or internal identity missing")
    if not SLUG.fullmatch(str(item.get("slug", ""))):
        raise ValueError("Invalid canonical slug")
    if not isinstance(item.get("name"), str) or len(item["name"].strip()) < 12:
        raise ValueError("G1 requires a documented specific ferrata name")
    identity = _source_identity(str(item.get("officialUrl", "")))
    if identity is None or item.get("officialId") != identity[1]:
        raise ValueError("Official identity must match own unique first-party URL")
    if item.get("sourceKind", "valgardena") != identity[0]:
        raise ValueError("Official source provider and URL type disagree")
    if identity[0] == "visittrentino":
        if item.get("sourceProvider") != "Garda Trentino · percorso ufficiale sul portale VisitTrentino":
            raise ValueError("G2 Trentino must retain the exact verified local source provider")
        if item.get("sourceType") != "official_local_tourism_route_sheet":
            raise ValueError("G2 Trentino document must be a specific official source page")
    if not isinstance(item.get("sourceProvider"), str) or not item["sourceProvider"].strip():
        raise ValueError("Source provider missing")
    if not isinstance(item.get("sourceLicence"), str) or "riprodott" not in item["sourceLicence"]:
        raise ValueError("Publication/reuse policy missing")
    try:
        checked = date.fromisoformat(item["checkedAt"])
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("Source review date missing/invalid") from exc
    if checked < date(2026, 11, 1):
        raise ValueError("Source verification is too old for initial G2")
    point = item.get("geo")
    if not isinstance(point, dict) or type(point.get("lat")) not in (int, float) or type(point.get("lng")) not in (int, float):
        raise ValueError("Official source reference point missing")
    if not (45 <= point["lat"] <= 48 and 10 <= point["lng"] <= 14):
        raise ValueError("Source reference point outside local pilot")
    if item.get("geoRole") != "coordinate_reference_of_official_tour_not_technical_entrance":
        raise ValueError("Official point must never be presented as ferrata entrance")
    technical = item.get("technicalDifficulty") or {}
    if not isinstance(technical, dict) or not isinstance(technical.get("value"), str) or not re.fullmatch(r"[A-F](?:/[A-F])?", technical["value"]):
        raise ValueError("Original letter grade must be explicit")
    parts = technical["value"].split("/")
    if len(parts) == 2 and ord(parts[1]) != ord(parts[0]) + 1:
        raise ValueError("Original letter grade must be explicit")
    if not isinstance(technical.get("scale"), str) or not technical.get("scale"):
        raise ValueError("Technical difficulty scale must identify original provider")
    verbatim = technical.get("sourceGradeVerbatim", technical["value"])
    if not isinstance(verbatim, str) or not re.fullmatch(
            re.escape(technical["value"]) + r"(?: T[1-6])?", verbatim):
        raise ValueError("Original source grade must retain any additional T scale unchanged")

    tour = item.get("reportedTour")
    if not isinstance(tour, dict) or set(tour) != set(TOUR_FIELDS):
        raise ValueError("Tour facts must retain units and distinguish whole tour")
    if any(type(tour.get(key)) not in (int, float) or tour[key] < 0 for key in TOUR_FIELDS):
        raise ValueError("Malformed tour values")
    if not (0 < tour["distanceKm"] < 100 and tour["durationMin"] > 0 and
            tour["highestM"] >= tour["lowestM"] > 0 and tour["gainM"] > 0):
        raise ValueError("Tour statistics fail basic sanity")
    technical_section = item.get("technicalSection")
    if not isinstance(technical_section, dict) or set(technical_section) != {"lengthM", "durationMin", "gainM", "entry", "exit"}:
        raise ValueError("Technical section contract missing")
    if any(value is not None for value in technical_section.values()):
        raise ValueError("Do not guess a ferrata technical section from the whole tour")
    aliases = item.get("aliases")
    if not isinstance(aliases, list) or any(
        not isinstance(alias, dict) or
        not isinstance(alias.get("value"), str) or
        not alias["value"].strip() or
        alias.get("lang") not in {"it", "de", "lld", "und"}
        for alias in aliases
    ):
        raise ValueError("Language and source of each alias must be documented")
    for key, minimum in REQUIRED_TEXT.items():
        text = item.get(key)
        if not isinstance(text, str) or len(text.strip()) < minimum:
            raise ValueError(f"Insufficient original, route-specific G2 text: {key}")
    for key in ("operationalStatusVerified", "osmIdentityVerified"):
        if item.get(key) is not False:
            raise ValueError("No operational/current or OSM crosswalk guarantee")
    if item.get("equipmentLastInspectedAt") is not None or item.get("media") != []:
        raise ValueError("Unsafe technical equipment/media assumption")
    if not isinstance(item.get("sourceNamedPlaces"), list):
        raise ValueError("Source-named place list missing")
    for place in item["sourceNamedPlaces"]:
        if not place.get("name") or not place.get("role") or place.get("targetId"):
            raise ValueError("Source named places are not reconciled atlas links")
    rel = item.get("sourceOsmCandidate")
    if rel is not None and (rel.get("identityVerified") is not False or
                            rel.get("geometryVerified") is not False or
                            not isinstance(rel.get("relationId"), int)):
        raise ValueError("OSM source candidates must remain unverified")


def assemble(registry):
    if registry.get("schemaVersion") != "1.0" or not isinstance(registry.get("entities"), list):
        raise ValueError("Unsupported official source registry")
    records = registry["entities"]
    if not 1 <= len(records) <= 80:
        raise ValueError("Bounded editorial batch required")
    keys = [("id", e.get("id")) for e in records] + [
        ("slug", e.get("slug")) for e in records] + [
        ("source", e.get("officialId")) for e in records]
    for key in ("id", "slug", "source"):
        values = [v for k, v in keys if k == key]
        if len(set(values)) != len(values):
            raise ValueError(f"Duplicate ferrata {key} in release")
    for item in records:
        _assert_profile(item)
    # Source tour variants are NOT distinct ferrata identities or extra G2 records.
    alternate_by_slug = {}
    used_alternate_ids = set()
    primary_ids = {item["officialId"] for item in records}
    for alt in registry.get("knownAlternativeTourSources", []):
        slug = alt.get("ferrataSlug")
        source_id = alt.get("sourceTourId")
        url = alt.get("sourceUrl")
        identity = _source_identity(str(url))
        main = next((item for item in records if item["slug"] == slug), None)
        if main is None or identity is None or identity[1] != source_id:
            raise ValueError("Alternative tour must identify a published ferrata and exact first-party ID")
        if identity[0] != main.get("sourceKind", "valgardena"):
            raise ValueError("Alternative tour must match its parent ferrata's original source provider")
        if source_id in primary_ids or source_id in used_alternate_ids:
            raise ValueError("Alternative tour must not duplicate any primary or variant tour")
        if alt.get("relation") != "same_named_ferrata_different_tour" or alt.get("publishedAsSeparateFerrata") is not False:
            raise ValueError("Alternative tour must remain a distinct source document, not ferrata")
        if not isinstance(alt.get("verifiedBy"), str) or len(alt["verifiedBy"]) < 50:
            raise ValueError("Alternative-tour identity evidence missing")
        used_alternate_ids.add(source_id)
        alternate_by_slug.setdefault(slug, []).append({
            "sourceTourId": source_id, "sourceUrl": url,
            "relation": "same_named_ferrata_different_tour",
            "evidence": alt["verifiedBy"],
            "geometricRouteEquivalenceVerified": False,
        })
    slugs = set(item["slug"] for item in records)
    dossier = []
    for item in sorted(records, key=lambda row: row["slug"]):
        tour = {
            key: _source_fact(item["reportedTour"][key], key, item)
            for key in TOUR_FIELDS
        }
        candidate = item.get("sourceOsmCandidate")
        dossier.append({
            "id": item["id"],
            "kind": "ferrata",
            "subtype": "via_ferrata",
            "name": item["name"],
            "displayName": item["name"],
            "slug": item["slug"],
            "slugAliases": [],
            "aliases": [
                {"value": alias["value"], "lang": alias["lang"],
                 "sourceUrl": item["officialUrl"]}
                for alias in item["aliases"]
            ],
            "shortSummary": item["shortSummary"],
            "description": item["description"],
            "planning": item["planning"],
            "approachDescription": item["approach"],
            "returnDescription": item["return"],
            "geo": {"point": {"lat": item["geo"]["lat"], "lng": item["geo"]["lng"],
                               "role": "official_route_reference_not_ferrata_entry",
                               "method": "reported", "sourceUrl": item["officialUrl"]},
                    "technicalEntryPoint": None, "technicalExitPoint": None,
                    "ferrataGeometry": None},
            "locationLabel": item["location"],
            "technicalDifficulty": {
                "originalValue": item["technicalDifficulty"]["value"],
                "originalScale": item["technicalDifficulty"]["scale"],
                "sourceGradeVerbatim": item["technicalDifficulty"].get(
                    "sourceGradeVerbatim", item["technicalDifficulty"]["value"]),
                "sourceLabel": item["technicalDifficulty"]["label"],
                "fact": _source_fact(item["technicalDifficulty"]["value"], "technicalDifficulty", item),
            },
            "reportedWholeTour": tour,
            "technicalSection": item["technicalSection"],
            "sourceNamedPlaces": item["sourceNamedPlaces"],
            "documentedAlternativeTours": alternate_by_slug.get(item["slug"], []),
            "relations": [],  # no unverified atlas edges
            "sourceIds": {
                "visitTrentinoTour" if item.get("sourceKind") == "visittrentino" else "valGardenaOutdoor":
                    item["officialId"],
            },
            "sources": [{
                "id": _source_prefix(item),
                "provider": item["sourceProvider"], "url": item["officialUrl"],
                "licence": item["sourceLicence"], "retrievedAt": item["checkedAt"],
                "sourceType": item["sourceType"],
            }],
            "textSources": [{
                "sourceId": _source_prefix(item),
                "sourceUrl": item["officialUrl"], "licence": item["sourceLicence"],
                "method": "original_editorial_summary_from_official_facts",
                "language": "it", "reviewedAt": item["checkedAt"],
            }],
            "media": [],
            "operationalStatus": None,  # no durable closure/open assertion
            "restrictions": [],
            "alerts": [],
            "osmReviewCandidate": candidate,
            "updatedAt": item["checkedAt"], "checkedAt": item["checkedAt"],
            "quality": {
                "gate": "G2", "identityGatePassed": "G1",
                "seoIndexable": True, "reviewRequired": False,
                "officialDocumentIdentityVerified": True,
                "technicalGradeSourceVerified": True,
                "sourceProvenanceRetained": True,
                "originalEditorialTextReviewed": True,
                "osmCrosswalkVerified": False,
                "technicalRouteGeometryVerified": False,
                "technicalEntryExitVerified": False,
                "approachTextDocumented": True,
                "approachGeometryVerified": False,
                "returnGeometryVerified": False,
                "equipmentInspected": False,
                "operationalStatusVerified": False,
                "safetyVerified": False,
                "routingAllowed": False,
            },
        })
    return {
        "schemaVersion": "1.0",
        "releaseChannel": CHANNEL,
        "generatedAt": registry.get("sourceReviewDate"),
        "isPublished": True,
        "isOfficialSafetyCertification": False,
        "isTechnicalFerrataGeometryCatalogue": False,
        "licence": "Source-referenced facts and original editorial text; no source photos or copied descriptions",
        "counts": {"sourceProfilesReviewed": len(records),
                   "identityG1Verified": len(dossier), "informativeG2Published": len(dossier),
                   "technicalRouteGeometriesVerified": 0,
                   "currentOpenStatusVerified": 0,
                   "unresolvedOSMCrosswalks": sum(bool(x.get("osmReviewCandidate")) for x in dossier),
                   "nonduplicatedAlternativeTourDocuments": len(used_alternate_ids)},
        "entities": dossier,
    }


def serialize(doc):
    return json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, default=INPUT)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    doc = assemble(json.loads(args.input.read_text(encoding="utf-8")))
    encoded = serialize(doc)
    if args.check:
        if not args.output.exists() or args.output.read_text(encoding="utf-8") != encoded:
            raise SystemExit("Ferrata release out-of-sync: run --write and review the diff")
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(encoded, encoding="utf-8")
    print(json.dumps({"out": str(args.output), "counts": doc["counts"]}, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        sys.exit(str(exc))
