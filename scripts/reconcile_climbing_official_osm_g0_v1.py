#!/usr/bin/env python3
"""Staging-only crosswalk leads: official climbing crags versus OSM inventory.

Bibbia §§13–18, 30–31. Exact FULL official page links in OSM are evidence
for human identity review; shared names alone are weaker discovery leads.
Neither class of lead establishes same_as, G1, access, opening or safety.
No network access or publication is performed here.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from .import_gardatrentino_climbing_g0_v1 import SEEDS, SOURCE
    from .verify_climbing_area_wikidata_g1_v1 import normalized_name
else:
    from import_gardatrentino_climbing_g0_v1 import SEEDS, SOURCE
    from verify_climbing_area_wikidata_g1_v1 import normalized_name

WEBSITE_TAGS = ("website", "contact:website", "website:climbing")


def exact_page_url(value):
    """Normalize only scheme/www/trailing slash; never match site homepages."""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = urlsplit(value.strip())
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https") or parsed.username or parsed.password:
        return None
    try:
        port = parsed.port
    except ValueError:
        return None
    if port not in (None, 80, 443) or parsed.query or parsed.fragment:
        return None
    host = (parsed.hostname or "").lower().removeprefix("www.")
    if host != "gardatrentino.it":
        return None
    if not parsed.path.startswith("/it/info/falesia-"):
        return None
    return "https://gardatrentino.it" + parsed.path.rstrip("/")


def website_matches(tags, official_url):
    target = exact_page_url(official_url)
    evidence = []
    if not isinstance(tags, dict) or target is None:
        return evidence
    for key in WEBSITE_TAGS:
        val = tags.get(key)
        if not isinstance(val, str):
            continue
        for part in val.split(";"):
            if exact_page_url(part) == target:
                evidence.append(key)
                break
    return evidence


def validate_official(document):
    if document.get("schemaVersion") != 1 or not isinstance(document.get("records"), list):
        raise ValueError("Expected Garda Trentino normalized G0 document")
    seen = set()
    for r in document["records"]:
        if not isinstance(r, dict) or r.get("kind") != "climbing_crag":
            raise ValueError("Unexpected official record kind")
        sid = r.get("sourceIds", {}).get("gardatrentino")
        source = r.get("source", {})
        if sid not in SEEDS or r.get("id") != "gardatrentino:crag:" + sid:
            raise ValueError("Unknown official identity")
        expected_url = SOURCE + SEEDS[sid][0]
        if source.get("url") != expected_url or source.get("sourceId") != r["id"]:
            raise ValueError("Unverified official source URL")
        if r["id"] in seen:
            raise ValueError("Duplicate official source ID")
        seen.add(r["id"])
        if r.get("name") != SEEDS[sid][1] or not isinstance(r.get("facts"), dict):
            raise ValueError("Changed official crag schema")
        quality = r.get("quality", {})
        if quality.get("gate") != "G0" or quality.get("publishable") is not False or quality.get("seoIndexable") is not False:
            raise ValueError("Official document is not staging-only G0")
    return document["records"]


def validate_inventory(document):
    if (document.get("releaseChannel") != "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
            or document.get("seoIndexable") is not False
            or document.get("isPublishedG1") is not False
            or document.get("isPublishedG2") is not False
            or not isinstance(document.get("records"), list)
            or document.get("recordCount") != len(document["records"])):
        raise ValueError("Invalid OSM complete G0 inventory release")
    seen = set()
    crags = []
    for r in document["records"]:
        if not isinstance(r, dict) or not isinstance(r.get("id"), str) or r["id"] in seen:
            raise ValueError("Duplicate or invalid OSM ID")
        seen.add(r["id"])
        if r.get("qualityGate") != "G0" or r.get("seoIndexable") is not False:
            raise ValueError("Non-G0 entity in OSM release")
        if r.get("sourceKind") == "crag":
            crags.append(r)
    return crags


def review_crosswalk(official_document, osm_document):
    officials = validate_official(official_document)
    crags = validate_inventory(osm_document)
    result = []
    stats = Counter()
    for official in sorted(officials, key=lambda r: r["id"]):
        url = official["source"]["url"]
        official_name = normalized_name(official["name"])
        leads = []
        for crag in crags:
            keys = website_matches(crag.get("originalSourceTags"), url)
            same_name = bool(official_name) and normalized_name(crag.get("name")) == official_name
            if not keys and not same_name:
                continue
            leads.append({
                "osmSourceId": crag["id"], "osmSourceUrl": crag["sourceUrl"],
                "osmNameReported": crag.get("name"),
                "evidence": "explicit_official_page_url_in_osm" if keys else "name_only_discovery",
                "osmWebsiteTagKeys": keys, "nameMatches": bool(same_name),
                "g1IdentityVerified": False, "sameAsApproved": False,
                "needsManualReview": True,
            })
        leads.sort(key=lambda x: (0 if x["osmWebsiteTagKeys"] else 1, x["osmSourceId"]))
        explicit = [x for x in leads if x["osmWebsiteTagKeys"]]
        if len(explicit) > 1:
            status = "ambiguous_explicit_url"
        elif len(explicit) == 1 and not explicit[0]["nameMatches"]:
            status = "explicit_url_name_conflict"
        elif len(explicit) == 1:
            status = "explicit_url_same_name_review"
        elif len(leads) > 1:
            status = "multiple_name_only_leads"
        elif len(leads) == 1:
            status = "name_only_lead"
        else:
            status = "no_candidate"
        stats[status] += 1
        result.append({
            "officialSourceId": official["id"], "officialName": official["name"],
            "officialSourceUrl": url, "officialRetrievedAt": official["source"].get("retrievedAt"),
            "officialOpeningStatusReported": (official["facts"].get("openingStatusReported") or {}).get("value"),
            "status": status, "candidates": leads,
            "g1IdentityVerified": False, "publishable": False, "seoIndexable": False,
            "openingStatusAppliedToOsm": False, "crossSourceMergePerformed": False,
            "editorialAction": "independent_identity_and_location_review_required",
        })
    report = {
        "schemaVersion": 1, "sourceScope": "gardatrentino_to_openclimbing_osm_review_g0",
        "officialRecords": len(officials), "osmCragRecordsExamined": len(crags),
        "candidatePairs": sum(len(x["candidates"]) for x in result),
        "explicitUrlCandidatePairs": sum(sum(bool(y["osmWebsiteTagKeys"]) for y in x["candidates"]) for x in result),
        "statusCounts": dict(sorted(stats.items())),
        "approvedIdentityLinks": 0, "openingStatusesPropagated": 0,
        "publishedG1": 0, "publishedG2": 0, "seoPagesCreated": 0,
        "crossSourceMerges": 0, "sourceOnly": True,
        "warning": "A name or OSM website link is a review lead, not an independent identity or safety check",
    }
    return {"schemaVersion": 1, "records": result, "sourceOnly": True,
            "isPublishedG1": False, "isPublishedG2": False, "seoIndexable": False}, report


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
                    encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--official", type=Path, required=True, help="Garda normalized.json from verified pilot")
    parser.add_argument("--inventory", type=Path, default=Path(
        "public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json"))
    parser.add_argument("--output", type=Path, default=Path("build/climbing-official-osm-crosswalk-g0"))
    args = parser.parse_args()
    officials = json.loads(args.official.read_text(encoding="utf-8"))
    inventory = json.loads(args.inventory.read_text(encoding="utf-8"))
    candidates, report = review_crosswalk(officials, inventory)
    args.output.mkdir(parents=True, exist_ok=True)
    write_json(args.output / "review-candidates.json", candidates)
    write_json(args.output / "report.json", report)
    print("CLIMBING_OFFICIAL_OSM_G0_REVIEW", json.dumps(report, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
