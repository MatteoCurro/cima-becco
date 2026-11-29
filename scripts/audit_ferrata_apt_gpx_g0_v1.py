#!/usr/bin/env python3
"""Audited APT Garda Trentino full-tour GPX: source-only, NOT technical ferrata routing.

Reuses the tested official APT parser and shared GPX validator from the trekking
pipeline. All source geometry and any OSM overlap estimates stay in build/ G0.
The 9 APT tours are eight ferratas, with TWO different Fausto Susatti tours.
Source GPX is not a cable geometry or an inspection of current conditions.
"""
from __future__ import annotations

import argparse
from bisect import bisect_left
from datetime import date, datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import re
from urllib.parse import parse_qs, urlparse

from import_pace_apt_gpx_v1 import Headers, norm
from import_trekking_stage_gpx_v1 import (
    clean, fetch, haversine, parse_gpx, parse_html, verified_url,
)

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "scripts/ferrata_gardatrentino_apt_gpx_g0_v1.json"
OFFICIAL = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
OUT = ROOT / "build/via-ferrata-g0/gardatrentino-apt-full-tour-gpx"
CHANNEL = "FERRATA_APT_WHOLE_TOUR_GPX_GEOMETRY_G0_V1"
URL_APT = re.compile(r"^https://www\.gardatrentino\.it/it/activity/[a-z0-9-]+_[0-9]+$")
URL_TR = re.compile(r"^https://www\.visittrentino\.info/it/guida/tour/[a-z0-9-]+_tour_([1-9][0-9]*)$")
MAX_RECORDS = 30
MAX_HTML_BYTES = 3_000_000
MAX_GPXS_BYTES = 6_000_000
DISTANCE_TOLERANCE_FRACTION = .35
MAX_SOURCE_START_GAP_KM = 15.0
OSM_OVERLAP_THRESHOLD_M = 85.0


def gpx_identity(url, source_tour_id):
    p = urlparse(url)
    q = parse_qs(p.query, keep_blank_values=True)
    if (p.scheme != "https" or p.hostname != "www.outdooractive.com"
        or p.path != "/download.tour.gpx" or p.fragment or p.params
        or set(q) != {"i", "key", "project"}
        or q.get("i") != [source_tour_id]
        or q.get("project") != ["api-gardatrentino"]
        or len(q.get("key", [""])[0]) < 20):
        raise ValueError("GPX source is not the exact original Garda Trentino tour ID")
    return url


def validate_manifest(manifest, official):
    if (manifest.get("schemaVersion") != "1.0"
        or manifest.get("qualityGate") != "G0"
        or not isinstance(manifest.get("records"), list)
        or not 1 <= len(manifest["records"]) <= MAX_RECORDS
        or official.get("releaseChannel") != "FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1"
        or official.get("isPublished") is not True):
        raise ValueError("Source manifests or published G2 reference gate invalid")
    entities = {e["slug"]: e for e in official["entities"]}
    if len(entities) != len(official["entities"]):
        raise ValueError("Duplicate G2 official slugs")
    seen_urls, seen_tours, primary = set(), set(), set()
    prepared = []
    for record in manifest["records"]:
        slug, tour_id = record["ferrataSlug"], str(record["sourceTourId"])
        url = record["aptPageUrl"]
        if (slug not in entities or not URL_APT.fullmatch(url)
            or not re.fullmatch(r"[1-9][0-9]*", tour_id)
            or not isinstance(record.get("aptPageTitle"), str)
            or not norm(record["aptPageTitle"]).startswith("via ferrata ")
            or not isinstance(record.get("isPrimaryDossierTour"), bool)):
            raise ValueError("Invalid source APT page identity")
        gpx_identity(record["gpxUrl"], tour_id)
        if url in seen_urls or tour_id in seen_tours:
            raise ValueError("An APT route or original tour ID was duplicated")
        seen_urls.add(url)
        seen_tours.add(tour_id)
        dossier = entities[slug]
        if dossier.get("quality", {}).get("gate") != "G2" or dossier.get("geo", {}).get("ferrataGeometry") is not None:
            raise ValueError("G2 ferrata detail gate has changed")
        if record["isPrimaryDossierTour"]:
            if slug in primary or dossier.get("sourceIds", {}).get("visitTrentinoTour") != tour_id:
                raise ValueError("APT source is not the primary VisitTrentino tour for the dossier")
            official_url = dossier["sources"][0]["url"]
            m = URL_TR.fullmatch(official_url)
            if not m or m.group(1) != tour_id:
                raise ValueError("Published dossier lost its verified official tour identity")
            primary.add(slug)
        else:
            matches = [r for r in dossier.get("documentedAlternativeTours", [])
                       if r.get("sourceTourId") == tour_id
                       and URL_TR.fullmatch(r.get("sourceUrl", "") or "")
                       and r["sourceUrl"].endswith("_tour_" + tour_id)
                       and r.get("geometricRouteEquivalenceVerified") is False]
            if len(matches) != 1:
                raise ValueError("Unreviewed second-tour identity must not be imported")
        prepared.append((record, dossier))
    expected = {s for s,e in entities.items() if e.get("sourceIds", {}).get("visitTrentinoTour")}
    if primary != expected:
        raise ValueError("APT G0 source manifest must cover each current Trentino G2 exactly once")
    return prepared


