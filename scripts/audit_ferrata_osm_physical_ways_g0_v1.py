#!/usr/bin/env python3
"""G0 physical OSM evidence for OFFICIAL-G2 ferratas with legacy name hints.

Input: canonical official G2 dossiers + existing G0 route-tile census.
Transport: OSM API 0.6 relation/{id}/full with bounded XML, no Overpass bbox
reconstruction, no creation of same_as or navigable ferrata trajectories.

OSM relation member ways can contain normal hikes and approach/return paths.
Only way-level explicit ferrata tags become technical-way EVIDENCE, still G0.
Reference coordinates on the official G2 pages describe a whole-tour start,
NOT the technical entry or exit. No geometric proximity proves identity.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

from audit_ferrata_legacy_routes_g0_v1 import DATA, ROOT, census
from audit_ferrata_official_osm_name_review_g0_v1 import (
    OFFICIAL, CHANNEL as NAME_CHANNEL, review,
)

CHANNEL = "OSM_FERRATA_PHYSICAL_WAY_EVIDENCE_G0_V1"
OUT = ROOT / "build/via-ferrata-g0/official-osm-physical-evidence"
BASE = "https://api.openstreetmap.org/api/0.6/relation/"
MAX_PAIRS = 12
MAX_XML_BYTES = 4_000_000
MAX_NODES = 60_000
MAX_WAYS = 2_000
BAD_TAG = {"", "no", "false", "none", "unknown", "n/a"}


def api_url(relation_id):
    if not isinstance(relation_id, str) or not re.fullmatch(r"[1-9][0-9]*", relation_id):
        raise ValueError("Unsafe OSM relation ID")
    return BASE + relation_id + "/full"


def physical_ferrata(tags):
    """Only explicit WAY-LEVEL physical evidence; no relation grade inheritance."""
    if not isinstance(tags, dict):
        return False
    highway = tags.get("highway", "").strip().lower()
    via = tags.get("via_ferrata", "").strip().lower()
    grade = tags.get("via_ferrata_scale", "").strip().lower()
    return highway == "via_ferrata" or (
        via != "" and via not in BAD_TAG
    ) or (
        grade != "" and grade not in BAD_TAG
    )


def _attrs_tags(element):
    return {t.get("k"): t.get("v", "") for t in element.findall("tag") if t.get("k")}


def haversine_m(a, b):
    lat1, lon1 = a
    lat2, lon2 = b
    rad = math.pi / 180
    dlat, dlon = (lat2 - lat1) * rad, (lon2 - lon1) * rad
    s = math.sin(dlat / 2)**2 + math.cos(lat1 * rad) * math.cos(lat2 * rad) * math.sin(dlon / 2)**2
    return 12742000 * math.asin(min(1, math.sqrt(s)))


def _component_groups(ways):
    """Connected technical WAY components by *exact shared OSM node IDs* only."""
    adjacency = {int(w["osmWayId"]): set() for w in ways}
    index = {}
    for way in ways:
        wid = int(way["osmWayId"])
        for node in way["osmNodeIds"]:
            index.setdefault(node, set()).add(wid)
    for way_ids in index.values():
        for wid in way_ids:
            adjacency[wid].update(way_ids - {wid})
    seen, components = set(), []
    for start in sorted(adjacency):
        if start in seen:
            continue
        pending = [start]
        group = []
        while pending:
            wid = pending.pop()
            if wid in seen:
                continue
            seen.add(wid)
            group.append(wid)
            pending.extend(sorted(adjacency[wid] - seen, reverse=True))
        components.append(sorted(group))
    return sorted(components, key=lambda group: group[0])


def parse_relation_full(xml, *, relation_id, source_point, captured_at=None):
    """Bounded response => explicit member-way geometry, not an inferred route."""
    url = api_url(relation_id)
    if not isinstance(xml, bytes) or not xml or len(xml) > MAX_XML_BYTES:
        raise ValueError("Empty or oversized official OSM response")
    if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
        raise ValueError("Reject DTD/entity in source XML")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise ValueError("Malformed OSM source XML") from exc
    if root.tag != "osm":
        raise ValueError("Not an OSM API document")
    nodes = {}
    node_ferrata_annotations = {}
    for el in root.findall("node"):
        sid = el.get("id")
        if sid in nodes:
            raise ValueError("Duplicate OSM node in source")
        try:
            lat, lon = float(el.get("lat")), float(el.get("lon"))
        except (TypeError, ValueError) as exc:
            raise ValueError("OSM node lacks coordinates") from exc
        if not (44 <= lat <= 48 and 8 <= lon <= 15 and math.isfinite(lat) and math.isfinite(lon)):
            raise ValueError("OSM nodes outside bounded Alpine pilot")
        nodes[sid] = (lat, lon)
        node_tag = _attrs_tags(el).get("via_ferrata")
        if node_tag in ("start", "end", "entrance", "exit"):
            node_ferrata_annotations[sid] = node_tag
    if len(nodes) > MAX_NODES:
        raise ValueError("Source node count exceeds limit")
    ways = {}
    for way in root.findall("way"):
        sid = way.get("id")
        if sid in ways:
            raise ValueError("Duplicate OSM way in response")
        refs = [nd.get("ref") for nd in way.findall("nd")]
        ways[sid] = {
            "refs": refs, "tags": _attrs_tags(way),
            "updated": way.get("timestamp"),
        }
    if len(ways) > MAX_WAYS:
        raise ValueError("Source way count exceeds limit")
    relations = root.findall("relation")
    selected = [r for r in relations if r.get("id") == relation_id]
    if len(selected) != 1:
        raise ValueError("Requested OSM relation is absent or duplicated")
    relation = selected[0]
    rt = _attrs_tags(relation)
    members = relation.findall("member")
    if not members:
        raise ValueError("OSM relation has no members")
    refs = [m.get("ref") for m in members if m.get("type") == "way"]
    if not refs:
        raise ValueError("OSM relation has no direct way members")
    if any(r not in ways for r in refs):
        raise ValueError("Missing direct way member from /full response")
    if len(set(refs)) != len(refs):
        raise ValueError("Repeated way member requires manual ordering review")
    if not isinstance(source_point, dict) or not all(
        isinstance(source_point.get(k), (int, float)) and math.isfinite(source_point[k])
        for k in ("lat", "lng")
    ):
        raise ValueError("Official whole-tour reference coordinate missing")
    recorded, generic = [], []
    for wid in refs:
        way = ways[wid]
        node_ids = way["refs"]
        if len(node_ids) < 2 or any(n not in nodes for n in node_ids):
            raise ValueError("Incomplete ordered node geometry for direct member way")
        tags = way["tags"]
        if not physical_ferrata(tags):
            generic.append(wid)
            continue
        coords = [nodes[n] for n in node_ids]
        length_m = round(sum(haversine_m(a, b) for a, b in zip(coords, coords[1:])), 1)
        source_dist = round(min(haversine_m((source_point["lat"], source_point["lng"]), xy)
                                for xy in coords), 1)
        recorded.append({
            "osmWayId": wid,
            "osmWayUrl": f"https://www.openstreetmap.org/way/{wid}",
            "memberRole": next(m.get("role", "") for m in members
                               if m.get("type") == "way" and m.get("ref") == wid),
            "wayTagsRelevant": {
                k: tags[k] for k in ("highway", "via_ferrata", "via_ferrata_scale",
                                    "name", "ref", "source:geometry", "website")
                if k in tags
            },
            "sourceUpdatedAt": way["updated"],
            "lengthAsOSMPolylineM": length_m,
            "minDistanceToOfficialTourReferencePointM": source_dist,
            "osmNodeIds": node_ids,
            "geometry": {
                "type": "LineString",
                "coordinates": [[round(lon, 7), round(lat, 7)] for lat, lon in coords],
            },
            "physicalWayEvidence": True,
            "partOfNameCandidateRelation": True,
            "isCompleteTechnicalFerrata": False,
            "technicalEntranceVerified": False,
            "technicalExitVerified": False,
            "osmToOfficialIdentityVerified": False,
            "navigable": False,
        })
    recorded.sort(key=lambda item: int(item["osmWayId"]))
    on_explicit_ways = {n for way in recorded for n in way["osmNodeIds"]}
    node_hints = [{
        "osmNodeId": ref, "sourceTag": node_ferrata_annotations[ref],
        "coordinate": [round(nodes[ref][1], 7), round(nodes[ref][0], 7)],
        "tagIsNotIndependentFieldVerification": True,
        "technicalEntranceOrExitVerified": False,
    } for ref in sorted(on_explicit_ways, key=int) if ref in node_ferrata_annotations]
    return {
        "osmRelationId": relation_id,
        "osmRelationSourceUrl": f"https://www.openstreetmap.org/relation/{relation_id}",
        "osmSourceApiUrl": url,
        "sourceSha256": sha256(xml).hexdigest(),
        "capturedAt": captured_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sourceLicence": "OpenStreetMap contributors · ODbL 1.0",
        "relationTagsRelevant": {
            k: rt[k] for k in ("type", "route", "name", "ref", "website", "via_ferrata_scale")
            if k in rt
        },
        "relationDirectWayMembers": len(refs),
        "physicalExplicitFerrataWayCount": len(recorded),
        "nonExplicitDirectWayCount": len(generic),
        "nonExplicitDirectWayIdsNotRoute": generic,
        "physicalWayComponentsBySharedNodeId": _component_groups(recorded),
        "nodeLevelEntryExitTagHintsG0": node_hints,
        "physicalWayEvidence": recorded,
        "wholeRouteGeometryAssembled": False,
        "technicalStartEndVerified": False,
        "osmToOfficialIdentityVerified": False,
        "routingAllowed": False,
        "sourceReferencePointIsNotFerrataEntrance": True,
    }


def fetch_xml(url, timeout=17):
    if not url.startswith(BASE) or not re.fullmatch(r"[1-9][0-9]*/full", url[len(BASE):]):
        raise ValueError("Unsafe OSM source URL")
    req = Request(url, headers={
        "User-Agent": "CimaBeccoFerrataSourceAudit/1.0 (+https://www.cimabecco.it/)",
        "Accept": "application/xml, text/xml;q=0.9",
    })
    with urlopen(req, timeout=timeout) as response:
        if urlparse(response.geturl()).hostname != "api.openstreetmap.org":
            raise ValueError("OSM API redirected outside authoritative host")
        data = response.read(MAX_XML_BYTES + 1)
        if not data or len(data) > MAX_XML_BYTES:
            raise ValueError("OSM XML missing/oversized")
        return data


def run_audit(official, legacy, *, fetcher=fetch_xml, delay_seconds=0):
    names = review(official, legacy)
    if names.get("releaseChannel") != NAME_CHANNEL:
        raise ValueError("Name-only input gate drift")
    pairs = names["reviewPairs"]
    if len(pairs) > MAX_PAIRS:
        raise ValueError("Too many candidates: split into explicitly bounded batches")
    by_slug = {r["slug"]: r for r in official["entities"]}
    if len(by_slug) != len(official["entities"]):
        raise ValueError("Duplicate official slugs")
    scanned, failed = [], []
    for i, pair in enumerate(pairs):
        slug = pair["officialSlug"]
        rid = pair["osmRelation"].removeprefix("relation/")
        url = api_url(rid)
        doc = by_slug[slug]
        try:
            xml = fetcher(url)
            evidence = parse_relation_full(
                xml, relation_id=rid, source_point=doc["geo"]["point"],
            )
            evidence["officialFerrataId"] = doc["id"]
            evidence["officialSlug"] = slug
            evidence["officialSourceUrl"] = pair["officialSourceUrl"]
            evidence["osmMatchedNameG0"] = pair["osmSourceName"]
            evidence["nameMatchReasonG0"] = pair["evidence"]
            scanned.append(evidence)
        except (HTTPError, URLError, OSError, ValueError) as exc:
            failed.append({
                "officialSlug": slug, "osmRelation": pair["osmRelation"],
                "sourceUrl": url, "errorType": type(exc).__name__,
                "errorMessage": str(exc)[:180],
                "promoted": False,
            })
        if delay_seconds and i + 1 < len(pairs):
            time.sleep(delay_seconds)
    scanned.sort(key=lambda row: (row["officialSlug"], row["osmRelationId"]))
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "sourceReleaseChannel": names["releaseChannel"],
        "sourceLicences": ["OpenStreetMap contributors · ODbL 1.0", "official provider source facts"],
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "newG1IdentityLinks": 0, "newG2Dossiers": 0, "newG3TechnicalRoutes": 0,
        "isRouteGraph": False, "routingAllowed": False, "publicDataModified": False,
        "counts": {
            "officialG2Reviewed": names["counts"]["officialG2"],
            "osmG0RelationCandidates": names["counts"]["osmG0Candidates"],
            "reviewOnlyNamePairs": len(pairs),
            "fetchedFullRelations": len(scanned),
            "sourceFetchOrIntegrityErrors": len(failed),
            "physicalExplicitWaySegments": sum(len(row["physicalWayEvidence"]) for row in scanned),
            "pairsWithPhysicalWayEvidence": sum(bool(row["physicalWayEvidence"]) for row in scanned),
            "verifiedOfficialOsmCrosswalks": 0,
        },
        "physicalWayReviewEvidence": scanned,
        "sourceErrors": failed,
    }


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--official", type=Path, default=OFFICIAL)
    parser.add_argument("--data-dir", type=Path, default=DATA)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--delay", type=float, default=1.1)
    parser.add_argument("--min-fetched", type=int, default=1)
    args = parser.parse_args(argv)
    target = args.out.resolve()
    if not target.is_relative_to((ROOT / "build").resolve()):
        raise ValueError("Ferrata source evidence output must stay in build/, not public/")
    if not 0 <= args.min_fetched <= MAX_PAIRS or not 0 <= args.delay <= 10:
        raise ValueError("Invalid bounded request parameters")
    official = json.loads(args.official.read_text(encoding="utf-8"))
    legacy_dir = args.data_dir
    manifest = json.loads((legacy_dir / "routes-manifest.json").read_text(encoding="utf-8"))
    legacy = census(manifest, legacy_dir, None)
    result = run_audit(official, legacy, delay_seconds=args.delay)
    target.mkdir(parents=True, exist_ok=True)
    (target / "physical-way-review-g0-v1.json").write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(result["counts"], sort_keys=True))
    for row in result["physicalWayReviewEvidence"]:
        print(json.dumps({
            "officialSlug": row["officialSlug"], "osmRelation": row["osmRelationId"],
            "physicalWayCount": row["physicalExplicitFerrataWayCount"],
            "physicalWayIds": [x["osmWayId"] for x in row["physicalWayEvidence"]],
            "memberWayCount": row["relationDirectWayMembers"],
            "technicalComponents": len(row["physicalWayComponentsBySharedNodeId"]),
        }, sort_keys=True))
    if result["counts"]["fetchedFullRelations"] < args.min_fetched:
        raise SystemExit("Insufficient real OSM source responses; no geometry promoted")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError) as exc:
        sys.exit(str(exc))
