#!/usr/bin/env python3
"""Ferrata source census G0: OSM physical ways != route relations != official routes.

Reuses the exact OSM-node topology parser in import_trail_network_v1.
No public/, SEO, published routes, inferred approaches/descents or new cron.
Source: OpenStreetMap contributors, ODbL 1.0; see the canonical metadata bible §12.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from import_trail_network_v1 import (
    ENDPOINTS, build_graph, canonical_source_json, validate_bbox,
)

ROOT = Path(__file__).resolve().parents[1]
CHANNEL = "OSM_VIA_FERRATA_SOURCE_CENSUS_G0_V1"
BBOX = (46.38, 11.68, 46.45, 11.79)  # bounded Val di Fassa; prior real OSM pilot
DEFAULT_OUT = ROOT / "build/via-ferrata-g0"
SAT_SNAPSHOT = ROOT / "data/snapshots/sat-nominal-catasto-2025-g0.json"
NAME_HINT = re.compile(r"\b(?:ferrata|klettersteig|via[\s-]+ferrata)\b", re.I)
SAT_CODE = re.compile(r"^[EO][0-9]{2,4}[A-Z]?$")
BAD_TAG = {"", "no", "none", "false", "unknown", "n/a"}  # numeric 0 is a valid OSM ferrata grade
SOURCE_LIMIT = 5000


def query_for_bbox(bbox=BBOX):
    """Only local source ways get geometry; no remote relation-member expansion."""
    validate_bbox(bbox)
    s, w, n, e = bbox
    area = f"({s},{w},{n},{e})"
    return (
        "[out:json][timeout:65];("
        f'way["highway"="via_ferrata"]{area};'
        f'way["via_ferrata"]{area};'
        f'way["via_ferrata_scale"]{area};'
        f'way["name"~"ferrata|klettersteig",i]{area};'
        ");out meta geom;"
        "("
        f'relation["type"="route"]["route"~"^(via_ferrata|ferrata)$"]{area};'
        f'relation["type"="route"]["name"~"ferrata|klettersteig",i]{area};'
        ");out meta;"
    )


def fetch_pilot(bbox=BBOX, *, endpoints=ENDPOINTS):
    """Explicit, bounded one-shot test; never called during offline replay."""
    query = query_for_bbox(bbox)
    errors = []
    for endpoint in endpoints:
        try:
            req = Request(endpoint, data=urlencode({"data": query}).encode("utf-8"),
                          headers={"User-Agent": "CimaBecco-via-ferrata-g0/1.0 (https://www.cimabecco.it)",
                                   "Accept": "application/json",
                                   "Content-Type": "application/x-www-form-urlencoded"})
            with urlopen(req, timeout=125) as response:
                if response.status != 200:
                    raise ValueError("HTTP status is not 200")
                data = json.load(response)
            validate_source(data)
            return data
        except (HTTPError, URLError, TimeoutError, ValueError, OSError, json.JSONDecodeError) as exc:
            errors.append(f"{endpoint}: {str(exc)[:120]}")
    raise RuntimeError("No validated Overpass response: " + "; ".join(errors))


def validate_source(source):
    if (not isinstance(source, dict) or not isinstance(source.get("elements"), list)
            or source.get("remark") or not 1 <= len(source["elements"]) <= SOURCE_LIMIT):
        raise ValueError("Incomplete, failed or oversized OSM source response")
    seen = set()
    for item in source["elements"]:
        if (not isinstance(item, dict) or item.get("type") not in {"way", "relation"}
                or type(item.get("id")) is not int or item["id"] < 1):
            raise ValueError("Unexpected or unidentified OSM object")
        key = (item["type"], item["id"])
        if key in seen:
            raise ValueError("Duplicate OSM identifier in one snapshot")
        seen.add(key)
    return source


def _tag(tags, key):
    val = tags.get(key)
    return val.strip() if isinstance(val, str) and val.strip() else None


def _explicit_way(tags):
    """Technical OSM evidence, not an inspection or current CAI/SAT certification."""
    return (_tag(tags, "highway") == "via_ferrata"
            or str(_tag(tags, "via_ferrata") or "").lower() in
            {"yes", "designated", "official", "true", "1"}
            or str(_tag(tags, "via_ferrata_scale") or "").lower() not in BAD_TAG)


def _source_fact(value, source_type, osm_id, tag_name, updated_at, captured_at):
    if value is None or (isinstance(value, str) and value.lower() in BAD_TAG):
        return None
    return {
        "value": value, "unit": "original_scale",
        "method": "reported", "sourceId": f"osm:{source_type}/{osm_id}:{tag_name}",
        "sourceUrl": f"https://www.openstreetmap.org/{source_type}/{osm_id}",
        "licence": "ODbL 1.0", "retrievedAt": captured_at,
        "sourceUpdatedAt": updated_at, "validFrom": None, "validUntil": None,
        "confidence": "source_tag_only",
    }


def _historical_index(path):
    """SAT PDF 2025 only; never current SA/SAA/VF or identity reconciliation."""
    if path is None:
        return {}
    source = json.loads(Path(path).read_text(encoding="utf-8"))
    rows = source.get("historicalSourceRecords")
    if not isinstance(rows, list) or len(rows) > 2000:
        raise ValueError("Invalid SAT historical snapshot")
    by_code = defaultdict(list)
    provenance = source.get("source") or {}
    if not isinstance(provenance, dict):
        raise ValueError("Invalid SAT source provenance")
    for row in rows:
        code = row.get("satTrailNumber")
        if isinstance(code, str) and SAT_CODE.fullmatch(code):
            by_code[code].append({
                **row,
                "_officialSourceUrl": provenance.get("document"),
                "_sourcePdfSha256": provenance.get("originalPdfSha256"),
                "_sourceLicence": provenance.get("license"),
            })
    return by_code


def _historic_review(tags, index):
    # A shared path number is NEVER identity; these are suggestions for review.
    codes = set()
    for key in ("reg_ref", "ref"):
        value = _tag(tags, key)
        if value and SAT_CODE.fullmatch(value):
            codes.add(value)
    result = []
    for code in sorted(codes):
        rows = index.get(code, [])
        for row in rows:
            result.append({
                "satTrailNumber": code,
                "categoryAsOf": row.get("categoryAsOf"),
                "historicalOfficialCategory": row.get("historicalOfficialCategory"),
                "historicalDifficultyOriginal": row.get("historicalDifficultyAsPrinted"),
                "sourceRow": row.get("sourceRow"),
                "sourceUrl": row.get("_officialSourceUrl"),
                "sourcePdfSha256": row.get("_sourcePdfSha256"),
                "licence": row.get("_sourceLicence"),
                "sourceDate": row.get("categoryAsOf"),
                "method": "historical_official_pdf_transcription",
                "identityVerified": False, "currentCategoryVerified": False,
                "matchMethod": "unverified_exact_textual_code",
                "reviewReason": ("duplicate_historical_code" if len(rows) != 1
                                 else "historical_code_not_crosswalk"),
            })
    return result


def _safety():
    return {
        "safetyVerified": False, "equipmentInspected": False,
        "traversabilityVerified": False, "accessVerified": False,
        "closureStatusVerified": False, "routingAllowed": False,
        "seoIndexable": False, "canonicalIdentityVerified": False,
    }


def normalize(source, *, bbox=BBOX, captured_at=None, sat_index=None):
    """Derive reviewable ferrata candidates without upgrading any route to G1/G2."""
    validate_source(source)
    validate_bbox(bbox)
    sat_index = sat_index or {}
    graph = build_graph(source, bbox=bbox,
                        at=captured_at or "source-acquisition-time-unavailable",
                        max_ways=SOURCE_LIMIT)
    originals = {(row["type"], row["id"]): row for row in source["elements"]}
    ferrata_relation_ids = {
        item["osmRelationId"] for item in graph["routeRelations"]
        if item["routeType"] in ("ferrata", "via_ferrata")
    }
    segments = []
    counts = Counter()
    for segment in graph["segments"]:
        way_id = int(segment["sourceIds"]["osmWay"].split("/")[1])
        tags = segment["sourceTags"]
        relation_ids = sorted(set(segment["routeRelationIds"]) & ferrata_relation_ids)
        explicit = _explicit_way(tags)
        hint = bool(NAME_HINT.search(_tag(tags, "name") or ""))
        if not (explicit or relation_ids or hint):
            continue
        evidence = ("explicit_osm_way" if explicit else
                    "ferrata_relation_member_only" if relation_ids else "name_only")
        counts[evidence] += 1
        technical = _source_fact(_tag(tags, "via_ferrata_scale"), "way",
                                 way_id, "via_ferrata_scale",
                                 segment.get("sourceUpdatedAt"), captured_at)
        segments.append({
            "id": segment["id"], "kind": "ferrata_physical_segment_candidate",
            "qualityGate": "G0", "evidence": evidence,
            "sourceIds": segment["sourceIds"],
            "sourceUrl": f"https://www.openstreetmap.org/way/{way_id}",
            "sourceUpdatedAt": segment.get("sourceUpdatedAt"),
            "nameFromSource": _tag(tags, "name:it") or _tag(tags, "name"),
            "technicalScaleOriginal": technical,
            "caiDifficulty": None, "geometry": segment["geometry"],
            "osmNodeIds": segment["osmNodeIds"],
            "lengthDerivedM": segment["lengthM"],
            "relationsObservedInSample": segment["routeRelationIds"],
            "ferrataRelationsObservedInSample": relation_ids,
            "accessRestrictionSourceTag": (
                {k: tags[k] for k in ("access", "foot")
                 if tags.get(k) in ("no", "private")} or None),
            "equipmentDocumented": None,
            "approachRouteVerified": None, "descentRouteVerified": None,
            "nearbyRefugesVerified": [], "summitAccessVerified": [],
            "historicalSatCodeCandidates": _historic_review(tags, sat_index),
            "originalSourceTags": tags,
            "quality": _safety(),
        })
    relations = []
    for relation in graph["routeRelations"]:
        rid = relation["osmRelationId"]
        original = originals[("relation", rid)]
        tags = original.get("tags") or {}
        is_explicit = relation["routeType"] in ("ferrata", "via_ferrata")
        name_hint = bool(NAME_HINT.search(relation.get("name") or ""))
        if not is_explicit and not name_hint:
            continue
        counts["explicit_osm_relation" if is_explicit else "name_only_relation"] += 1
        relations.append({
            "id": f"osm:relation/{rid}", "kind": "ferrata_itinerary_candidate",
            "qualityGate": "G0",
            "evidence": "explicit_osm_route_relation" if is_explicit else "name_only",
            "sourceIds": {"osmRelation": f"relation/{rid}"},
            "sourceUrl": relation["sourceUrl"],
            "sourceUpdatedAt": relation["sourceUpdatedAt"],
            "nameFromSource": relation.get("name"),
            "technicalScaleOriginal": _source_fact(
                _tag(tags, "via_ferrata_scale"), "relation", rid,
                "via_ferrata_scale", relation["sourceUpdatedAt"], captured_at),
            "memberWayIdsInSourceOrder": [m["osmWayId"] for m in relation["members"]],
            "memberRolesInSourceOrder": [m["role"] for m in relation["members"]],
            "unresolvedMemberWayIds": relation["missingMemberWayIds"],
            "mappedMemberWayCount": relation["mappedMemberWays"],
            "topologyContinuousOnlyInObservedOSMWays": (
                relation["topologyContinuousInMappedWays"]),
            "topologyComponentCountInObservedOSMWays": relation["topologyComponentCount"],
            "itineraryGeometry": None,  # never draw a stitched/fictitious ferrata
            "startVerified": None, "endVerified": None,
            "approachVerified": None, "descentVerified": None,
            "operatorReported": relation.get("operator"),
            "historicalSatCodeCandidates": _historic_review(tags, sat_index),
            "quality": _safety(),
        })
    if not segments and not relations:
        raise ValueError("No ferrata candidates in bounded source; pilot not validated")
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL, "qualityGate": "G0",
        "source": "OpenStreetMap", "licence": "ODbL 1.0",
        "capturedAtUtc": captured_at, "bbox": list(bbox),
        "sourceSnapshotSha256": sha256(canonical_source_json(source).encode()).hexdigest(),
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False,
        "technicalClassificationIsSourceReportedNotOfficiallyCertified": True,
        "claimsOfSafetyOrPhysicalAccess": False,
        "counts": {
            "sourceObjects": len(source["elements"]),
            "physicalGraphSegmentsInSource": len(graph["segments"]),
            "physicalFerrataCandidateSegments": len(segments),
            "ferrataItineraryCandidateRelations": len(relations),
            "classificationEvidence": dict(sorted(counts.items())),
            "partialFerrataRelations": sum(bool(r["unresolvedMemberWayIds"]) for r in relations),
        },
        "segments": segments, "itineraryRelations": relations,
    }


def _safe_output(path):
    resolved = Path(path).resolve()
    if resolved == ROOT or ROOT / "public" == resolved or ROOT / "data" == resolved:
        raise ValueError("G0 output must not enter public/ or data/")
    if (ROOT / "public") in resolved.parents or (ROOT / "data") in resolved.parents:
        raise ValueError("G0 source and candidates cannot be published")
    return resolved


def write_outputs(out_dir, source, normalized, *, record_original):
    out = _safe_output(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    raw = (canonical_source_json(source) + "\n").encode("utf-8")
    digest = normalized["sourceSnapshotSha256"]
    if record_original:
        original_path = out / "raw" / (digest + ".json")
        original_path.parent.mkdir(exist_ok=True)
        if original_path.is_file():
            if original_path.read_bytes() != raw:
                raise ValueError("Immutable source snapshot mismatch")
        else:
            original_path.write_bytes(raw)
    target = out / "via-ferrata-candidates-g0-v1.json"
    target.write_text(json.dumps(normalized, ensure_ascii=False, sort_keys=True,
                                 indent=2) + "\n", encoding="utf-8")
    summary = {k: normalized[k] for k in (
        "releaseChannel", "qualityGate", "bbox", "capturedAtUtc",
        "sourceSnapshotSha256", "counts", "isPublished", "seoIndexable")}
    (out / "via-ferrata-audit-g0-v1.json").write_text(
        json.dumps(summary, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8")
    return target


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    inp = parser.add_mutually_exclusive_group(required=True)
    inp.add_argument("--source", type=Path, help="replay exact original Overpass JSON offline")
    inp.add_argument("--fetch", action="store_true", help="one bounded live Overpass fetch")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--captured-at", help="original UTC acquisition timestamp for offline replay")
    parser.add_argument("--without-sat-history", action="store_true")
    args = parser.parse_args(argv)
    if args.fetch and args.captured_at:
        parser.error("--captured-at is for known offline source acquisition times")
    source = fetch_pilot() if args.fetch else json.loads(args.source.read_text(encoding="utf-8"))
    at = (datetime.now(timezone.utc).isoformat(timespec="seconds")
          if args.fetch else args.captured_at)
    historic = _historical_index(None if args.without_sat_history else SAT_SNAPSHOT)
    result = normalize(source, captured_at=at, sat_index=historic)
    path = write_outputs(args.out_dir, source, result, record_original=args.fetch)
    print(json.dumps({"output": str(path), "counts": result["counts"],
                      "sourceSnapshotSha256": result["sourceSnapshotSha256"]},
                     ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