def parse_apt_source_page(record, dossier, raw, checked_on=None):
    if not isinstance(raw, bytes) or not 50 <= len(raw) <= MAX_HTML_BYTES:
        raise ValueError("APT source page is empty or oversized")
    h = Headers()
    h.feed(raw.decode("utf-8", "replace"))
    if len(h.h1) != 1 or norm(h.h1[0]) != norm(record["aptPageTitle"]):
        raise ValueError("Independent APT H1 does not match the specific ferrata and variant")
    tokens = parse_html(raw)
    hrefs = set()
    for kind, label, href in tokens:
        if kind == "link" and norm(label) == "download gpx":
            link = verified_url(record["aptPageUrl"], href)
            hrefs.add(gpx_identity(link, str(record["sourceTourId"])))
    def semantic_equal(actual, expected):
        a, b = urlparse(actual), urlparse(expected)
        return (a.scheme, a.hostname, a.path, a.params, a.fragment, parse_qs(a.query)) == (
            b.scheme, b.hostname, b.path, b.params, b.fragment, parse_qs(b.query))
    if len(hrefs) != 1 or not any(semantic_equal(link, record["gpxUrl"]) for link in hrefs):
        expected_query = parse_qs(urlparse(record["gpxUrl"]).query)
        candidates = [{"label": label[:70], "host": urlparse(href).hostname,
                       "path": urlparse(href).path,
                       "routeIds": parse_qs(urlparse(href).query).get("i", []),
                       "projectMatches": parse_qs(urlparse(href).query).get("project") == expected_query.get("project"),
                       "downloadKeyMatches": parse_qs(urlparse(href).query).get("key") == expected_query.get("key"),
                       "completeLinkMatches": href == record["gpxUrl"]}
                      for kind, label, href in tokens if kind == "link"
                      and ("gpx" in norm(label) or "download.tour.gpx" in href.lower())]
        raise ValueError("Exact Download GPX anchor missing, duplicated, or provider changed: "
                         + json.dumps(candidates[:3], ensure_ascii=False))
    text = clean(" ".join(v for kind,v,_ in tokens if kind == "text"))
    if "Dati percorso" not in text:
        raise ValueError("Official APT technical facts panel missing")
    panel = text.split("Dati percorso", 1)[1]
    for stop in ("Consiglio dell'autore", "Indicazioni sulla sicurezza", "Safety Tips"):
        panel = panel.split(stop, 1)[0]
    def metric(pattern, *, integer=False):
        m = re.search(pattern, panel, re.I)
        if not m:
            raise ValueError("Missing independently labelled APT tour metric: " + pattern)
        value = m.group(1).replace(".", "") if integer else m.group(1).replace(",", ".")
        return int(value) if integer else float(value)
    distance = metric(r"\bLunghezza\s+(\d+(?:[.,]\d+)?)\s*km\b")
    duration = re.search(r"\bDurata\s+(\d{1,2})\s*h\s*(\d{1,2})\s*min\b", panel, re.I)
    if not duration:
        duration = re.search(r"\bDurata\s+(\d{1,2}):([0-5]\d)\b", panel, re.I)
    if not duration:
        raise ValueError("No explicit duration on the independent APT route")
    metrics = {
        "distanceKm": distance,
        "durationMin": int(duration.group(1)) * 60 + int(duration.group(2)),
        "gainM": metric(r"Dislivello\s*\(\+\)\s*(\d[\d.]*)\s*m\b", integer=True),
        "lossM": metric(r"Dislivello\s*\(-\)\s*(\d[\d.]*)\s*m\b", integer=True),
        "highestM": metric(r"Punto\s+pi[uù]\s+alto\s+(\d[\d.]*)\s*m\b", integer=True),
        "lowestM": metric(r"Punto\s+pi[uù]\s+basso\s+(\d[\d.]*)\s*m\b", integer=True),
    }
    if not (.2 <= distance <= 60 and 10 <= metrics["durationMin"] <= 1800
            and 0 <= metrics["gainM"] <= 3500 and 0 <= metrics["lossM"] <= 3500
            and 40 <= metrics["lowestM"] <= metrics["highestM"] <= 4000):
        raise ValueError("APT route metrics are impossible/outside explicit bounded scope")
    if record["isPrimaryDossierTour"]:
        published = dossier["reportedWholeTour"]
        for name, value in metrics.items():
            expected = float(published[name]["value"])
            if abs(value - expected) > (.11 if name == "distanceKm" else 1.01):
                raise ValueError("APT and VisitTrentino source facts disagree: " + name)
    return {
        "sourceAptH1": h.h1[0],
        "sourceTourId": record["sourceTourId"],
        "checkedAt": checked_on or date.today().isoformat(),
        "metrics": metrics,
        "sourceUrl": record["aptPageUrl"],
        "gpxUrl": record["gpxUrl"],
        "sourceFactMethod": "independent_apt_h1_six_labelled_tour_metrics_exact_download_anchor",
        "technicalFerrataMeasurementsVerified": False,
        "technicalEntryExitVerified": False,
        "currentSafetyOrOpenStatusVerified": False,
    }


