#!/usr/bin/env python3
"""National, no-sampling coverage audit for climbing routes AND crags.

Audits source G0 JSON, not a speculative count of all routes physically existing.
The frontend adapter uses the same raw OSM tag keys and explicit parent graph.
"""
from __future__ import annotations
from collections import Counter
import json
from pathlib import Path
import re

if __package__:
    from .audit_climbing_mass_catalog_g0_v1 import ROOT, audit as base_audit
else:
    from audit_climbing_mass_catalog_g0_v1 import ROOT, audit as base_audit

INT=re.compile(r"^[1-9]\d{0,2}$")
DISTANCE=re.compile(r"^\s*\d{1,4}(?:[.,]\d{1,2})?\s*(?:m|metres?|meters?)?\s*$", re.I)

def tag(row, key):
    d=row.get("originalSourceTags")
    if not isinstance(d,dict):return None
    v=d.get(key)
    return v.strip() if isinstance(v,str) and v.strip() else None

def exists(row, *keys):
    return any(tag(row,key) is not None for key in keys)

def numeric(row, *keys):
    return any(DISTANCE.fullmatch(tag(row,k) or "") for k in keys)

def summarize(inv, openbeta):
    base=base_audit(inv,openbeta)
    routes=[r for r in inv["records"] if r["sourceKind"]=="route"]
    crags=[r for r in inv["records"] if r["sourceKind"] in ("crag","area")]
    def count(items, fn):return sum(bool(fn(r)) for r in items)
    tags=Counter(k for r in inv["records"]
                 for k in (r.get("originalSourceTags") or {})
                 if k in {"rock","ele","height","access","access:conditional",
                          "wikimedia_commons","wikimedia_commons:path","image","mapillary"} or
                    k.startswith("climbing:"))
    report={
        "allBrowsableDossiers":base["allBrowsableDossiers"],
        "osmRoutes":len(routes),"cragsAndAreas":len(crags),
        "osmRoutesWithGrade":count(routes,lambda r:r.get("gradeReported") is not None),
        "osmRoutesWithLength":count(routes,lambda r:
            r.get("lengthMinReportedM") is not None or
            r.get("lengthMaxReportedM") is not None),
        "osmRoutesWithBoltsCount":count(routes,lambda r:
            bool(INT.fullmatch(tag(r,"climbing:bolts") or "")) and
            int(tag(r,"climbing:bolts"))<=300),
        "osmRoutesWithPitchesCount":count(routes,lambda r:
            bool(INT.fullmatch(tag(r,"climbing:pitches") or "")) and
            int(tag(r,"climbing:pitches"))<=60),
        "osmRoutesWithSourceRock":count(routes,lambda r:exists(r,"climbing:rock","rock")),
        "osmRoutesWithSourceOrientation":count(routes,lambda r:exists(r,"climbing:orientation")),
        "osmRoutesWithSourceElevation":count(routes,lambda r:numeric(r,"ele")),
        "cragsWithSourceRock":count(crags,lambda r:exists(r,"climbing:rock","rock")),
        "cragsWithSourceOrientation":count(crags,lambda r:exists(r,"climbing:orientation")),
        "cragsWithSourceWallHeight":count(crags,lambda r:numeric(r,"climbing:height","height")),
        "cragsWithSourceElevation":count(crags,lambda r:numeric(r,"ele")),
        "cragsWithSourceAccessTag":count(crags,lambda r:exists(r,"access","climbing:access")),
        "routesWithAnyOSMCragMembershipEvidence":count(routes,lambda r:
            bool(r.get("uniqueCragParentSourceIds"))),
        "osmRoutesWithSourceGeometryLine":count(routes,lambda r:
            isinstance(r.get("sourceGeometryLineCoordinates"),list)
            and len(r["sourceGeometryLineCoordinates"])>=2),
        "cragsAreasWithSourceGeometryLine":count(crags,lambda r:
            isinstance(r.get("sourceGeometryLineCoordinates"),list)
            and len(r["sourceGeometryLineCoordinates"])>=2),
        "osmRoutesWithSourceMaterials":count(routes,lambda r:
            bool(r.get("sourceMaterialsReported"))),
        "cragsAreasWithSourceMaterials":count(crags,lambda r:
            bool(r.get("sourceMaterialsReported"))),
        "osmRoutesWithSourceClimbingTypes":count(routes,lambda r:
            bool(r.get("sourceClimbingTypesReported"))),
        "cragsAreasWithSourceInclinations":count(crags,lambda r:
            bool(r.get("sourceInclinationsReported"))),
        "cragsAreasWithFamilyTag":count(crags,lambda r:
            isinstance(r.get("sourceFamilyFriendlyReported"),bool)),
        "cragsAreasWithSourceImageFlag":count(crags,lambda r:
            isinstance(r.get("sourceHasImagesReported"),bool)),
        "cragsAreasWithRoutesOnPhotoCount":count(crags,lambda r:
            isinstance(r.get("sourceRoutesWithPhotoReported"),int)),
        "osmRoutesWithCommonsReference":count(routes,lambda r:
            exists(r,"wikimedia_commons","wikimedia_commons:path")),
        "cragsAreasWithCommonsReference":count(crags,lambda r:
            exists(r,"wikimedia_commons","wikimedia_commons:path")),
        "cragsAreasWithImageReference":count(crags,lambda r:exists(r,"image")),
        "osmRouteWithTopoSourceReference":count(routes,lambda r:
            exists(r,"wikimedia_commons:path")),
        "openBetaRoutes":len(openbeta["records"]),
        "openBetaWithHistoricalFirstAscent":count(openbeta["records"],lambda r:
            bool(r.get("firstAscentReported"))),
        "openBetaWithSourceProtectionGrade":count(openbeta["records"],lambda r:
            bool(r.get("safetyClassificationReported"))),
        "openBetaWithCoordinates":count(openbeta["records"],lambda r:
            isinstance(r.get("point"),dict)),
        "originalTagCounts":dict(sorted(tags.items())),
        "sourceOnly":True,"publishedG1":0,"publishedG2":0,
        "safetyOnsiteVerified":0,"inferredQuickdraws":0,"inventedWallHeight":0,
    }
    assert report["osmRoutes"]+report["cragsAndAreas"]+len(openbeta["records"])==base["allBrowsableDossiers"]
    return report


def main():
    inv=json.loads((ROOT/"climbing-openclimbing-all-inventory-source-g0-v1.json").read_text())
    ob=json.loads((ROOT/"climbing-openbeta-routes-source-g0-v1.json").read_text())
    report=summarize(inv,ob)
    print("CLIMBING_DETAILS_FULL_CENSUS",json.dumps(report,sort_keys=True,ensure_ascii=False))
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument("--output",type=Path)
    args=p.parse_args()
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True)
        args.output.write_text(json.dumps(report,indent=2,sort_keys=True,ensure_ascii=False)+"\n")


if __name__=="__main__":main()
