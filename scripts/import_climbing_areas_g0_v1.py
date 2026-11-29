#!/usr/bin/env python3
"""Cima Becco §13: bounded, metadata-only G0 census of climbing areas and crags.

OpenStreetMap and OpenBeta are independent sources. This importer NEVER merges
their identities, computes access, classifies ferratas, or publishes SEO pages.
All outputs are staging artifacts; no modification to public/data or frontend.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BBOX = (45.87, 10.82, 45.99, 11.03)  # Arco / Valle del Sarca
OVERPASS = ("https://overpass-api.de/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter")
OPENBETA = "https://api.openbeta.io"
USER_AGENT = "CimaBecco-Climbing-Areas/1.0 (https://www.cimabecco.it)"
LICENCES = {"osm": "ODbL-1.0", "openbeta": "CC0-1.0"}
GRAPHQL = """
query CimaBeccoAreas($tokens: [String!]!, $limit: Int!, $offset: Int!) {
  areas(filter: {leaf_status: {isLeaf: true}, path_tokens: {tokens: $tokens}},
        limit: $limit, offset: $offset) {
    uuid area_name pathTokens metadata { lat lng }
  }
}
"""


def text_value(value, max_len=600):
    return value.strip()[:max_len] if isinstance(value, str) and value.strip() else None


def safe_int(value):
    if isinstance(value, bool) or value is None:
        return None
    raw = str(value).strip()
    if not re.fullmatch(r"\d{1,6}", raw):
        return None
    number = int(raw)
    return number if number <= 100000 else None


def coordinates(lat, lon):
    if isinstance(lat, bool) or isinstance(lon, bool):
        return None
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return None
    if 35 <= lat <= 49 and 5 <= lon <= 20:
        return {"lat": lat, "lon": lon}
    return None


def slug_candidate(name):
    value = unicodedata.normalize("NFKD", name.lower())
    value = "".join(x for x in value if not unicodedata.combining(x))
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-") or None


def osm_type(tags):
    climb = (tags.get("climbing") or "").lower().strip()
    sport = (tags.get("sport") or "").lower().strip()
    leisure = (tags.get("leisure") or "").lower().strip()
    if (tags.get("indoor") == "yes" or leisure in {"sports_centre", "sports_hall"}
            or tags.get("building") or climb in {"ferrata", "via_ferrata", "gym"}
            or tags.get("route") == "via_ferrata" or sport == "via_ferrata"):
        return "out_of_scope"
    if climb == "area":
        return "climbing_area"
    if climb == "crag":
        return "climbing_crag"
    if climb == "sector":
        return "climbing_sector"
    if sport == "climbing":
        return "unclassified_climbing_site"
    return "out_of_scope"


def fact(value, source, retrieved_at, unit=None):
    return {"value": value, "unit": unit, "sourceId": source["sourceId"],
            "sourceUrl": source["url"], "licence": source["licence"],
            "retrievedAt": retrieved_at, "method": "reported",
            "confidence": "source_reported_unverified"}


def normalize_osm(element, retrieved_at):
    kind = element.get("type")
    eid = element.get("id")
    if kind not in {"node", "way", "relation"} or not isinstance(eid, int):
        return None, "bad_osm_identity"
    tags = element.get("tags") or {}
    if not isinstance(tags, dict):
        return None, "invalid_tags"
    entity_type = osm_type(tags)
    if entity_type in {"out_of_scope", "unclassified_climbing_site"}:
        return None, entity_type
    name = text_value(tags.get("name"))
    loc = element if kind == "node" else element.get("center") or {}
    point = coordinates(loc.get("lat"), loc.get("lon"))
    if not name or not point:
        return None, "missing_name_or_location"
    sid = f"osm:{kind}:{eid}"
    source = {"provider": "osm", "sourceId": sid,
              "url": f"https://www.openstreetmap.org/{kind}/{eid}",
              "licence": LICENCES["osm"], "retrievedAt": retrieved_at,
              "sourceUpdatedAt": element.get("timestamp")}
    facts = {}
    for key, tag in (("rock", "climbing:rock"), ("exposure", "climbing:orientation"),
                     ("accessReported", "access"), ("descriptionFromSource", "description")):
        value = text_value(tags.get(tag))
        if value is not None:
            facts[key] = fact(value, source, retrieved_at)
    raw_count = tags.get("climbing:routes")
    count = safe_int(raw_count)
    if count is not None:
        facts["routesCountReported"] = fact(count, source, retrieved_at, "routes")
    # Range tags are not converted into route-level grades.
    ranges = {key: text_value(value) for key, value in tags.items()
              if key.startswith("climbing:grade:") and text_value(value)}
    if ranges:
        facts["sourceGradeTags"] = fact(dict(sorted(ranges.items())), source, retrieved_at)
    return {
        "id": sid, "kind": entity_type, "name": name,
        "slugCandidate": slug_candidate(name), "slug": None, "aliases": [],
        "geo": {"point": point, "area": None,
                "pointMethod": "osm_node" if kind == "node" else "osm_geometry_center_not_access"},
        "sourceIds": {"osm": {"type": kind, "id": eid}},
        "facts": facts, "relations": [], "media": [], "textSources": [],
        "restrictions": [], "alerts": [], "source": source,
        "editorialStatus": "raw", "quality": {
            "gate": "G0", "identityVerified": False, "geoAreaVerified": False,
            "publishable": False, "seoIndexable": False,
            "noSafetyOrAccessInference": True
        }
    }, None


def normalize_openbeta(area, retrieved_at):
    uuid = text_value(area.get("uuid"), 100)
    name = text_value(area.get("area_name"))
    loc = area.get("metadata") or {}
    point = coordinates(loc.get("lat"), loc.get("lng")) if isinstance(loc, dict) else None
    if not uuid or not re.fullmatch(r"[0-9a-fA-F-]{16,64}", uuid):
        return None, "invalid_openbeta_id"
    if not name or not point:
        return None, "missing_name_or_location"
    sid = "openbeta:area:" + uuid.lower()
    source = {"provider": "openbeta", "sourceId": sid,
              "url": "https://openbeta.io/areas/" + uuid,
              "licence": LICENCES["openbeta"], "retrievedAt": retrieved_at,
              "sourceUpdatedAt": None}
    tokens = area.get("pathTokens") or []
    if not isinstance(tokens, list) or any(not isinstance(t, str) for t in tokens):
        tokens = []
    # A leaf area can be a sector or a crag: never infer "district" from a name.
    return {
        "id": sid, "kind": "climbing_area_unclassified", "name": name,
        "slugCandidate": slug_candidate(name), "slug": None, "aliases": [],
        "geo": {"point": point, "area": None, "pointMethod": "openbeta_area_metadata"},
        "sourceIds": {"openbeta": uuid}, "facts": {},
        "sourceHierarchyTokens": tokens, "relations": [], "media": [],
        "textSources": [], "restrictions": [], "alerts": [], "source": source,
        "editorialStatus": "raw", "quality": {
            "gate": "G0", "identityVerified": False, "hierarchyVerified": False,
            "publishable": False, "seoIndexable": False
        }
    }, None


def query_osm(bbox):
    box = ",".join(map(str, bbox))
    return ("[out:json][timeout:70];("
            f'nwr["climbing"~"^(area|crag|sector)$"]({box});'
            f'nwr["sport"="climbing"]({box});'
            ");out meta center;")


def fetch_osm(bbox):
    query = query_osm(bbox)
    failures = []
    for server in OVERPASS:
        url = server + "?" + urlencode({"data": query})
        req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        try:
            with urlopen(req, timeout=105) as resp:
                data = json.loads(resp.read(25_000_000).decode("utf-8"))
                if not isinstance(data.get("elements"), list):
                    raise ValueError("elements missing or invalid")
                return data, {"endpoint": server, "status": resp.status,
                              "etag": resp.headers.get("ETag"),
                              "lastModified": resp.headers.get("Last-Modified")}
        except (HTTPError, URLError, TimeoutError, ValueError, OSError) as err:
            failures.append({"endpoint": server, "reason": str(err)[:160]})
    raise RuntimeError("OSM source unavailable: " + json.dumps(failures))


def fetch_openbeta(limit, offset):
    body = json.dumps({"query": GRAPHQL, "variables": {
        "tokens": ["Italy"], "limit": limit, "offset": offset}}).encode("utf-8")
    req = Request(OPENBETA, data=body, method="POST", headers={
        "User-Agent": USER_AGENT, "Content-Type": "application/json",
        "Accept": "application/json"})
    with urlopen(req, timeout=85) as resp:
        data = json.loads(resp.read(20_000_000).decode("utf-8"))
        if data.get("errors") or not isinstance((data.get("data") or {}).get("areas"), list):
            raise ValueError("OpenBeta GraphQL error or missing areas")
        return data, {"endpoint": OPENBETA, "status": resp.status,
                      "etag": resp.headers.get("ETag"),
                      "lastModified": resp.headers.get("Last-Modified")}


def normalize_batch(osm_payload, openbeta_payload, retrieved_at):
    normalized, review = [], []
    seen = set()
    osm_elements = (osm_payload or {}).get("elements") or []
    for element in osm_elements:
        rec, reason = normalize_osm(element, retrieved_at)
        if rec:
            if rec["id"] in seen:
                review.append({"provider": "osm", "id": rec["id"], "reason": "duplicate_source_id"})
            else:
                seen.add(rec["id"])
                normalized.append(rec)
        elif reason != "out_of_scope":
            review.append({"provider": "osm",
                           "id": f'{element.get("type")}:{element.get("id")}', "reason": reason})
    # Only explicit typed relation members; no nearest-neighbour parenthood.
    by_id = {rec["id"]: rec for rec in normalized}
    linked = 0
    for element in osm_elements:
        if element.get("type") != "relation" or osm_type(element.get("tags") or {}) != "climbing_area":
            continue
        parent = by_id.get(f'osm:relation:{element.get("id")}')
        if not parent:
            continue
        for member in element.get("members") or []:
            if not isinstance(member, dict) or member.get("role") not in {"crag", "sector"}:
                continue
            child = by_id.get(f'osm:{member.get("type")}:{member.get("ref")}')
            expected = "climbing_crag" if member["role"] == "crag" else "climbing_sector"
            if not child or child["kind"] != expected or child["id"] == parent["id"]:
                review.append({"provider": "osm", "id": parent["id"],
                               "reason": "unresolved_explicit_member", "member": member})
                continue
            parent["relations"].append({"type": "contains", "targetId": child["id"],
                "sourceId": parent["id"], "method": "osm_relation_member_role",
                "verifiedForPublication": False,
                "sourceUrl": parent["source"]["url"], "licence": LICENCES["osm"],
                "retrievedAt": retrieved_at})
            child["relations"].append({"type": "part_of", "targetId": parent["id"],
                "sourceId": parent["id"], "method": "osm_relation_member_role",
                "verifiedForPublication": False,
                "sourceUrl": parent["source"]["url"], "licence": LICENCES["osm"],
                "retrievedAt": retrieved_at})
            linked += 1
    areas = ((openbeta_payload or {}).get("data") or {}).get("areas") or []
    for area in areas:
        rec, reason = normalize_openbeta(area, retrieved_at)
        if rec:
            if rec["id"] in seen:
                review.append({"provider": "openbeta", "id": rec["id"],
                               "reason": "duplicate_source_id"})
            else:
                seen.add(rec["id"])
                normalized.append(rec)
        else:
            review.append({"provider": "openbeta", "id": area.get("uuid"), "reason": reason})
    normalized.sort(key=lambda r: r["id"])
    review.sort(key=lambda r: (r["provider"], str(r["id"]), r["reason"]))
    report = {
        "schemaVersion": 1, "retrievedAt": retrieved_at,
        "scope": "climbing_areas_and_crags_metadata_only", "osmInput": len(osm_elements),
        "openbetaInput": len(areas), "normalizedG0": len(normalized),
        "reviewCount": len(review), "kinds": dict(sorted(Counter(r["kind"] for r in normalized).items())),
        "reviewReasons": dict(sorted(Counter(r["reason"] for r in review).items())),
        "explicitRelationsPendingReview": linked, "crossSourceMerges": 0,
        "publishedG2": 0, "seoPagesCreated": 0,
        "note": "Pilot, never national coverage. OSM crags/areas and OpenBeta leaf areas are not automatically identical."
    }
    return normalized, review, report


def parse_bbox(raw):
    bbox = tuple(float(s) for s in raw.split(","))
    if len(bbox) != 4:
        raise ValueError("Expected four bbox values")
    s, w, n, e = bbox
    if not (35 <= s < n <= 49 and 5 <= w < e <= 20 and (n-s)*(e-w) <= .15):
        raise ValueError("Bbox outside pilot constraints")
    return bbox


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")


def minimal_osm_snapshot(payload):
    """Retain source facts without OSM mapper usernames, user IDs or changesets."""
    allowed = ("type", "id", "lat", "lon", "center", "timestamp",
               "version", "tags", "members")
    return {"elements": [{k: item[k] for k in allowed if k in item}
                         for item in payload.get("elements", [])]}


def minimal_openbeta_snapshot(payload):
    """Only the area fields queried from OpenBeta; no images or user data."""
    allowed = ("uuid", "area_name", "pathTokens", "metadata")
    return {"data": {"areas": [
        {k: item[k] for k in allowed if k in item}
        for item in (payload.get("data") or {}).get("areas", [])
    ]}}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--bbox", default=",".join(str(x) for x in BBOX))
    cli.add_argument("--source", choices=("osm", "openbeta", "both"), default="both")
    cli.add_argument("--openbeta-limit", type=int, default=25)
    cli.add_argument("--openbeta-offset", type=int, default=0)
    cli.add_argument("--fixture-osm", type=Path)
    cli.add_argument("--fixture-openbeta", type=Path)
    cli.add_argument("--retrieved-at", help="fixed ISO timestamp for reproducible offline tests")
    cli.add_argument("--output", type=Path, default=Path("build/climbing-areas-g0-v1"))
    args = cli.parse_args()
    try:
        bbox = parse_bbox(args.bbox)
    except (ValueError, TypeError) as err:
        cli.error(str(err))
    if not 1 <= args.openbeta_limit <= 50 or args.openbeta_offset < 0:
        cli.error("OpenBeta pilot limit 1-50 and offset nonnegative")
    ts = args.retrieved_at or datetime.now(timezone.utc).isoformat()
    if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)", ts):
        cli.error("--retrieved-at must be an ISO UTC timestamp")
    manifest = {"schemaVersion": 1, "retrievedAt": ts, "sources": []}
    osm_payload = openbeta_payload = None
    if args.source in ("osm", "both"):
        if args.fixture_osm:
            osm_payload = json.loads(args.fixture_osm.read_text(encoding="utf-8"))
            meta = {"endpoint": str(args.fixture_osm), "status": "offline_fixture"}
        else:
            osm_payload, meta = fetch_osm(bbox)
        if not isinstance(osm_payload.get("elements"), list):
            raise ValueError("Invalid OSM source payload")
        manifest["sources"].append({**meta, "provider": "osm", "licence": LICENCES["osm"],
            "bbox": bbox, "sourceSha256": sha256(json.dumps(osm_payload, sort_keys=True).encode()).hexdigest()})
    if args.source in ("openbeta", "both"):
        if args.fixture_openbeta:
            openbeta_payload = json.loads(args.fixture_openbeta.read_text(encoding="utf-8"))
            meta = {"endpoint": str(args.fixture_openbeta), "status": "offline_fixture"}
        else:
            openbeta_payload, meta = fetch_openbeta(args.openbeta_limit, args.openbeta_offset)
        if not isinstance((openbeta_payload.get("data") or {}).get("areas"), list):
            raise ValueError("Invalid OpenBeta source payload")
        manifest["sources"].append({**meta, "provider": "openbeta",
            "licence": LICENCES["openbeta"], "countryToken": "Italy",
            "limit": args.openbeta_limit, "offset": args.openbeta_offset,
            "sourceSha256": sha256(json.dumps(openbeta_payload, sort_keys=True).encode()).hexdigest()})
    records, review, report = normalize_batch(osm_payload, openbeta_payload, ts)
    if not records:
        raise RuntimeError("No normalized climbing areas. Check source, scope or schema.")
    args.output.mkdir(parents=True, exist_ok=True)
    if osm_payload is not None:
        write_json(args.output / "raw-osm-minimal.json", minimal_osm_snapshot(osm_payload))
    if openbeta_payload is not None:
        write_json(args.output / "raw-openbeta-areas.json", minimal_openbeta_snapshot(openbeta_payload))
    write_json(args.output / "normalized.json", {"schemaVersion": 1, "records": records})
    write_json(args.output / "review.json", {"schemaVersion": 1, "entries": review})
    write_json(args.output / "report.json", report)
    write_json(args.output / "source-manifest.json", manifest)
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