def full_tour_geometry(record, dossier, gpx_raw, source_page):
    if not isinstance(gpx_raw, bytes) or len(gpx_raw) > MAX_GPXS_BYTES:
        raise ValueError("Source GPX bytes invalid or too large")
    parsed = parse_gpx(gpx_raw)
    expected = source_page["metrics"]["distanceKm"]
    if abs(parsed["distanceKmDerived"] - expected) > max(1.5, expected * DISTANCE_TOLERANCE_FRACTION):
        raise ValueError("Original APT GPX length conflicts with independently verified tour")
    pts = [p for part in parsed["parts"] for p in part]
    if not pts:
        raise ValueError("Full-tour source GPX has no coordinates")
    if record["isPrimaryDossierTour"]:
        point = dossier["geo"]["point"]
        if point["role"] != "official_route_reference_not_ferrata_entry":
            raise ValueError("G2 source map role unexpectedly promoted to technical entry")
        nearest = min(haversine([point["lng"], point["lat"]], p[:2]) for p in pts)
        if nearest > MAX_SOURCE_START_GAP_KM:
            raise ValueError("GPX does not geographically match the official full-tour reference")
    return {
        "schemaVersion": "1.0",
        "sourceCategory": "APT Garda Trentino / Outdooractive",
        "sourceTourId": record["sourceTourId"],
        "ferrataId": dossier["id"],
        "ferrataSlug": record["ferrataSlug"],
        "sourceAptUrl": record["aptPageUrl"],
        "sourceGpxUrl": record["gpxUrl"],
        "isPrimaryDossierTour": record["isPrimaryDossierTour"],
        "sourceGpxSha256": sha256(gpx_raw).hexdigest(),
        "gpxReusedFromSourceWithoutEdits": True,
        "geometryRole": "official_entire_tour_only_not_technical_cable",
        "qualityGate": "G0",
        "isPublished": False,
        "technicalFerrataGeometryVerified": False,
        "sameAsOsmVerified": False,
        "routingAllowed": False,
        "licenseForRedistributionVerified": False,
        **parsed,
    }


def _point_to_segment_m(point, a, b):
    """Local planar distance; QA-only approximation, never routing."""
    lat0 = math.radians(point[1])
    sx = 111320 * math.cos(lat0)
    sy = 111132
    ax, ay = (a[0]-point[0])*sx, (a[1]-point[1])*sy
    bx, by = (b[0]-point[0])*sx, (b[1]-point[1])*sy
    dx, dy = bx-ax, by-ay
    t = max(0., min(1., -(ax*dx+ay*dy)/(dx*dx+dy*dy))) if dx*dx+dy*dy else 0.
    return math.hypot(ax+t*dx, ay+t*dy)


