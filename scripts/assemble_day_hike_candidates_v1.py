#!/usr/bin/env python3
"""Source-only discovery index of *candidate* day hikes from existing OSM tiles.

No Overpass requests, no new route geometry or URL, no guessed duration or
physical continuity. The existing OSM route catalogue remains authoritative for
its original relation geometries; this index only points back to those sources.
A closed-looking polyline is a candidate, NEVER proof of a walkable loop.
"""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys

from import_osm_routes import haversine

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public/data"
OUT = DATA / "atlas/osm-day-hike-candidates-g0-v1.json"
CHANNEL = "OSM_DAY_HIKE_DISCOVERY_G0_V1"
TILE_PATH = re.compile(r"^routes-tiles/(it_[0-9]+_[0-9]+)_[0-9]{3}\.json$")
ROUTE_SLUG = re.compile(r"^osm-hiking-([1-9][0-9]*)$")
CIRCUIT = re.compile(
    r"(?i)(?:^|[^\w])(?:anello|anelli|giro|circuit|circular|loop|"
    r"boucle|rundtour|rundgang|rundwanderung|rundwanderweg|"
    r"[a-zäöüß]+rundweg|rundweg)(?:$|[^\w])"
)
NAMED_DAY = re.compile(
    r"(?i)(?:^|[^\w])(?:escursione|wandertour|wanderung|"
    r"traversata|traversée|überschreitung|hiking\s+tour)(?:$|[^\w])"
)
LONG_DISTANCE = re.compile(
    r"(?i)\b(?:alta\s+via|sentiero\s+italia|via\s+alpina|"
    r"cammino\s+di|european\s+long\s+distance|fernwanderweg)\b"
)
NUMBERED_ONLY = re.compile(
    r"(?i)^\s*(?:sentiero|weg|path|trail|pfad|route|itinerario)"
    r"\s*(?:n\.?|nr\.?|no\.?|number)?\s*[a-z]?[0-9]{1,5}[a-z]?\s*$"
)


def _safe_tile(relative, tile_id):
    match = TILE_PATH.fullmatch(relative or "")
    if not match or match.group(1) != tile_id:
        raise ValueError("Invalid or cross-tile source shard path: " + str(relative))
    return relative


def _points(route):
    coords = route.get("coordinates")
    if not isinstance(coords, list) or not 2 <= len(coords) <= 3000:
        return None
    for point in coords:
        if (not isinstance(point, list) or len(point) < 2 or
            any(type(v) not in (float, int) or not math.isfinite(v)
                for v in point[:2]) or
            not (6 <= point[0] <= 19 and 36 <= point[1] <= 48)):
            return None
    return coords


def classify(route):
    """Never infer a certified/official day itinerary from name or proximity."""
    if route.get("activity") != "hike":
        return "excluded_non_hiking", None
    m = ROUTE_SLUG.fullmatch(route.get("slug") or "")
    if not m or route.get("sourceUrl") != (
        "https://www.openstreetmap.org/relation/" + m.group(1)):
        return "hold_identity", None
    name = (route.get("name") or "").strip()
    if not name or len(name) > 140:
        return "hold_name", None
    if LONG_DISTANCE.search(name):
        return "excluded_long_distance", None
    points = _points(route)
    length = route.get("distanceM")
    if (points is None or type(length) not in (float, int) or
        not math.isfinite(length) or not 800 <= length <= 30000):
        return "hold_geometry_or_length", None
    # 'loop' in the legacy catalogue is itself an *estimate* based on
    # endpoints at most 60m apart; it does not prove the intervening way ID
    # topology, navigability or the absence of backtracking.
    endpoint_distance = haversine(points[0], points[-1])
    geom_closes = endpoint_distance <= 60.0
    if bool(route.get("loop")) != geom_closes:
        return "hold_legacy_loop_disagreement", None
    explicit_circuit = bool(CIRCUIT.search(name))
    if explicit_circuit and not geom_closes:
        return "hold_named_circuit_not_closed_in_geometry", None
    if explicit_circuit:
        tier = "named_circuit_geometry_candidate"
    elif geom_closes and not NUMBERED_ONLY.fullmatch(name):
        tier = "closed_polyline_geometry_candidate"
    elif NAMED_DAY.search(name) and not NUMBERED_ONLY.fullmatch(name):
        tier = "named_walk_geometry_candidate"
    else:
        return "not_day_specific", None
    return tier, {
        "sourceRouteSlug": route["slug"],
        "sourceIds": {"osmRelation": "relation/" + m.group(1)},
        "nameOriginal": name,
        "candidateTier": tier,
        "lengthM": int(round(length)),
        "lengthMethod": "derived_from_OSM_route_polyline",
        "shape": {
            "endpointSeparationM": round(endpoint_distance, 1),
            "closedPolylineObserved": geom_closes,
            "sourceOSMNodeContinuityVerified": False,
            "walkableLoopVerified": False,
        },
        "source": {
            "id": "osm", "url": route["sourceUrl"],
            "licence": route.get("licence") or "ODbL-1.0",
            "sourceUpdatedAt": route.get("sourceUpdatedAt"),
        },
        "quality": {
            "gate": "G0", "isVerifiedDayHike": False,
            "isOfficialItinerary": False, "routingAllowed": False,
            "accessToPlacesVerified": False, "openingSafetyVerified": False,
            "durationVerified": False, "seoIndexable": False,
        },
    }


