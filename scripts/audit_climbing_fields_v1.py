#!/usr/bin/env python3
"""Audits actual public G0 climbing field coverage, no source invention."""
from collections import Counter
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/"public/data/atlas"


def summarize(inventory, openbeta):
    rows=inventory["records"]
    routes=[r for r in rows if r["sourceKind"]=="route"]
    ob=openbeta["records"]
    def n(predicate):return sum(bool(predicate(r)) for r in routes)
    bolt_values=[r["originalSourceTags"].get("climbing:bolts")
                 for r in routes if isinstance(r.get("originalSourceTags"),dict)]
    bolt_keys=Counter()
    for r in routes:
        for key in r.get("originalSourceTags",{}):
            if key.startswith("climbing:") and "bolts" in key:
                bolt_keys[key]+=1
    seen=Counter(r["sourceKind"] for r in rows)
    report={
      "sourceRecords":len(rows),"bySourceKind":dict(sorted(seen.items())),
      "osmRoutes":len(routes),
      "osmRouteWithNames":n(lambda r:r.get("name")),
      "osmRouteWithGrade":n(lambda r:r.get("gradeReported")),
      "osmRouteWithLengthMin":n(lambda r:r.get("lengthMinReportedM") is not None),
      "osmRouteWithLengthMax":n(lambda r:r.get("lengthMaxReportedM") is not None),
      "osmRouteWithSomeLength":n(lambda r:r.get("lengthMinReportedM") is not None
                                  or r.get("lengthMaxReportedM") is not None),
      "osmRouteWithLengthRange":n(lambda r:r.get("lengthMinReportedM") is not None
                                   and r.get("lengthMaxReportedM") is not None),
      "osmRouteWithCragParent":n(lambda r:bool(r.get("uniqueCragParentSourceIds"))),
      "osmRouteWithAnyAreaParent":n(lambda r:bool(r.get("uniqueAreaParentSourceIds"))),
      "osmRouteWithLiteralBoltsTag":sum(bool(v) for v in bolt_values),
      "osmRouteBoltRelatedTags":dict(sorted(bolt_keys.items())),
      "openbetaRoutes":len(ob),
      "openbetaNamedRoutes":sum(bool(r.get("name")) for r in ob),
      "openbetaGradedRoutes":sum(bool(r.get("gradesReported")) for r in ob),
      "openbetaRoutesWithLength":sum(r.get("lengthM") is not None for r in ob),
      "openbetaRoutesWithBolts":sum(r.get("boltsCountReported") is not None for r in ob),
      "recommendedQuickdrawsDirectlyReported":0,
      "anchorSafetyIndependentlyVerified":0,
      "seoIndexableIndividualG0Pages":0,
      "important":"Source records and reported gear are not an onsite safety inspection",
    }
    return report


def main():
    a=json.loads((BASE/"climbing-openclimbing-all-inventory-source-g0-v1.json").read_text())
    b=json.loads((BASE/"climbing-openbeta-routes-source-g0-v1.json").read_text())
    if (a.get("releaseChannel")!="CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1"
            or a.get("seoIndexable") is not False
            or b.get("releaseChannel")!="CLIMBING_OPENBETA_ROUTE_SOURCE_G0_V1"
            or b.get("seoIndexable") is not False):
        raise ValueError("Incorrect climbing source release gate")
    result=summarize(a,b)
    if result["osmRoutes"]!=a["sourceTypeCounts"]["route"]:
        raise ValueError("Route denominator drift")
    if result["sourceRecords"]!=a["recordCount"]:
        raise ValueError("Source denominator drift")
    print("CLIMBING_FIELD_COVERAGE",json.dumps(result,sort_keys=True,ensure_ascii=False))


if __name__=="__main__":
    main()