def _to_track_distance_m(point, track_segments):
    return min(_point_to_segment_m(point, a, b) for a,b in track_segments)


def sample_way_entire_geometry(coords, *, spacing_m=70.0, max_points=1000):
    """Length-uniformly sample the *whole* OSM way, independent of node order.

    Fixed sample budget includes both endpoints; no prefix truncation, vertex
    index bias, fabricated joining, or claim that the sampled way is a cable.
    """
    if len(coords) < 2:
        return []
    cumulative = [0.0]
    for left, right in zip(coords, coords[1:]):
        distance_m = haversine(left[:2], right[:2]) * 1000
        if not math.isfinite(distance_m) or distance_m < 0:
            raise ValueError("Invalid OSM source segment length")
        cumulative.append(cumulative[-1] + distance_m)
    length = cumulative[-1]
    if length <= 0:
        return [coords[0][:2]]
    count = min(max_points, max(2, math.ceil(length / spacing_m) + 1))
    result = []
    for i in range(count):
        target = length * i / (count - 1)
        pos = max(1, min(len(coords) - 1, bisect_left(cumulative, target)))
        start_d, end_d = cumulative[pos-1:pos+1]
        t = (target - start_d) / (end_d - start_d) if end_d > start_d else 0.0
        start, end = coords[pos-1], coords[pos]
        result.append([start[0] + (end[0] - start[0]) * t,
                       start[1] + (end[1] - start[1]) * t])
    return result


def source_overlap_hints(geometries, osm_report):
    """Score OSM way vs APT WHOLE TOUR, no inference of a technical route or sameAs."""
    if (osm_report.get("releaseChannel") != "FERRATA_REGIONAL_EXPLICIT_PHYSICAL_WAYS_G0_V1"
        or osm_report.get("qualityGate") != "G0"
        or osm_report.get("isPublished") is not False):
        raise ValueError("OSM input must remain the independently audited G0 source report")
    hints = []
    for tour in geometries:
        pts = [part for part in tour["parts"] if len(part) > 1]
        segments = [(a,b) for part in pts for a,b in zip(part, part[1:])]
        if not segments:
            continue
        tcoords = [p for part in pts for p in part]
        tbox = (min(p[0] for p in tcoords), min(p[1] for p in tcoords),
                max(p[0] for p in tcoords), max(p[1] for p in tcoords))
        for way in osm_report.get("explicitWaysG0", []):
            if (way.get("evidence") != "explicit_ferrata_way_tag_osm_g0"
                or way.get("routingAllowed") is not False
                or way.get("officialIdentityCrosswalkVerified") is not False):
                raise ValueError("OSM input has unexpected technical promotion")
            coords = way["geometry"]["coordinates"]
            if len(coords) < 2:
                continue
            if (max(p[0] for p in coords) < tbox[0]-.003 or
                min(p[0] for p in coords) > tbox[2]+.003 or
                max(p[1] for p in coords) < tbox[1]-.003 or
                min(p[1] for p in coords) > tbox[3]+.003):
                continue
            # Fixed 1,000-point maximum across the *entire* way, including
            # endpoints. Reversing the OSM node order does not bias overlap.
            sampled = sample_way_entire_geometry(coords)
            distances = [_to_track_distance_m(point, segments) for point in sampled]
            near = sum(d <= OSM_OVERLAP_THRESHOLD_M for d in distances)
            if not near:
                continue
            ratio = round(near/len(distances), 3)
            hints.append({
                "officialFerrataSlug": tour["ferrataSlug"],
                "officialAptTourId": tour["sourceTourId"],
                "officialTourVariant": "primary" if tour["isPrimaryDossierTour"] else "alternate",
                "osmWayId": way["osmWayId"],
                "osmWayUrl": way["osmWayUrl"],
                "osmWayTagEvidence": way["originalSourceTags"],
                "waySampleCount": len(sampled),
                "samplesWithin85M": near,
                "approximateOverlapRatioWithEntireTour": ratio,
                "minimumDistanceM": round(min(distances), 1),
                "assessment": "spatial_proximity_of_g0_osm_way_to_official_whole_tour_gpx",
                "physicalFerrataIdentityVerified": False,
                "technicalEntryExitVerified": False,
                "sourceGpsIsCableGeometry": False,
                "sameAsVerified": False,
                "routingAllowed": False,
            })
    return sorted(hints, key=lambda x:(x["officialFerrataSlug"],
                                      -x["approximateOverlapRatioWithEntireTour"],
                                      int(x["osmWayId"]),x["officialAptTourId"]))