def _enrich_candidate(record, route, tile_id, shard):
    # Link to the EXISTING route detail/geometry, never make a second path.
    record["existingRoute"] = {
        "slug": record["sourceRouteSlug"],
        "tileId": tile_id, "tileShard": shard,
        "newCanonicalUrlCreated": False,
    }
    # Terrain can have a derived positive/zero gain; literal zero from
    # unavailable elevation is UNKNOWN, not a 0-m ascent.
    if (route.get("elevationAvailable") is True and
        route.get("elevationSource") == "terrain" and
        all(type(route.get(k)) in (int, float) and
            math.isfinite(route[k]) and route[k] >= 0
            for k in ("gainM", "lossM"))):
        record["terrainElevation"] = {
            "gainM": round(route["gainM"]),
            "lossM": round(route["lossM"]),
            "method": "derived", "source": "terrain",
            "estimatedAt": route.get("elevationEstimatedAt"),
            "notOfficialReported": True,
        }
    # Existing proximate POIs are candidates, not confirmed starts_at,
    # passes_through, drinking water, facilities, or reachable stops.
    stops = []
    for item in (route.get("stops") or [])[:12]:
        if (isinstance(item, dict) and isinstance(item.get("slug"), str) and
            type(item.get("distanceM")) in (int, float) and
            0 <= item["distanceM"] <= 1000 and
            math.isfinite(item["distanceM"])):
            stops.append({"sourcePoiSlug": item["slug"],
                          "straightLineOrPolylineProximityM": round(item["distanceM"]),
                          "relation": "near_candidate_only"})
    if stops:
        record["poiProximityCandidates"] = stops
    record["originalRouteFacts"] = {
        k: route[k] for k in
        ("trailRef", "network", "operator", "caiDifficulty",
         "sacScale", "osmcSymbol", "officialDescriptionUrl")
        if isinstance(route.get(k), str) and route[k].strip()
    }
    return record


def build_index(manifest, data_dir):
    tiles = manifest.get("tiles")
    if not isinstance(tiles, list) or not tiles:
        raise ValueError("Missing source tiles")
    if manifest.get("version") != 1:
        raise ValueError("Unexpected source manifest version")
    seen = {}
    candidate_rows = {}
    sources = []
    counts = Counter()
    for tile in tiles:
        tile_id = tile.get("id")
        if not isinstance(tile_id, str) or not re.fullmatch(r"it_[0-9]+_[0-9]+",tile_id):
            raise ValueError("Untrusted tile identifier")
        paths = tile.get("files")
        if not isinstance(paths, list) or not paths or len(set(paths)) != len(paths):
            raise ValueError("Missing/duplicate source tile shard paths")
        tile_rows = 0
        for raw in paths:
            rel = _safe_tile(raw, tile_id)
            data = (data_dir / rel).read_bytes()
            source_doc = json.loads(data)
            routes = source_doc.get("routes")
            if not isinstance(routes, list):
                raise ValueError("Invalid source shard payload: " + rel)
            sources.append({"path": rel, "sha256": sha256(data).hexdigest(),
                            "routeRows":len(routes)})
            for route in routes:
                tile_rows += 1
                counts["sourceRouteRows"] += 1
                if not isinstance(route, dict) or not isinstance(route.get("slug"), str):
                    raise ValueError("Missing route identity in shard: " + rel)
                slug = route["slug"]
                # The old route tiles must not have ambiguous copies: all
                # source entity identity handling belongs to the producer.
                if slug in seen:
                    raise ValueError("Duplicate OSM route slug in source tiles: " + slug)
                seen[slug] = tile_id
                status, record = classify(route)
                counts[status] += 1
                if record:
                    candidate_rows[slug] = _enrich_candidate(record,route,tile_id,rel)
        if tile_rows != tile.get("count"):
            raise ValueError("Source tile route count mismatch: " + tile_id)
    # The canonical manifest lookup is a source index: check consistency
    # rather than silently selecting a conflicting shard.
    lookup = manifest.get("lookup")
    if isinstance(lookup, dict):
        if lookup != seen:
            raise ValueError("Source manifest lookup does not match shards")
    if manifest.get("routeCount") != len(seen):
        raise ValueError("Source manifest routeCount does not match actual route IDs")
    output = {
        "schemaVersion": "1.0",
        "releaseChannel": CHANNEL,
        "sourceIndexPublic": True,
        "isCanonicalItineraryCatalogue": False,
        "seoIndexable": False,
        "routeCatalogueModified": False,
        "sources": {"osm": "OpenStreetMap contributors", "licence":"ODbL-1.0",
                    "originalManifest": "routes-manifest.json",
                    "sourceShards": sources},
        "counts": {
            **dict(sorted(counts.items())),
            "sourceDistinctRouteRelations":len(seen),
            "dayHikeCandidatesNotVerified":len(candidate_rows),
            "newCanonicalItineraries":0,
        },
        "records": [candidate_rows[k] for k in sorted(candidate_rows)],
        "quality": {
            "allCandidatesG0Only": True,
            "officialDurationOrAccessInferred": False,
            "physicalConnectivityVerified": False,
            "separateFerrataImporterRequired": True,
            "routable": False, "publicationOfNewDetailPagesAllowed": False,
        },
    }
    return output


def write_if_changed(path, payload):
    target = json.dumps(payload, ensure_ascii=False, sort_keys=True,
                        separators=(",", ":")) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") == target:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(target, encoding="utf-8")
    temp.replace(path)
    return True


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", type=Path, default=DATA)
    ap.add_argument("--manifest", type=Path)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    data = args.data_dir.resolve()
    manifest_file = args.manifest or data / "routes-manifest.json"
    index = build_index(json.loads(manifest_file.read_text(encoding="utf-8")),data)
    changed = write_if_changed(args.out,index)
    print(json.dumps({"changed":changed, "counts":index["counts"],
                      "output":str(args.out)},ensure_ascii=False,sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError,ValueError,TypeError,KeyError) as exc:
        sys.exit(str(exc))
