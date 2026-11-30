#!/usr/bin/env python3
"""Non-publishing pilot for orientation-aware climbing photography.

Sources supported: Wikimedia Commons (rights verified individually),
Mapillary Graph API image metadata, Panoramax STAC image items. This stage
does not fetch or republish source photographs. It does not assign an
image to a wall from distance alone: image heading is merely a geometric
candidate and human/geometry verification remains mandatory.

Usage: python scripts/pilot_climbing_photo_engine_v1.py
       [--candidates build/climbing-photo/photos-candidates.json]
       [--output build/climbing-photo/pilot-60.json]
"""
from __future__ import annotations
import argparse
from collections import Counter
import json
import math
from pathlib import Path
from typing import Any

try:
    from .publish_climbing_photo_topos_verified_v1 import APPROVED_PHOTOS
except ImportError:
    from publish_climbing_photo_topos_verified_v1 import APPROVED_PHOTOS

SCHEMA = "cimabecco.climbing-photo-engine-pilot-g0.v1"
INPUT_SCHEMA = "cimabecco.photo-candidates-source.v1"


def coordinates(point: Any) -> tuple[float, float] | None:
    if not isinstance(point, dict):
        return None
    try:
        lat, lon = float(point["lat"]), float(point["lon"])
    except (TypeError, ValueError, KeyError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return lat, lon


def geojson_point(geometry: Any) -> tuple[float, float] | None:
    if not isinstance(geometry, dict) or geometry.get("type") != "Point":
        return None
    vals = geometry.get("coordinates")
    if not isinstance(vals, list) or len(vals) < 2:
        return None
    return coordinates({"lat": vals[1], "lon": vals[0]})


def optional_heading(raw: Any) -> float | None:
    if raw is None or raw == "":
        return None
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return None
    return value % 360 if math.isfinite(value) else None


def distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    a1, a2 = map(math.radians, a)
    b1, b2 = map(math.radians, b)
    delta_lat, delta_lon = b1 - a1, b2 - a2
    h = math.sin(delta_lat/2)**2 + math.cos(a1)*math.cos(b1)*math.sin(delta_lon/2)**2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def bearing(camera: tuple[float, float], target: tuple[float, float]) -> float:
    lat1, lon1 = map(math.radians, camera)
    lat2, lon2 = map(math.radians, target)
    dlon = lon2 - lon1
    x = math.sin(dlon)*math.cos(lat2)
    y = math.cos(lat1)*math.sin(lat2)-math.sin(lat1)*math.cos(lat2)*math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def heading_error(a: float, b: float) -> float:
    return abs((a-b+180) % 360-180)


def adapt_candidate(item: dict) -> dict | None:
    """Normalize provider fields; DO NOT invent a rights or provenance claim."""
    provider = item.get("provider")
    raw = item.get("raw")
    if not isinstance(raw, dict) or provider not in ("mapillary", "panoramax", "commons"):
        return None
    if provider == "mapillary":
        coord = geojson_point(raw.get("computed_geometry") or raw.get("geometry"))
        angle = optional_heading(raw.get("computed_compass_angle",
                                         raw.get("compass_angle")))
        ident = raw.get("id")
        # Mapillary thumbnails must be displayed with their own provider rules.
        license_info = "provider-viewer-only"
        source_url = "https://www.mapillary.com/app/?pKey=" + str(ident)
    elif provider == "panoramax":
        coord = geojson_point(raw.get("geometry"))
        angle = optional_heading((raw.get("properties") or {}).get("view:azimuth"))
        ident = raw.get("id")
        license_info = "license-review-required"
        source_url = next((x.get("href") for x in raw.get("links", [])
                           if isinstance(x, dict) and x.get("rel") == "self"), None)
    else:
        coord = coordinates(raw.get("camera") or {})
        angle = optional_heading(raw.get("headingDeg"))
        ident = raw.get("commonsFile")
        license_info = raw.get("license") or "license-review-required"
        source_url = raw.get("sourcePageUrl")
    if not ident or not coord or not source_url or not str(source_url).startswith("https://"):
        return None
    return {
        "provider": provider, "providerId": str(ident), "camera": {"lat": coord[0], "lon": coord[1]},
        "coordinateRole": raw.get("coordinateRole") if provider=="commons" else "provider_camera",
        "headingDeg": angle, "sourceUrl": source_url, "licenseReview": license_info,
        "publicationAllowed": False,
    }


def make_pilot(curated: dict, candidates: list[dict], limit: int = 60) -> dict:
    if curated.get("schema") != "cimabecco.climbing-curated-public.v1" or curated.get("qualityGate") != "G1":
        raise ValueError("Only published G1 crag source identities are accepted")
    sites = {r["id"]: r for r in curated.get("records", [])
             if r.get("kind") == "site" and coordinates(r.get("point"))}
    # Exclude obviously unsuitable pilot labels such as a bare date/year.
    # Do not mutate, delete, or silently repair the canonical catalog.
    valid_sites = {key: row for key, row in sites.items()
                   if isinstance(row.get("name"),str) and
                   any(char.isalpha() for char in row["name"])}
    seed_ids = [entry[0] for entry in APPROVED_PHOTOS.values() if entry[0] in valid_sites]
    ordered_ids = list(dict.fromkeys(seed_ids + sorted(valid_sites, key=lambda k: valid_sites[k]["name"].lower())))
    selected = ordered_ids[:limit]
    images = [x for x in (adapt_candidate(c) for c in candidates) if x]
    audit = Counter()
    output = []
    for site_id in selected:
        site = valid_sites[site_id]
        place = coordinates(site["point"])
        suggestions = []
        for img in images:
            cam = coordinates(img["camera"])
            kilometers = distance_km(cam, place)
            if kilometers > 5:  # Candidate search window, NEVER crag grouping or automatic approval.
                continue
            # Commons File:Location is not unambiguously a camera coordinate;
            # no heading or computed bearing is asserted for such an unknown role.
            reliable_camera=img["coordinateRole"]!="unspecified_geotag"
            direction = bearing(cam, place) if reliable_camera else None
            delta = heading_error(img["headingDeg"], direction) if (
                direction is not None and img["headingDeg"] is not None) else None
            status = "candidate_heading" if delta is not None and delta <= 65 else (
                "candidate_no_heading" if delta is None else "orientation_conflict")
            suggestions.append({
                "photo": img, "distanceKm": round(kilometers, 3),
                "bearingToSiteDeg": round(direction, 1) if direction is not None else None,
                "headingErrorDeg": round(delta, 1) if delta is not None else None,
                "status": status, "publicationAllowed": False,
                "manualVisualReviewRequired": True,
            })
            audit[status] += 1
        suggestions.sort(key=lambda x: (
            0 if x["status"]=="candidate_heading" else 1 if x["status"]=="candidate_no_heading" else 2,
            x["distanceKm"],x["photo"]["providerId"]))
        output.append({
            "siteId":site_id,"name":site["name"],
            "point":site["point"],"candidatePhotos":suggestions,
            "hasPhotoCandidates":bool(suggestions),
            "hasManuallyApprovedG1Topo":site_id in seed_ids,
        })
    audit["sitesWithCoordinates"]=len(sites)
    audit["excludedObviousNonNames"]=len(sites)-len(valid_sites)
    audit["pilotSites"]=len(selected)
    audit["sitesWithCandidatePhotos"]=sum(bool(s["candidatePhotos"]) for s in output)
    audit["manuallyApprovedSeedSites"]=sum(s["hasManuallyApprovedG1Topo"] for s in output)
    audit["inputCandidatePhotos"]=len(candidates)
    audit["normalizedCandidatePhotos"]=len(images)
    return {"schema":SCHEMA,"qualityGate":"G0","approvedForPublic":False,
            "seoIndexable":False,"scope":"Italian climbing photo orientation pilot",
            "audit":dict(audit),"sites":output}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--curated",type=Path,default=Path("public/data/atlas/climbing-curated-public-v1.json"))
    parser.add_argument("--candidates",type=Path)
    parser.add_argument("--output",type=Path,default=Path("build/climbing-photo/pilot-60.json"))
    parser.add_argument("--limit",type=int,default=60)
    opts = parser.parse_args()
    curated = json.loads(opts.curated.read_text(encoding="utf-8"))
    payload = {"schema":INPUT_SCHEMA,"photos":[]}
    if opts.candidates:
        payload = json.loads(opts.candidates.read_text(encoding="utf-8"))
    if payload.get("schema")!=INPUT_SCHEMA or not isinstance(payload.get("photos"),list):
        raise ValueError("Only explicit provider metadata candidates accepted")
    report = make_pilot(curated,payload["photos"],opts.limit)
    opts.output.parent.mkdir(parents=True,exist_ok=True)
    opts.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(report["audit"],sort_keys=True))


if __name__ == "__main__":
    main()
