#!/usr/bin/env python3
"""Non-destructive 29-project trekking source/geometry/SEO readiness report.

G0 source enumeration, G1 official detail pages, and independently validated
GPX geometries are always counted separately. Missing source stages are not
invented to reach a project's published stage count.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
ATLAS = DATA / "trekking-projects.json"
OFFICIAL = DATA / "atlas" / "official-trek-stage-harvest-v1.json"
SOURCE = ROOT / "scripts" / "trekking_source_registry_v1.json"


def audit(atlas=ATLAS, official=OFFICIAL, source=SOURCE):
    registry = json.loads(source.read_text(encoding="utf-8"))
    snapshot = json.loads(atlas.read_text(encoding="utf-8"))
    harvested = json.loads(official.read_text(encoding="utf-8"))
    source_by_slug = {r["slug"]: r for r in registry["trails"]}
    projects = snapshot["projects"]
    if len(projects) != 29 or len(source_by_slug) != 29:
        raise AssertionError("Trekking project count diverges from the canonical registry")
    if {r["slug"] for r in projects} != set(source_by_slug):
        raise AssertionError("Trekking registry and published project identities differ")
    tracks = harvested.get("tracks", {})
    report, stage_total, geom_total = [], 0, 0
    seen = set()
    for p in projects:
        slug = p["slug"]
        main = p.get("documentedStages", [])
        variants = p.get("documentedVariants", [])
        expected = source_by_slug[slug].get("metrics",{}).get("publishedStages")
        verified_geom = 0
        for s in main + variants:
            key = (slug, s.get("slug"))
            if key in seen or not s.get("sourceStageId") or not s.get("sourceUrl"):
                raise AssertionError(f"Duplicate or non-source stage dossier: {key}")
            seen.add(key)
            if s.get("quality", {}).get("sourceGpxGeometryValidated"):
                track_key = slug + "|" + s["sourceStageId"]
                track = tracks.get(track_key)
                if not track or not track.get("geometryPath"):
                    raise AssertionError(f"Stage claims geometry without source track: {key}")
                relative = track["geometryPath"].lstrip("/").removeprefix("data/")
                if not (DATA / relative).is_file():
                    raise AssertionError(f"Verified stage track file missing: {relative}")
                verified_geom += 1
        stage_total += len(main) + len(variants)
        geom_total += verified_geom
        status = ("no_structured_stages" if not main else
                  "source_scope_unknown" if expected is None else
                  "at_least_published_count" if len(main)>=expected else
                  "partial_official_stage_coverage")
        report.append({
            "slug": slug,
            "expectedOfficialStagesFromRegistry": expected,
            "mainStageDossiers": len(main),
            "documentedVariants": len(variants),
            "sourceValidatedGeometries": verified_geom,
            "coverage": status,
            "overnightInventoryComplete": p.get("accommodationInventoryComplete") is True,
        })
    cai = harvested.get("projects",{}).get("sentiero-italia",[])
    output = {
        "schemaVersion":"1.0",
        "projects":len(report),
        "projectsWithStageDossiers":sum(r["mainStageDossiers"]>0 for r in report),
        "projectsWithoutStageDossiers":sum(r["mainStageDossiers"]==0 for r in report),
        "publishedStageAndVariantDossiers":stage_total,
        "stageDossiersWithValidSourceGeometry":geom_total,
        "sentieroItaliaOfficialIndexEntries":len(cai),
        "sentieroItaliaG1DetailVerified":sum(bool(x.get("detailVerified")) for x in cai),
        "sentieroItaliaOfficialTrackRecords":sum(k.startswith("sentiero-italia|") for k in tracks),
        "allOfficialTrackRecords":len(tracks),
        "byProject":report,
    }
    return output


if __name__ == "__main__":
    print(json.dumps(audit(),ensure_ascii=False,sort_keys=True,indent=2))
