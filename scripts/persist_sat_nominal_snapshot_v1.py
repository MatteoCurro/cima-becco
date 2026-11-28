#!/usr/bin/env python3
"""Persist a verified SAT historical nominal-catalogue snapshot outside public.

Produces a durable G0 source dataset, not current VF/SAA classifications.
The original official PDF (30 Nov 2025) and its SHA are bound to the rows.
This is reproducible from GitHub Actions' SHA-checked original PDF artifact,
not inferred from OSM route difficulty or a KML name.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
AUDIT_CHANNEL = "SAT_NOMINAL_CATALOGUE_CATEGORY_HISTORICAL_G0_V1"
SNAPSHOT_CHANNEL = "SAT_NOMINAL_CATALOGUE_HISTORICAL_SNAPSHOT_G0_V1"
CATEGORIES = {"SA": 870, "SAA": 142, "VF": 69}
SHA = "83f5cf599ef72816958c7cc3e388663b81dc0a03748347f26c4097fecaada902"
AS_OF = "2025-11-30"
DEFAULT_OUT = ROOT / "build/sat-nominal-catalogue-historical-snapshot-g0.json"


def snapshot_from_audit(audit):
    if audit.get("releaseChannel") != AUDIT_CHANNEL:
        raise ValueError("Unrecognised SAT PDF category audit")
    quality = audit.get("quality") or {}
    source = audit.get("source") or {}
    counts = audit.get("counts") or {}
    records = audit.get("historicalSourceRecords")
    comparisons = audit.get("historicalComparisonsOnly")
    if (audit.get("isPublished") is not False or
        audit.get("current2026CategoriesVerified") is not False or
        quality.get("publicationAllowed") is not False or
        quality.get("automaticFerrataClassificationAllowed") is not False or
        source.get("originalPdfSha256") != SHA or
        source.get("historicalAsOf") != AS_OF or
        source.get("historicalCategoryExtractionMethod") != "fixed_source_pdf_column_bbox_v1" or
        not isinstance(records, list) or not isinstance(comparisons, list) or
        len(records) != 1081 or len(comparisons) != 1081 or
        counts.get("historicalCategoryDistribution") != CATEGORIES or
        counts.get("pdfRowsWithCode") != 1081 or
        counts.get("historicalCategoryRecordsParsed") != 1081 or
        counts.get("historicalCategoriesNumericallyEqualPublic2026Summary") is not True or
        not isinstance(source.get("currentKmlSourceSha256"), str) or
        len(source["currentKmlSourceSha256"]) != 64):
        raise ValueError("SAT nominal source G0 release gate not satisfied")
    exported = []
    all_codes = Counter(r.get("satTrailNumber") for r in records)
    for index, (r, match) in enumerate(zip(records, comparisons), 1):
        code = r.get("satTrailNumber")
        category = r.get("historicalOfficialCategory")
        if (not isinstance(code, str) or not code or category not in CATEGORIES or
            r.get("sourceDate") != AS_OF or
            (r.get("quality") or {}).get("current2026CategoryVerified") is not False or
            match.get("satTrailNumber") != code):
            raise ValueError(f"Historical row {index} provenance inconsistent")
        reported_length = r.get("historicalLengthInclinedM")
        equipped_length = r.get("historicalEquippedLengthM")
        if (type(reported_length) is not int or type(equipped_length) is not int or
            reported_length < 0 or equipped_length < 0):
            raise ValueError("Historical length must be source integer; no inference")
        grade = r.get("originalDifficulty2025")
        if grade is not None and not isinstance(grade, str):
            raise ValueError("Historical difficulty cell invalid")
        exported.append({
            "sourceRow": index, "satTrailNumber": code,
            "historicalOfficialCategory": category,
            "historicalDifficultyAsPrinted": grade,
            "historicalLengthInclinedM": reported_length,
            "historicalEquippedLengthM": equipped_length,
            "sourcePdfPage": r.get("sourcePdfPage"),
            "sourceNumberUniqueInPdf": all_codes[code] == 1,
            "currentKmlComparisonStatus": match.get("status"),
            "currentKmlComparisonIsCategoryEvidence": False,
            "categoryAsOf": AS_OF,
            "quality": {
                "gate": "G0",
                "currentCategoryVerified": False,
                "currentFerrataRouteVerified": False,
                "physicalFerrataSegmentVerified": False,
                "routeTraversabilityVerified": False,
            },
        })
    return {
        "schemaVersion": "1.0",
        "releaseChannel": SNAPSHOT_CHANNEL,
        "isPublished": False,
        "seoIndexable": False,
        "routeCatalogueModified": False,
        "newCanonicalEntitiesCreated": False,
        "source": {
            "name": "Società degli Alpinisti Tridentini (SAT)",
            "document": source.get("nominalCatalogueUrl"),
            "cataloguePage": source.get("overviewUrl"),
            "sourceDate": AS_OF,
            "originalPdfSha256": SHA,
            "currentKmlSourceSha256": source["currentKmlSourceSha256"],
            "license": "ODbL-1.0; SAT and contributors attribution",
            "extractionMethod": "fixed_source_pdf_column_bbox_v1",
            "archiveLocation": "historical official PDF GitHub Actions artifact, not public",
        },
        "counts": {
            "historicalSourceRows": len(exported),
            "historicalCodeGroupsDuplicated": sum(v > 1 for v in all_codes.values()),
            "historicalCategoryDistribution": CATEGORIES,
            "historicalDifficultyCellsUnreadable": sum(
                r["historicalDifficultyAsPrinted"] is None for r in exported),
            "comparisonReviewStatuses": dict(sorted(Counter(
                r["currentKmlComparisonStatus"] for r in exported).items())),
        },
        "quality": {
            "gate": "G0",
            "current2026CategoriesVerified": False,
            "automaticSubtypePromotionAllowed": False,
            "routingAllowed": False,
            "publicationAllowed": False,
            "linkToSummitOrHutAllowed": False,
        },
        "historicalSourceRecords": exported,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--persist", action="store_true",
                        help="Required to write any data/snapshots path")
    args = parser.parse_args()
    if (ROOT / "data/snapshots") in args.out.resolve().parents and not args.persist:
        raise ValueError("Writing durable source snapshots requires explicit --persist")
    audit = json.loads(args.audit.read_text(encoding="utf-8"))
    normalized = snapshot_from_audit(audit)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(normalized, sort_keys=True, ensure_ascii=False,
                                  separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(normalized["counts"], sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))
