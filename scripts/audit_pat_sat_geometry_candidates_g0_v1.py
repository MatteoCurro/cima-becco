#!/usr/bin/env python3
"""Conservative PAT SIAT ↔ SAT KML *source* correspondence (G0 only).

PAT OBJECTID is a source ROW (not a sentiero). SAT numero identifies a
catalogue reference, not a physical OSM way. Only exact full E/O codes are
compared, and EPSG:4326 SAT vertices are transformed to PAT's native
EPSG:25832 using PROJ (always_xy). Geometry evidence is never same_as,
routability, confirmed SA/SAA/VF, closure/opening or physical connectivity.

Docs: MODELLO_METADATI_E_LAYOUT.md §8; PIANO_IMPORTATORI.md.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys

from candidate_sat_osm_trail_links_v1 import geometry_lines

ROOT = Path(__file__).resolve().parents[1]
CHANNEL = "PAT_SAT_GEOMETRY_SOURCE_CANDIDATES_G0_V1"
PAT_CHANNEL = "PAT_SIAT_ALPINE_PHYSICAL_GEOMETRY_G0_V1"
SAT_CHANNEL = "SAT_TRAILS_TYPED_SOURCE_G0_V1"
CODE = re.compile(r"^[EO][0-9]{3}[A-Z]?$")
MAX_PAT = 10000
MAX_SAT = 4000
MAX_SAMPLES = 48
THRESHOLD_M = 40.0
P90_THRESHOLD_M = 30.0


def _sha_guard(data: bytes | None, recorded: str, source: str):
    if not isinstance(recorded, str) or not re.fullmatch("[a-f0-9]{64}", recorded):
        raise ValueError(source + " source SHA256 is absent or invalid")
    if data is not None and sha256(data).hexdigest() != recorded:
        raise ValueError(source + " original ZIP SHA256 mismatch")


def _lines(geometry, *, crs):
    lines = geometry_lines(geometry)
    if not lines:
        return []
    out = []
    for line in lines:
        if not isinstance(line, list) or len(line) < 2:
            return []
        clean = []
        for point in line:
            if (not isinstance(point, list) or len(point) < 2 or
                any(type(v) not in (int, float) or not math.isfinite(v)
                    for v in point[:2])):
                return []
            x, y = point[:2]
            if crs == "EPSG:4326" and not (6 <= x <= 20 and 35 <= y <= 48):
                return []
            if crs == "EPSG:25832" and not (100000 <= x <= 900000 and
                                              4000000 <= y <= 6000000):
                return []
            clean.append((x, y))
        out.append(clean)
    return out


def _points(lines, maximum=MAX_SAMPLES):
    all_points = [point for line in lines for point in line]
    if len(all_points) <= maximum:
        return all_points
    return [all_points[round(i * (len(all_points) - 1) / (maximum - 1))]
            for i in range(maximum)]


def _segments(lines):
    return [(a[0], a[1], b[0], b[1],
             min(a[0], b[0]), min(a[1], b[1]),
             max(a[0], b[0]), max(a[1], b[1]))
            for line in lines for a, b in zip(line, line[1:])]


def _nearest(point, segments):
    px, py = point
    best = float("inf")
    for ax, ay, bx, by, x0, y0, x1, y1 in segments:
        # Avoid projections when an axis-aligned lower bound is already worse.
        dx = max(x0 - px, 0, px - x1)
        dy = max(y0 - py, 0, py - y1)
        if dx*dx + dy*dy >= best*best:
            continue
        vx, vy = bx - ax, by - ay
        denom = vx*vx + vy*vy
        t = max(0.0, min(1.0, ((px-ax)*vx + (py-ay)*vy)/denom)) if denom else 0
        d = math.hypot(px-ax-t*vx, py-ay-t*vy)
        if d < best:
            best = d
    return best


def _evidence(sample_lines, target_segments):
    points = _points(sample_lines)
    if len(points) < 2 or not target_segments:
        return None
    distances = sorted(_nearest(p, target_segments) for p in points)
    if any(not math.isfinite(d) for d in distances):
        return None
    return {
        "sampledVertices": len(points),
        "within40mFraction": round(sum(d <= THRESHOLD_M for d in distances)/len(distances), 3),
        "p90DistanceM": round(distances[math.ceil((len(distances)-1)*.90)], 1),
        "maxDistanceM": round(distances[-1], 1),
        "method": "native_utm32_point_to_source_polyline_2d_v1",
        "sampledNotEveryVertex": len(points) < sum(len(line) for line in sample_lines),
    }


def _positive(metrics):
    return (metrics is not None and
            metrics["within40mFraction"] >= .90 and
            metrics["p90DistanceM"] <= P90_THRESHOLD_M)


def _projection():
    try:
        from pyproj import Transformer
    except ImportError as exc:
        raise ValueError("pyproj required: cannot guess PAT↔SAT CRS conversion") from exc
    return Transformer.from_crs("EPSG:4326", "EPSG:25832", always_xy=True)


def build_candidates(pat, pat_audit, sat, *,
                     original_pat_zip=None, original_sat_zip=None):
    """Return audit-only code groups; never any canonical crosswalk."""
    if (pat.get("releaseChannel") != PAT_CHANNEL or
        pat_audit.get("releaseChannel") != PAT_CHANNEL or
        sat.get("releaseChannel") != SAT_CHANNEL or
        pat.get("isPublished") is not False or
        pat_audit.get("isPublished") is not False or
        sat.get("isPublished") is not False or
        pat_audit.get("quality", {}).get("SATCrosswalkVerified") is not False or
        pat_audit.get("quality", {}).get("publicationAllowed") is not False or
        sat.get("quality", {}).get("osmCrosswalkVerified") is not False):
        raise ValueError("Expected independent PAT and SAT source-only G0 contracts")
    pat_source = pat_audit.get("source") or {}
    sat_sha = sat.get("sourceArchiveSha256")
    pat_sha = pat_source.get("originalArchiveSha256")
    _sha_guard(original_pat_zip, pat_sha, "PAT")
    _sha_guard(original_sat_zip, sat_sha, "SAT")
    if ((pat.get("source") or {}).get("originalArchiveSha256") != pat_sha or
        pat_source.get("nativeCrs") != "EPSG:25832" or
        not isinstance(pat.get("records"), list) or
        not isinstance(sat.get("records"), list)):
        raise ValueError("PAT source SHA, native CRS or records invalid")
    pat_rows, sat_rows = pat["records"], sat["records"]
    if not (1 <= len(pat_rows) <= MAX_PAT and 1 <= len(sat_rows) <= MAX_SAT):
        raise ValueError("PAT/SAT crosswalk input count outside bounded pilot")
    if len(pat_rows) != pat_audit.get("counts", {}).get("sourceRows"):
        raise ValueError("PAT DBF record count diverges from audited geometry rows")
    transform = _projection()
    sat_by_code = defaultdict(list)
    issues = Counter()
    for record in sat_rows:
        code = (record.get("sourceIds") or {}).get("satTrailNumberReported")
        if not isinstance(code, str) or not CODE.fullmatch(code):
            issues["satMissingOrInvalidNumber"] += 1
            continue
        sat_by_code[code].append(record)
    pat_by_code = defaultdict(list)
    held_source_codes = Counter()
    held_responsible = Counter()
    ids = set()
    for row in pat_rows:
        sid = row.get("sourceRecordId")
        original = row.get("originalFields") or {}
        code = (row.get("sourceIds") or {}).get("patNumero")
        geometry = row.get("geo") or {}
        if (not isinstance(sid, str) or not sid.startswith("pat-siat:objectid/") or
            sid in ids or not isinstance(original, dict) or
            geometry.get("crs") != "EPSG:25832"):
            raise ValueError("PAT row identity/CRS missing or duplicated")
        ids.add(sid)
        if code != (original.get("numero") or None):
            raise ValueError("PAT source number differs from raw original row")
        if not code:
            issues["patUnnumberedRowsHeld"] += 1
            continue
        if not CODE.fullmatch(code):
            issues["patUnrecognizedFullCodeHeld"] += 1
            held_source_codes[code] += 1
            held_responsible[original.get("competenza") or "not_reported"] += 1
            continue
        pat_by_code[code].append(row)
    groups = []
    for code in sorted(pat_by_code):
        rows = pat_by_code[code]
        candidates = sat_by_code.get(code, [])
        counts = Counter()
        counts["patRows"] = len(rows)
        counts["patWithDataFine"] = sum(
            bool((r.get("originalTemporal") or {}).get("hasDataFine")) for r in rows)
        counts["patWithoutDataFine"] = len(rows) - counts["patWithDataFine"]
        if len(candidates) != 1:
            issue = ("duplicate_sat_code_hold" if len(candidates)>1
                     else "no_sat_code_hold")
            issues[issue] += 1
            groups.append({
                "satCode": code, "status": issue,
                "patObjectIds": [r["sourceIds"]["patObjectId"] for r in rows],
                "counts": dict(counts), "satSourceFingerprints": [
                    r.get("sourceRecordFingerprint") for r in candidates],
                "quality": {"gate":"G0", "crosswalkVerified":False,
                            "physicalConnectivityVerified":False,
                            "currentOfficialSubtypeVerified":False},
            })
            continue
        sat_record = candidates[0]
        sat_geo = (sat_record.get("geo") or {}).get("geometry")
        sat_lines = _lines(sat_geo, crs="EPSG:4326")
        if not sat_lines:
            issues["satMissingOriginalGeometryHold"] += 1
            groups.append({
                "satCode": code, "status": "sat_missing_geometry_hold",
                "patObjectIds": [r["sourceIds"]["patObjectId"] for r in rows],
                "counts": dict(counts),
                "quality": {"gate":"G0", "crosswalkVerified":False},
            })
            continue
        sat_projected = []
        for line in sat_lines:
            coords = []
            for lon, lat in line:
                x, y = transform.transform(lon, lat)
                if not (math.isfinite(x) and math.isfinite(y)):
                    raise ValueError("PAT↔SAT EPSG transform returned invalid coordinate")
                coords.append((x, y))
            sat_projected.append(coords)
        sat_segments = _segments(sat_projected)
        details = []
        active_source_lines = []
        for row in rows:
            pat_lines = _lines((row.get("geo") or {}).get("geometry"),
                               crs="EPSG:25832")
            ended = bool((row.get("originalTemporal") or {}).get("hasDataFine"))
            result = _evidence(pat_lines, sat_segments)
            if not pat_lines:
                counts["patGeometryMissing"] += 1
            if result:
                counts["patGeometryCompared"] += 1
                if _positive(result):
                    counts["patSourceGeometryCompatible"] += 1
            if not ended:
                active_source_lines.extend(pat_lines)
                counts["patNoDataFineGeometryCompared"] += bool(result)
                counts["patNoDataFineGeometryMissing"] += not bool(pat_lines)
            details.append({
                "patObjectId": row["sourceIds"]["patObjectId"],
                "sourceClassId": row["sourceIds"].get("patClassId"),
                "sourceDataAgg": (row.get("originalTemporal") or {}).get("dataagg"),
                "sourceDataFine": (row.get("originalTemporal") or {}).get("datafine"),
                "noDataFineNotProofOfCurrentStatus": True,
                "patVerticesToSat": result,
                "geometryCompatibleForReview": _positive(result),
            })
        # Coverage in the *other* direction is evaluated against the complete
        # union of non-ended PAT source rows; a short coincident fragment cannot
        # imply the entire SAT itinerary has been mapped.
        reverse = _evidence(sat_projected, _segments(active_source_lines))
        if not active_source_lines:
            status = "only_source_rows_with_datafine_review"
        elif (counts["patNoDataFineGeometryMissing"] == 0 and
              counts["patNoDataFineGeometryCompared"] == counts["patWithoutDataFine"] and
              all(x["geometryCompatibleForReview"] for x in details
                  if x["sourceDataFine"] is None) and
              _positive(reverse)):
            status = "strong_geometry_candidate_review"
        elif (any(x["geometryCompatibleForReview"] for x in details
                  if x["sourceDataFine"] is None) or
              (reverse and reverse["within40mFraction"] >= .50)):
            status = "partial_or_mixed_geometry_review"
        else:
            status = "geometry_conflict_review"
        issues[status] += 1
        groups.append({
            "satCode": code, "status": status,
            "satSourceFingerprint": sat_record.get("sourceRecordFingerprint"),
            "satOriginalDifficulty": (sat_record.get("originalDifficulty") or {}).get("value"),
            "patObjectIds": [r["sourceIds"]["patObjectId"] for r in rows],
            "counts": dict(counts),
            "patRows": details,
            "satVerticesToNonEndedPatUnion": reverse,
            "quality": {"gate": "G0", "canonicalIdentityVerified": False,
                        "crosswalkVerified": False, "physicalConnectivityVerified": False,
                        "sourceNoDataFineMeansOpen": False,
                        "SA_SAA_VF2026Verified": False, "safetyVerified": False,
                        "routingAllowed": False, "publicationAllowed": False},
        })
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False, "canonicalLinksCreated": False,
        "source": {
            "patOriginalArchiveSha256": pat_sha,
            "satOriginalArchiveSha256": sat_sha,
            "patDatasetId": pat_source.get("datasetId"),
            "crsSourcePAT": "EPSG:25832", "crsSourceSAT": "EPSG:4326",
            "geometryComparisonCrs": "EPSG:25832",
            "crsMethod": "pyproj_PROJ_EPSG_4326_to_25832_always_xy",
            "satCandidateRecords": len(sat_rows), "patSourceRows": len(pat_rows),
            "patWithoutDataFineIsCurrentAccessStatus": False,
        },
        "counts": {**dict(sorted(issues.items())),
                   "patSourceRecords": len(pat_rows),
                   "satSourceRecords": len(sat_rows),
                   "patUniqueValidCodeGroups": len(groups),
                   "reviewGroups": sum(g["status"].endswith("_review") for g in groups),
                   "verifiedCanonicalCrosswalks": 0},
        "quality": {"gate": "G0", "publicationAllowed": False,
                    "routingAllowed": False, "safetyVerified": False,
                    "PATOSMNodeIdentityVerified": False,
                    "SATCrosswalkVerified": False,
                    "currentSA_SAA_VFVerified": False,
                    "dataFineInterpretedAsClosure": False},
        "heldPATNumberingSystems": {
            "meaning": "source values outside the SAT E/O number pattern; not invalid PAT rows",
            "distinctOriginalNumbers": len(held_source_codes),
            "originalNumberExamples": sorted(held_source_codes)[:24],
            "competentEntityOriginalDistribution": dict(sorted(held_responsible.items())),
            "mustNotInferSATIdentity": True,
        },
        "candidateGroups": groups,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pat", type=Path, required=True,
                    help="pat-source-geometries-g0.json.gz")
    ap.add_argument("--pat-audit", type=Path, required=True)
    ap.add_argument("--pat-zip", type=Path, required=True)
    ap.add_argument("--sat", type=Path, required=True)
    ap.add_argument("--sat-zip", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    with gzip.open(a.pat, "rt", encoding="utf-8") as inp:
        pat = json.load(inp)
    audit = json.loads(a.pat_audit.read_text(encoding="utf-8"))
    sat = json.loads(a.sat.read_text(encoding="utf-8"))
    result = build_candidates(
        pat, audit, sat,
        original_pat_zip=a.pat_zip.read_bytes(),
        original_sat_zip=a.sat_zip.read_bytes())
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "pat-sat-geometry-candidates-g0.json").write_text(
        json.dumps(result, sort_keys=True, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(result["counts"], sort_keys=True, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError) as exc:
        sys.exit(str(exc))