def run(manifest, official, *, fetcher=fetch, osm_report=None, out=OUT,
        min_primary=8, write=True):
    pairs = validate_manifest(manifest, official)
    checked, geometries, errors = [], [], []
    for record, dossier in pairs:
        try:
            page_raw = fetcher(record["aptPageUrl"], max_bytes=MAX_HTML_BYTES)
            page = parse_apt_source_page(record, dossier, page_raw)
            gpx_raw = fetcher(record["gpxUrl"], max_bytes=MAX_GPXS_BYTES)
            geometry = full_tour_geometry(record, dossier, gpx_raw, page)
            geometries.append(geometry)
            checked.append({
                **page, "ferrataSlug": record["ferrataSlug"],
                "isPrimaryDossierTour": record["isPrimaryDossierTour"],
                "gpxSha256": geometry["sourceGpxSha256"],
                "derivedFullTourDistanceKm": geometry["distanceKmDerived"],
                "originalGpxPointCount": geometry["originalPointCount"],
                "geometryRole": geometry["geometryRole"],
                "qualityGate": "G0", "isPublished": False,
                "sameAsOsmVerified": False, "routingAllowed": False,
            })
        except Exception as exc:
            errors.append({
                "ferrataSlug": record["ferrataSlug"], "sourceTourId": record["sourceTourId"],
                "error": str(exc)[:250], "heldForReview": True,
            })
    hints = source_overlap_hints(geometries, osm_report) if osm_report is not None else []
    primary_ok = sum(bool(r["isPrimaryDossierTour"]) for r in checked)
    result = {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "checkedAtUtc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "routeGraph": False, "routingAllowed": False, "newG1OrG2Entities": 0,
        "sameAsOsmVerified": 0, "technicalFerrataGeometriesVerified": 0,
        "technicalEntryExitVerified": 0, "sourceLicenceForRedistributionVerified": False,
        "sourceAttribution": "APT Garda Trentino / Outdooractive; OSM contributors ODbL if compared",
        "counts": {
            "sourceTourCards": len(pairs), "validatedFullTourGpx": len(checked),
            "validPrimaryFerratas": primary_ok,
            "sourceErrors": len(errors), "osmG0OverlapReviewHints": len(hints),
        },
        "wholeTourSourceEvidenceG0": checked,
        "osmOverlapReviewOnly": hints,
        "errors": errors,
    }
    if write:
        out = Path(out).resolve()
        if not out.is_relative_to((ROOT / "build").resolve()):
            raise ValueError("G0 source output must remain under build/")
        out.mkdir(parents=True, exist_ok=True)
        for tour in geometries:
            target = out / ("apt-tour-" + tour["sourceTourId"] + "-g0.json")
            target.write_text(json.dumps(tour, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
        (out / "ferrata-apt-full-tour-gpx-audit-g0.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True)+"\n", encoding="utf-8")
    if primary_ok < min_primary:
        print(json.dumps({"G0SourceFailures": errors, "validatedPrimary": primary_ok}, ensure_ascii=False, sort_keys=True))
        raise ValueError("Fewer original APT/VisitTrentino ferrata tours than the required G0 QA minimum")
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--osm-report", type=Path)
    p.add_argument("--min-primary", type=int, default=8)
    args = p.parse_args()
    if not 0 <= args.min_primary <= 8:
        p.error("--min-primary must be between 0 and 8")
    manifest = json.loads(REGISTRY.read_text(encoding="utf-8"))
    official = json.loads(OFFICIAL.read_text(encoding="utf-8"))
    osm = json.loads(args.osm_report.read_text(encoding="utf-8")) if args.osm_report else None
    try:
        report = run(manifest, official, osm_report=osm,
                     min_primary=args.min_primary, out=args.out)
    except (OSError, ValueError) as exc:
        p.exit(1, str(exc)+"\n")
    print(json.dumps(report["counts"], sort_keys=True))


if __name__ == "__main__":
    main()
