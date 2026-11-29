#!/usr/bin/env python3
"""Compare independent G0 APT full-tour GPX and OSM physical-way QA artifacts.

An overlapping OSM technical way can be an approach, another via ferrata,
a descent or an emergency exit. Similar geometry NEVER proves an official
sameAs, cable length, inspected protection, technical entrance/exit or routing.
No original GPX or OSM coordinate is copied to the summary.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re

from audit_ferrata_apt_gpx_g0_v1 import (
    REGISTRY, OFFICIAL, ROOT, CHANNEL as APT_CHANNEL,
    gpx_identity, source_overlap_hints, validate_manifest,
)
from audit_ferrata_osm_regions_g0_v1 import CHANNEL as OSM_CHANNEL

OUT = ROOT / "build/via-ferrata-g0/apt-osm-geometric-review"
CHANNEL = "FERRATA_APT_OSM_WHOLE_TOUR_OVERLAP_REVIEW_G0_V1"


def _read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def assemble_review(apt_dir, osm_report, *, registry=None, official=None):
    """Untrusted artifacts must pass source-provenance gates before comparison."""
    registry = registry or _read(REGISTRY)
    official = official or _read(OFFICIAL)
    pairs = validate_manifest(registry, official)
    apt_dir = Path(apt_dir)
    apt_audit = _read(apt_dir / "ferrata-apt-full-tour-gpx-audit-g0.json")
    if (apt_audit.get("releaseChannel") != APT_CHANNEL
        or apt_audit.get("qualityGate") != "G0"
        or apt_audit.get("isPublished") is not False
        or apt_audit.get("routingAllowed") is not False
        or apt_audit.get("sameAsOsmVerified") != 0
        or apt_audit.get("technicalFerrataGeometriesVerified") != 0
        or apt_audit.get("counts", {}).get("sourceErrors") != 0
        or apt_audit.get("counts", {}).get("validatedFullTourGpx") != len(pairs)
        or len(apt_audit.get("wholeTourSourceEvidenceG0", [])) != len(pairs)):
        raise ValueError("Incomplete, published or unverified original APT G0 audit")
    if (osm_report.get("releaseChannel") != OSM_CHANNEL
        or osm_report.get("qualityGate") != "G0"
        or osm_report.get("isPublished") is not False
        or osm_report.get("routingAllowed") is not False
        or osm_report.get("newG1IdentityCrosswalks") != 0
        or osm_report.get("counts", {}).get("regionsWithValidSource", 0) < 2
        or not osm_report.get("explicitWaysG0")):
        raise ValueError("OSM G0 physical-way evidence missing or promoted")
    evidence = {e["sourceTourId"]: e for e in apt_audit["wholeTourSourceEvidenceG0"]}
    if len(evidence) != len(pairs):
        raise ValueError("Duplicated APT tour evidence")
    geometries = []
    for record, dossier in pairs:
        source_id = record["sourceTourId"]
        row = evidence.get(source_id)
        if (not row or row.get("ferrataSlug") != record["ferrataSlug"]
            or row.get("gpxUrl") != record["gpxUrl"]
            or row.get("geometryRole") != "official_entire_tour_only_not_technical_cable"
            or row.get("qualityGate") != "G0"
            or row.get("isPublished") is not False
            or row.get("routingAllowed") is not False
            or not re.fullmatch(r"[0-9a-f]{64}", row.get("gpxSha256", ""))):
            raise ValueError("APT individual verified tour evidence changed")
        geometry = _read(apt_dir / ("apt-tour-" + source_id + "-g0.json"))
        gpx_identity(geometry.get("sourceGpxUrl", ""), source_id)
        if (geometry.get("sourceGpxSha256") != row["gpxSha256"]
            or geometry.get("ferrataId") != dossier["id"]
            or geometry.get("ferrataSlug") != record["ferrataSlug"]
            or geometry.get("qualityGate") != "G0"
            or geometry.get("isPublished") is not False
            or geometry.get("routingAllowed") is not False
            or geometry.get("technicalFerrataGeometryVerified") is not False
            or geometry.get("sameAsOsmVerified") is not False
            or geometry.get("licenseForRedistributionVerified") is not False
            or geometry.get("geometryRole") != "official_entire_tour_only_not_technical_cable"
            or geometry.get("isPrimaryDossierTour") is not record["isPrimaryDossierTour"]):
            raise ValueError("G0 whole-tour GPX source geometry identity invalid")
        geometries.append(geometry)
    hints = source_overlap_hints(geometries, osm_report)
    short = []
    for hint in hints:
        name = hint.get("osmWayTagEvidence", {}).get("name")
        if name is not None and not isinstance(name, str):
            raise ValueError("Unexpected OSM source name type")
        ratio = hint["approximateOverlapRatioWithEntireTour"]
        short.append({
            "officialFerrataSlug": hint["officialFerrataSlug"],
            "officialAptTourId": hint["officialAptTourId"],
            "tourVariant": hint["officialTourVariant"],
            "osmWayId": hint["osmWayId"],
            "osmWayUrl": hint["osmWayUrl"],
            "osmNameFromWayTag": name,
            "approxWaySamplesWithin85M": ratio,
            "sampledPoints": hint["waySampleCount"],
            "minimumDistanceM": hint["minimumDistanceM"],
            "reviewPriority": "geometry_review_high" if ratio >= .75 else "geometry_review_low",
            "evidence": "source_way_samples_near_independent_whole_tour_gpx",
            "sameAsVerified": False,
            "technicalCableGeometryVerified": False,
            "technicalEntrancesAndExitsVerified": False,
            "routingAllowed": False,
        })
    observed = {r["officialFerrataSlug"] for r in short}
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "routingAllowed": False, "isRouteGraph": False,
        "officialTechnicalFerrataSameAsVerified": 0,
        "sourceTourEqualsTechnicalCable": False,
        "officialTechnicalEntriesVerified": 0,
        "currentEquipmentSafetyVerified": False,
        "licenceForPublishedGeometryVerified": False,
        "sourceAttribution": ["APT Garda Trentino / Outdooractive", "© OpenStreetMap contributors · ODbL 1.0"],
        "sourceMethods": [
            "APT official source card H1 + six facts + exact GPX link and checked G0 XML",
            "OSM bounded original way tags and coordinates",
            "approximate waypoint-to-whole-tour-distance 85 m; never technical sameAs",
        ],
        "counts": {
            "aptToursValidated": len(geometries),
            "officialFerrataDossiersInSource": len({r["ferrataSlug"] for r,_ in pairs}),
            "osmExplicitWayCount": len(osm_report["explicitWaysG0"]),
            "reviewOnlyOverlapPairs": len(short),
            "reviewOnlyPairsWithAtLeast75PctWaySampleProximity": sum(r["approxWaySamplesWithin85M"] >= .75 for r in short),
            "officialFerratasWithSourceOverlapHints": len(observed),
        },
        "sourceOnlyReviewPairsG0": short,
        "caution": ("Original GPX is for the complete tour; proximity and shared line shape "
                    "can involve other via ferratas or alternative emergency/return routes. "
                    "No line is published or accepted as technical cable geometry."),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--apt-dir", type=Path,
                   default=ROOT / "build/via-ferrata-g0/gardatrentino-apt-full-tour-gpx")
    p.add_argument("--osm-report", type=Path, required=True)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    out = args.out.resolve()
    if not out.is_relative_to((ROOT / "build").resolve()):
        p.error("Review-only ferrata source evidence cannot be published outside build/")
    report = assemble_review(args.apt_dir, _read(args.osm_report))
    out.mkdir(parents=True, exist_ok=True)
    (out / "ferrata-apt-osm-geometric-review-g0.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(report["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
