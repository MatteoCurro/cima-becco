#!/usr/bin/env python3
"""Strict G1 identity gate for climbing areas, no SEO/publication (§13, §31).

Only an explicit OSM QID can be checked against Wikidata. Evidence never
promotes G1 without permalink validation under the canonical §31 gate.
No proximity, common spelling, route association or OpenBeta token is a merge.
"""
from __future__ import annotations

import argparse
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
from math import asin, cos, radians, sin, sqrt
from pathlib import Path
import json
import re
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

if __package__:
    from .import_climbing_areas_g0_v1 import coordinates
else:
    from import_climbing_areas_g0_v1 import coordinates

QID = re.compile(r"Q[1-9]\d{0,11}\Z")
TARGET_CLASS = "Q1640361"  # Wikidata: climbing area
MAX_DISTANCE_M = 300.0
USER_AGENT = "CimaBecco-Climbing-Identity/1.0 (https://www.cimabecco.it)"
ROOT = "https://www.wikidata.org/wiki/Special:EntityData/"


def normalized_name(name):
    text = unicodedata.normalize("NFKD", (name or "").strip().casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", re.sub(r"[^\w]+", " ", text)).strip()


def haversine_m(a, b):
    lat1, lon1, lat2, lon2 = map(radians, (
        a["lat"], a["lon"], b["lat"], b["lon"]))
    d_lat, d_lon = lat2 - lat1, lon2 - lon1
    root = sin(d_lat / 2)**2 + cos(lat1)*cos(lat2)*sin(d_lon / 2)**2
    return 12742000 * asin(min(1.0, sqrt(root)))


def qid_for_source(record, raw_sources):
    sid = record.get("id")
    if record.get("kind") != "climbing_area" or not isinstance(sid, str):
        return None, "outside_g1_area_scope"
    tokens = sid.split(":")
    if len(tokens) != 3 or tokens[0] != "osm":
        return None, "not_osm_area"
    signatures = []
    for source in raw_sources:
        for entry in source.get("elements", []):
            if f'osm:{entry.get("type")}:{entry.get("id")}' == sid:
                tags = entry.get("tags") or {}
                signatures.append((tags.get("wikidata"), tags.get("name"),
                                   tags.get("climbing")))
    if not signatures:
        return None, "raw_osm_identity_missing"
    if len(set(map(str, signatures))) != 1:
        return None, "conflicting_source_tags_between_cells"
    tagged_qid, raw_name, raw_kind = signatures[0]
    if raw_kind != "area" or raw_name != record.get("name"):
        return None, "raw_source_type_or_name_mismatch"
    if not isinstance(tagged_qid, str) or not QID.fullmatch(tagged_qid):
        return None, "missing_or_ambiguous_wikidata_id"
    return tagged_qid, None


def extract_claim_qids(entity, prop):
    output = []
    for claim in entity.get("claims", {}).get(prop, []):
        if claim.get("rank") == "deprecated":
            continue
        value = ((claim.get("mainsnak") or {}).get("datavalue") or {}).get("value")
        if isinstance(value, dict) and isinstance(value.get("id"), str):
            output.append(value["id"])
    return output


def extract_earth_coords(entity):
    points = []
    for claim in entity.get("claims", {}).get("P625", []):
        if claim.get("rank") == "deprecated":
            continue
        value = ((claim.get("mainsnak") or {}).get("datavalue") or {}).get("value")
        if not isinstance(value, dict) or value.get("globe") != "http://www.wikidata.org/entity/Q2":
            continue
        point = coordinates(value.get("latitude"), value.get("longitude"))
        if point:
            points.append(point)
    return points


def entity_names(entity):
    result = []
    for entry in (entity.get("labels") or {}).values():
        if isinstance(entry, dict) and isinstance(entry.get("value"), str):
            result.append(entry["value"])
    for entries in (entity.get("aliases") or {}).values():
        for entry in entries if isinstance(entries, list) else []:
            if isinstance(entry, dict) and isinstance(entry.get("value"), str):
                result.append(entry["value"])
    return set(normalized_name(s) for s in result if normalized_name(s))


def check_entity(record, qid, wikidata, retrieved_at):
    # This remains a very restrictive G1 subset, not the general-purpose
    # identity resolver for every geographical feature.
    entity = (wikidata.get("entities") or {}).get(qid)
    if not isinstance(entity, dict) or entity.get("id") != qid:
        return None, "wikidata_entity_mismatch"
    if TARGET_CLASS not in extract_claim_qids(entity, "P31"):
        return None, "wikidata_not_explicit_climbing_area"
    if normalized_name(record["name"]) not in entity_names(entity):
        return None, "name_not_confirmed_by_wikidata"
    candidates = extract_earth_coords(entity)
    if len(candidates) != 1:
        return None, "wikidata_coordinate_missing_or_ambiguous"
    point = record.get("geo", {}).get("point")
    if not isinstance(point, dict):
        return None, "osm_locator_missing"
    metres = haversine_m(point, candidates[0])
    if metres > MAX_DISTANCE_M:
        return None, "independent_coordinates_conflict"
    verified = deepcopy(record)
    verified["editorialStatus"] = "raw"  # permalink still unreviewed
    verified["sourceIds"]["wikidata"] = qid
    verified["quality"] = {
        **verified["quality"], "gate": "G0", "identityVerified": True,
        "crossSourceIdentityVerified": True, "g1IdentityEvidenceReady": True,
        "g1PendingPermalinkAndHierarchyReview": True, "publishable": False,
        "seoIndexable": False, "noindexFollow": True,
        "identityMethod": "OSM_explicit_wikidata_id_plus_P31_P625_names",
    }
    verified["identityEvidence"] = {
        "sourceOsm": record["source"]["url"],
        "sourceWikidata": f"https://www.wikidata.org/wiki/{qid}",
        "wikidataClassId": TARGET_CLASS, "wikidataCoordinate": candidates[0],
        "osmLocatorDistanceM": round(metres, 1),
        "wikidataPropertyNames": ["P31", "P625", "labels", "aliases"],
        "retrievedAt": retrieved_at, "method": "two_sources_explicit_qid_verified",
        "licences": ["ODbL-1.0", "CC0-1.0"],
    }
    # Retain slugCandidate but never open a new URL without alias review.
    verified["slug"] = None
    return verified, None


def retrieve_entity(qid, fixture_dir=None):
    if fixture_dir:
        return json.loads((fixture_dir / (qid + ".json")).read_text(encoding="utf8"))
    req = Request(ROOT + qid + ".json",
                  headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urlopen(req, timeout=35) as response:
        data = json.loads(response.read(3_000_000).decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Wikidata JSON invalid")
    return data


def verify(records, raw_sources, fetcher, ts, *, limit=12):
    source_qids = []
    review = []
    by_qid = {}
    for record in records:
        qid, reason = qid_for_source(record, raw_sources)
        if qid:
            by_qid.setdefault(qid, []).append(record)
            source_qids.append(qid)
        elif reason and reason != "outside_g1_area_scope":
            review.append({"id": record.get("id"), "reason": reason})
    verified = []
    checked_qids = 0
    for qid in sorted(by_qid):
        members = by_qid[qid]
        if len(members) != 1:
            review.append({"qid": qid, "reason": "qid_claimed_by_multiple_osm_areas",
                           "sourceIds": sorted(x["id"] for x in members)})
            continue
        if checked_qids >= limit:
            review.append({"qid": qid, "reason": "verification_cap_deferred"})
            continue
        checked_qids += 1
        try:
            data = fetcher(qid)
            match, reason = check_entity(members[0], qid, data, ts)
            if match:
                verified.append(match)
            else:
                review.append({"qid": qid, "id": members[0]["id"], "reason": reason})
        except (OSError, HTTPError, URLError, TimeoutError, ValueError, json.JSONDecodeError) as err:
            review.append({"qid": qid, "id": members[0]["id"], "reason": "wikidata_fetch_failed",
                           "detail": str(err)[:200]})
    verified.sort(key=lambda r: r["id"])
    review.sort(key=lambda r: (r["reason"], str(r.get("id") or r.get("qid") or "")))
    return verified, review, {
        "schemaVersion": 1, "retrievedAt": ts,
        "g0InputCount": len(records),
        "explicitQids": len(by_qid), "wikidataEntitiesChecked": checked_qids,
        "g1IdentityEvidenceReady": len(verified), "publishedG1": 0,
        "publishedG2": 0, "seoPagesCreated": 0,
        "reviewCount": len(review),
        "reviewReasons": dict(sorted(Counter(x["reason"] for x in review).items())),
        "publication": "staging_only_no_public_links",
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--normalized", required=True, type=Path)
    cli.add_argument("--raw-dir", required=True, type=Path)
    cli.add_argument("--wikidata-fixtures", type=Path)
    cli.add_argument("--limit", type=int, default=12)
    cli.add_argument("--retrieved-at")
    cli.add_argument("--output", type=Path, default=Path("build/climbing-g1-identity-v1"))
    args = cli.parse_args()
    if not 1 <= args.limit <= 12:
        cli.error("--limit must be 1..12")
    ts = args.retrieved_at or datetime.now(timezone.utc).isoformat()
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)", ts):
        cli.error("--retrieved-at must be UTC ISO timestamp")
    source = json.loads(args.normalized.read_text(encoding="utf8"))
    if source.get("schemaVersion") != 1 or not isinstance(source.get("records"), list):
        cli.error("invalid G0 input")
    records = source["records"]
    if any(rec.get("quality", {}).get("gate") != "G0" for rec in records):
        cli.error("input must contain G0 only")
    raw_files = sorted(args.raw_dir.glob("raw-*.json"))
    raw_sources = [json.loads(path.read_text(encoding="utf8")) for path in raw_files]
    if not raw_files or not raw_sources:
        cli.error("raw source snapshots required for explicit IDs")
    verified, review, report = verify(
        records, raw_sources,
        lambda qid: retrieve_entity(qid, args.wikidata_fixtures),
        ts, limit=args.limit)
    args.output.mkdir(parents=True, exist_ok=True)
    for path, value in (
        ("g1-identity-evidence.json", {"schemaVersion": 1, "records": verified}),
        ("review.json", {"schemaVersion": 1, "entries": review}),
        ("report.json", report),
    ):
        (args.output / path).write_text(
            json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
            encoding="utf8")
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
