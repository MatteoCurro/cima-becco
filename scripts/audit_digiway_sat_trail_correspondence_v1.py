#!/usr/bin/env python3
"""Compare exact SAT PATH_CODE + full geometry in DIGIWAY FC2 source (G0).

An exact SAT PATH_CODE and geospatial coincidence are source evidence, NOT a
stable FC2 feature identity, current category VF, routability or safe access.
DIGIWAY may return identical geometry multiple times with different DATA_STATUS.
Those source rows survive unchanged; no "latest wins" deduplication.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from candidate_sat_osm_trail_links_v1 import comparison, geometry_lines
from pilot_digiway_official_wfs_v1 import from_mercator, validate_bbox

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/trail-digiway-sat-crosswalk-g0"
SAT_CHANNEL = "SAT_TRAILS_TYPED_SOURCE_G0_V1"
DIGIWAY_CHANNEL = "DIGIWAY_OFFICIAL_WFS_FC1_FC2_G0_V1"
CHANNEL = "DIGIWAY_SAT_SOURCE_GEOMETRY_CANDIDATES_G0_V1"
CODE = re.compile(r"^[EO][0-9]{3}[A-Z]?$")
SOURCE_CRS = "EPSG:3857"
CRS = "EPSG:4326"
MANUAL_URL = ("https://www.europaregion.info/fileadmin/downloads/2_Projekte_Files/"
              "Nachhaltigkeit/digiway/downloads/Software_MovingLayers/"
              "DIGIWAY_Software_Datasets_G1_UserManual_FINAL.pdf")
MANUAL_AS_OF = "2026-05-12"
DATA_STATUS_MEANING = "last_source_upload_or_update_datetime"


def fingerprint(value):
    return sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                             separators=(",", ":")).encode("utf-8")).hexdigest()


def convert_original_geometry(geometry):
    """Preserve every source fragment; transform only for source comparison."""
    lines = geometry_lines(geometry)
    converted = []
    if not lines:
        return []
    for line in lines:
        if not isinstance(line, list) or len(line) < 2:
            return []
        try:
            converted.append([from_mercator(p) for p in line])
        except (ValueError, TypeError, IndexError, OverflowError):
            return []
    return converted


def audit_sat_digiway(sat, sat_original_zip, digi_audit, digi_original_fc2):
    if (sat.get("releaseChannel") != SAT_CHANNEL or
        digi_audit.get("releaseChannel") != DIGIWAY_CHANNEL or
        sat.get("isPublished") is not False or digi_audit.get("isPublished") is not False or
        sat.get("quality", {}).get("osmCrosswalkVerified") is not False or
        digi_audit.get("quality", {}).get("publicationAllowed") is not False or
        digi_audit.get("quality", {}).get("routingAllowed") is not False):
        raise ValueError("G0 SAT/DIGIWAY original source contracts required")
    if not (sha256(sat_original_zip).hexdigest() == sat.get("sourceArchiveSha256")):
        raise ValueError("SAT original source archive hash mismatch")
    sample_meta = digi_audit.get("sourceSample", {}).get("FC2", {})
    if (sample_meta.get("sourceGeometryCrs") != SOURCE_CRS or
        sample_meta.get("wfsTypeName") != "FC2_latest" or
        not isinstance(sample_meta.get("sourceFeatures"), int)):
        raise ValueError("FC2 latest original EPSG3857 WFS source sample required")
    if not (sha256(digi_original_fc2).hexdigest() ==
            sample_meta.get("originalResponseSha256")):
        raise ValueError("DIGIWAY source SHA mismatch")
    try:
        fc2 = json.loads(digi_original_fc2)
    except (ValueError, UnicodeDecodeError) as exc:
        raise ValueError("Corrupt original FC2 GeoJSON") from exc
    features = fc2.get("features") if isinstance(fc2, dict) else None
    if (fc2.get("type") != "FeatureCollection" or not isinstance(features, list)
        or len(features) != sample_meta["sourceFeatures"] or
        len(features) > 80 or not features):
        raise ValueError("DIGIWAY FC2 source sample size/shape mismatch")
    crs = ((fc2.get("crs") or {}).get("properties") or {}).get("name")
    if crs not in ("urn:ogc:def:crs:EPSG::3857", "EPSG:3857"):
        raise ValueError("Source FC2 GeoJSON native CRS absent/unrecognized")
    bbox = digi_audit.get("bbox")
    validate_bbox(bbox)
    w, s, e, n = bbox
    geographical_bbox = [s, w, n, e]  # existing crosswalk uses south/west/north/east.
    sat_rows = sat.get("records")
    if not isinstance(sat_rows, list) or len(sat_rows) > 3000:
        raise ValueError("Invalid bounded source SAT records")
    sat_counts = Counter(r.get("sourceIds", {}).get("satTrailNumberReported")
                         for r in sat_rows)
    sat_by_code = {r.get("sourceIds", {}).get("satTrailNumberReported"): r
                   for r in sat_rows}

    candidates = defaultdict(list)
    held = Counter()
    for i, ft in enumerate(features, 1):
        if not isinstance(ft, dict) or not isinstance(ft.get("properties"), dict):
            raise ValueError("Invalid original feature")
        props = ft["properties"]
        code = props.get("PATH_CODE")
        if not code:
            held["fc2_missing_explicit_sat_path_code"] += 1
            continue
        if not isinstance(code, str) or not CODE.fullmatch(code):
            held["fc2_source_path_code_invalid"] += 1
            continue
        if props.get("RESPORGPATH_I") != "SAT" or props.get("RESPORGGIS_I") != "PAT":
            held["fc2_original_responsibility_unverified"] += 1
            continue
        if props.get("TYPE_CODE") != "013":
            held["fc2_source_kind_outside_sample"] += 1
            continue
        sat_item = sat_by_code.get(code)
        if sat_counts[code] != 1 or sat_item is None or sat_item.get("quality", {}).get("requiresReview"):
            held["sat_missing_ambiguous_or_qa_held"] += 1
            continue
        geo_sat = (sat_item.get("geo") or {}).get("geometry")
        geo_source = ft.get("geometry")
        sat_lines = geometry_lines(geo_sat)
        digi_lines = convert_original_geometry(geo_source)
        if not sat_lines or not digi_lines:
            held["source_geometry_invalid_or_missing"] += 1
            continue
        score = comparison(sat_lines, digi_lines, geographical_bbox)
        if score is None:
            held["no_comparable_geometry_in_sample_bbox"] += 1
            continue
        status = ("source_geometry_consistent_review" if
                  score["satP90DistanceM"] <= 40 and
                  score["osmP90DistanceM"] <= 40 and
                  score["satWithin40mFraction"] >= .90 and
                  score["osmWithin40mFraction"] >= .90
                  else "geometry_disagreement_review")
        candidates[code].append({
            "sourceSampleRow": i,
            "rawWfsGeometrySha256": fingerprint(geo_source),
            "originalDataStatus": props.get("DATA_STATUS"),
            "sourceLastUploadOrUpdateRaw": props.get("DATA_STATUS"),
            "sourceTimestampSemantics": DATA_STATUS_MEANING,
            "sourceTimestampVerifiedBy": MANUAL_URL,
            "sourceTimestampIsAccessStatus": False,
            "sourceTimestampIdentifiesUniqueGeometryVersion": False,
            "originalDifficultyText": props.get("DIFFCLASS_I"),
            "originalSourceResponsibility": {
                "trail": props.get("RESPORGPATH_I"),
                "gis": props.get("RESPORGGIS_I"),
            },
            "geometryEvidence": score, "reviewStatus": status,
            "sourceFeatureHasStableId": False,
        })
    output = []
    for code, rows in sorted(candidates.items()):
        SAT = sat_by_code[code]
        shapes = Counter(x["rawWfsGeometrySha256"] for x in rows)
        versions = sorted(set(str(x["originalDataStatus"])
                              for x in rows if x["originalDataStatus"]))
        outcomes = Counter(x["reviewStatus"] for x in rows)
        output.append({
            "satTrailNumber": code,
            "satSourceRecordFingerprint": SAT["sourceRecordFingerprint"],
            "satDifficultyOriginal": (SAT.get("originalDifficulty") or {}).get("value"),
            "digiwaySampleFeatureCount": len(rows),
            "digiwayUniqueOriginalGeometryCount": len(shapes),
            "digiwayRepeatedIdenticalGeometrySourceRows": sum(n - 1 for n in shapes.values()),
            "sourceDataStatusValuesNotInterpretedAsSafety": versions,
            "sourceUploadOrUpdateDatetimeValuesOriginal": versions,
            "timestampsAreLastUploadOrUpdateNotUniqueVersionIDs": True,
            "digiwayEvidence": rows,
            "reviewStatus": ("all_geometries_consistent_review" if
                            outcomes["source_geometry_consistent_review"] == len(rows)
                            else "one_or_more_geometry_conflicts_review"),
            "quality": {
                "gate": "G0", "canonicalLinkVerified": False,
                "sourceFeatureStableIdentityVerified": False,
                "currentOfficialCategorySA_SAA_VFVerified": False,
                "physicalFerrataSegmentsVerified": False,
                "duplicatedSourceVersionsResolved": False,
                "routingAllowed": False, "safetyVerified": False,
                "publicationAllowed": False,
            },
        })
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False, "newCanonicalLinksCreated": False,
        "source": {
            "satOfficialKmlSha256": sat["sourceArchiveSha256"],
            "digiwayFc2OriginalGeoJsonSha256": sample_meta["originalResponseSha256"],
            "digiwayOfficialWfsUrl": sample_meta["sourceUrl"],
            "digiwayOriginalCrs": SOURCE_CRS,
            "officialManualUrl": MANUAL_URL,
            "officialManualDate": MANUAL_AS_OF,
            "dataStatusDocumentedMeaning": DATA_STATUS_MEANING,
            "fc2PathCodeDocumentedAs": "responsible_organisation_path_number_not_feature_id",
            "fc2SegmentationDocumentedAs": "based_on_FC1_structure",
            "fc2DifficultyDocumentedAs": "original_source_scale_not_harmonized",
            "comparisonCrs": CRS,
            "bbox": bbox,
            "sourceSamplePotentiallyTruncated": sample_meta["sampleAtQueryLimitPotentiallyTruncated"],
        },
        "counts": {
            "fc2SampleSourceFeatures": len(features),
            "fc2RowsHeldByReason": dict(sorted(held.items())),
            "satCodeCandidateGroups": len(output),
            "codedSourceRowsAcceptedForGeometryReview": sum(
                x["digiwaySampleFeatureCount"] for x in output),
            "codeGroupsWithRepeatedIdenticalGeometry": sum(
                x["digiwayRepeatedIdenticalGeometrySourceRows"] > 0 for x in output),
            "codeGroupsWithAllGeometriesConsistent": sum(
                x["reviewStatus"] == "all_geometries_consistent_review" for x in output),
            "verifiedCanonicalCrosswalks": 0,
        },
        "quality": {
            "gate": "G0", "pathCodeAndGeometryAreNotStableIdentity": True,
            "crosswalkVerified": False, "canonicalLinksCreated": False,
            "dataStatusIsUploadOrUpdateNotSafety": True,
            "dataStatusProvesUniqueSourceVersion": False,
            "ferrataSubtypeVerified": False, "routingAllowed": False,
            "safetyVerified": False, "publicationAllowed": False,
        },
        "candidateGroups": output,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sat", type=Path, required=True)
    p.add_argument("--sat-zip", type=Path, required=True)
    p.add_argument("--digiway-audit", type=Path, required=True)
    p.add_argument("--digiway-fc2", type=Path, required=True)
    p.add_argument("--out", type=Path, default=OUT)
    a = p.parse_args()
    result = audit_sat_digiway(
        json.loads(a.sat.read_text(encoding="utf-8")), a.sat_zip.read_bytes(),
        json.loads(a.digiway_audit.read_text(encoding="utf-8")),
        a.digiway_fc2.read_bytes(),
    )
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "digiway-sat-candidate-source-links-g0.json").write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8")
    print(json.dumps(result["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
