#!/usr/bin/env python3
"""G0 PAT↔OSM *node/geometry evidence* on existing verified SAT source refs.

Uses the 26 existing SAT↔OSM G1 *reference* overlays (never promotes them to
physical connectivity) and PAT source-only geometry. OSM way/node IDs are
taken from an original checksum-verified Overpass snapshot. A PAT endpoint
within 30m of an OSM node is a PROXIMITY CANDIDATE, not an OSM graph junction.
Only identical OSM node IDs prove OSM-internal topology. No safe routing,
SA/SAA/VF, access_to_summit/hut or new pages are generated.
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

from audit_pat_sat_geometry_candidates_g0_v1 import (
    CHANNEL as PAT_SAT_CHANNEL, PAT_CHANNEL, _evidence, _lines,
    _positive, _projection, _segments,
)
from import_trail_network_v1 import canonical_source_json

ROOT = Path(__file__).resolve().parents[1]
CHANNEL = "PAT_OSM_VERIFIED_REF_PHYSICAL_EVIDENCE_G0_V1"
OSM_CHANNEL = "OSM_TRAIL_PHYSICAL_GRAPH_G0_STAGING_V1"
CODE = re.compile(r"^[EO][0-9]{3}[A-Z]?$")
RELATION_ID = re.compile(r"^relation/([1-9][0-9]*)$")
ENDPOINT_REVIEW_RADIUS_M = 30.0
GEOMETRY_PADDING_M = 250.0


def _bounds(bbox, transform):
    if (not isinstance(bbox, list) or len(bbox) != 4 or
        not all(type(v) in (int, float) and math.isfinite(v) for v in bbox)):
        raise ValueError("Unverified OSM geographical sample bounds")
    south, west, north, east = bbox
    if not (35 <= south < north <= 48 and 6 <= west < east <= 20):
        raise ValueError("OSM sample out of supported alpine bounds")
    corners = [transform.transform(lon, lat)
               for lon in (west, east) for lat in (south, north)]
    return (min(p[0] for p in corners) - GEOMETRY_PADDING_M,
            min(p[1] for p in corners) - GEOMETRY_PADDING_M,
            max(p[0] for p in corners) + GEOMETRY_PADDING_M,
            max(p[1] for p in corners) + GEOMETRY_PADDING_M)


def _inside(point, bounds):
    x, y = point
    x0, y0, x1, y1 = bounds
    return x0 <= x <= x1 and y0 <= y <= y1


def _sampled_existing_vertices(lines, bounds):
    """No fictitious intersection point at BBOX border; split actual vertex runs."""
    result = []
    for line in lines:
        run = []
        for p in line:
            if _inside(p, bounds):
                run.append(p)
            else:
                if len(run) >= 2:
                    result.append(run)
                run = []
        if len(run) >= 2:
            result.append(run)
    return result


def _original_relation_tags(original):
    result = {}
    for row in original.get("elements", []):
        if row.get("type") == "relation":
            ident = row.get("id")
            tags = row.get("tags")
            if type(ident) is not int or not isinstance(tags, dict) or ident in result:
                raise ValueError("Original Overpass relation identity/tags conflict")
            result[ident] = tags
    return result


def _original_node_candidates(pat_rows, osm_segments, bounds, transform):
    """Find original OSM IDs near PAT original endpoints, without connecting."""
    nodes = {}
    for seg in osm_segments:
        coords = _lines(seg.get("geometry"), crs="EPSG:4326")
        ids = seg.get("osmNodeIds")
        if len(coords) != 1 or not isinstance(ids, list) or len(ids) != len(coords[0]):
            raise ValueError("OSM node identity/geometry alignment invalid")
        for node_id, point in zip(ids, coords[0]):
            if type(node_id) is not int or node_id < 1:
                raise ValueError("Original OSM node id missing")
            xy = transform.transform(*point)
            if not _inside(xy, bounds):
                continue
            prev = nodes.get(node_id)
            if prev is not None and math.dist(prev, xy) > .001:
                raise ValueError("OSM node has conflicting coordinates")
            nodes[node_id] = xy
    candidates = []
    for row in pat_rows:
        if (row.get("originalTemporal") or {}).get("hasDataFine"):
            continue
        geo = row.get("geo") or {}
        if geo.get("crs") != "EPSG:25832":
            raise ValueError("PAT native CRS lost before topology check")
        for part_no, line in enumerate(_lines(geo.get("geometry"), crs="EPSG:25832")):
            for position, p in (("start", line[0]), ("end", line[-1])):
                if not _inside(p, bounds):
                    continue
                near = sorted(((round(math.dist(p, xy), 2), node_id)
                               for node_id, xy in nodes.items()
                               if math.dist(p, xy) <= ENDPOINT_REVIEW_RADIUS_M))
                candidates.append({
                    "patObjectId": row["sourceIds"]["patObjectId"],
                    "sourcePartIndex": part_no, "endpoint": position,
                    "originalXYepsg25832": list(p),
                    "nearOSM": [{"osmNodeId": node_id, "distanceM": distance}
                                for distance, node_id in near[:4]],
                    "nearNodeCount": len(near),
                    "uniqueSourceNodeCandidate": len(near) == 1,
                    "OSMNodeConnectionVerified": False,
                })
    return candidates


def build_audit(pat, pat_audit, pat_sat, overlay, osm, original_osm,
                *, original_pat_zip=None):
    if (pat.get("releaseChannel") != PAT_CHANNEL or
        pat_audit.get("releaseChannel") != PAT_CHANNEL or
        pat_sat.get("releaseChannel") != PAT_SAT_CHANNEL or
        osm.get("releaseChannel") != OSM_CHANNEL or
        pat.get("isPublished") is not False or
        pat_sat.get("isPublished") is not False or
        osm.get("isPublished") is not False or
        overlay.get("isPublished") is not True or
        overlay.get("quality", {}).get("sourceIdentityReferenceVerified") is not True):
        raise ValueError("G0 physical datasets and G1 source-reference overlay required")
    pat_sha = (pat_audit.get("source") or {}).get("originalArchiveSha256")
    if (not isinstance(pat_sha, str) or
        pat_sha != (pat.get("source") or {}).get("originalArchiveSha256") or
        pat_sha != (pat_sat.get("source") or {}).get("patOriginalArchiveSha256") or
        not re.fullmatch("[0-9a-f]{64}", pat_sha)):
        raise ValueError("PAT snapshot crosswalk SHA identity mismatch")
    if original_pat_zip is not None and sha256(original_pat_zip).hexdigest() != pat_sha:
        raise ValueError("PAT original binary SHA identity mismatch")
    if (osm.get("sourceSnapshotSha256") !=
        sha256(canonical_source_json(original_osm).encode("utf-8")).hexdigest()):
        raise ValueError("OSM original Overpass JSON source SHA mismatch")
    if (osm.get("bbox") != overlay.get("bbox") or
        not isinstance(overlay.get("records"), dict) or
        not isinstance(pat.get("records"), list) or
        not isinstance(osm.get("segments"), list)):
        raise ValueError("Overlapping source geography and records required")
    if (len(overlay["records"]) < 1 or len(overlay["records"]) > 100 or
        len(pat["records"]) > 10000 or len(osm["segments"]) > 10000):
        raise ValueError("Unbounded original source sample")
    transform = _projection()
    bounds = _bounds(osm["bbox"], transform)
    relation_raw = _original_relation_tags(original_osm)
    relation_graph = {r["osmRelationId"]: r for r in osm["routeRelations"]}
    pat_by_code = defaultdict(list)
    for row in pat["records"]:
        pat_by_code[(row.get("sourceIds") or {}).get("patNumero")].append(row)
    strong = {g["satCode"] for g in pat_sat["candidateGroups"]
              if g["status"] == "strong_geometry_candidate_review"}
    output = []
    stats = Counter()
    seen_relation_ids = set()
    for slug, item in sorted(overlay["records"].items()):
        ref = item.get("sourceReference") or {}
        evidence = item.get("identityEvidence") or {}
        status = item.get("quality") or {}
        code = ref.get("number")
        relation = evidence.get("osmRelationId")
        if (not CODE.fullmatch(code or "") or
            not isinstance(relation, str) or not RELATION_ID.fullmatch(relation) or
            not slug.startswith("osm-hiking-") or
            status.get("satSourceReferenceVerified") is not True or
            evidence.get("sourceReferenceVerified") is not True or
            evidence.get("osmOriginalRegRef") != code or
            item.get("sourceReference", {}).get("officialCatalogueSubtype") is not None):
            raise ValueError("Published SAT/OSM G1 source overlay identity invalid")
        rel_id = int(RELATION_ID.fullmatch(relation).group(1))
        if rel_id in seen_relation_ids:
            raise ValueError("Overlay duplicates OSM relation")
        seen_relation_ids.add(rel_id)
        rows = [r for r in pat_by_code[code]
                if not (r.get("originalTemporal") or {}).get("hasDataFine")]
        stage = "candidate"
        osm_rel = relation_graph.get(rel_id)
        raw_tags = relation_raw.get(rel_id)
        if code not in strong:
            stage = "pat_sat_unconfirmed_hold"
        elif osm_rel is None or raw_tags is None:
            stage = "osm_relation_not_in_sample_hold"
        elif (raw_tags.get("reg_ref") != code or
              raw_tags.get("operator") != evidence.get("operatorOriginal") or
              raw_tags.get("source") != evidence.get("osmSourceReported") or
              raw_tags.get("cai_scale") != (item.get("originalDifficulty") or {}).get("value")):
            stage = "osm_source_tags_changed_hold"
        else:
            stage = "source_refs_consistent_review"
        osm_segments = [s for s in osm["segments"]
                        if rel_id in (s.get("routeRelationIds") or [])]
        native_pat_lines = []
        for row in rows:
            native_pat_lines.extend(_lines((row.get("geo") or {}).get("geometry"),
                                           crs="EPSG:25832"))
        clipped_pat = _sampled_existing_vertices(native_pat_lines, bounds)
        osm_lines = []
        for segment in osm_segments:
            lines = _lines(segment.get("geometry"), crs="EPSG:4326")
            for line in lines:
                projected = [transform.transform(*point) for point in line]
                osm_lines.extend(_sampled_existing_vertices([projected], bounds))
        pat_to_osm = _evidence(clipped_pat, _segments(osm_lines))
        osm_to_pat = _evidence(osm_lines, _segments(clipped_pat))
        near = _original_node_candidates(rows, osm_segments, bounds, transform)
        if stage == "source_refs_consistent_review":
            if not osm_lines or not clipped_pat:
                stage = "incomplete_geographic_overlap_review"
            elif _positive(pat_to_osm) and _positive(osm_to_pat):
                stage = "triple_source_geometry_candidate_review"
            else:
                stage = "partial_or_conflicting_physical_geometry_review"
        stats[stage] += 1
        stats["patOriginalEndpointsTested"] += len(near)
        stats["patEndpointsWithSingleNearbyNode"] += sum(
            x["uniqueSourceNodeCandidate"] for x in near)
        stats["patEndpointsWithoutNearbyNode"] += sum(
            x["nearNodeCount"] == 0 for x in near)
        stats["patEndpointsWithAmbiguousNearbyNodes"] += sum(
            x["nearNodeCount"] > 1 for x in near)
        output.append({
            "routeSlugExisting": slug, "SATOriginalNumber": code,
            "osmRelationId": rel_id,
            "OSMOriginalSourceSnapshotSha256": osm["sourceSnapshotSha256"],
            "PATOriginalArchiveSha256": pat_sha,
            "G1SourceReferenceOnly": True,
            "patNoDataFineObjectIds": [r["sourceIds"]["patObjectId"] for r in rows],
            "osmPhysicalMappedWayCount": osm_rel.get("mappedMemberWays") if osm_rel else None,
            "osmMissingWayMemberIds": osm_rel.get("missingMemberWayIds") if osm_rel else [],
            "osmSourceTopoComponentCount": osm_rel.get("topologyComponentCount") if osm_rel else None,
            "osmMappedWayTopologyContinuous": bool(
                osm_rel.get("topologyContinuousInMappedWays")) if osm_rel else False,
            "PATGeometryWithinOSMSample": bool(clipped_pat),
            "osmGeometryWithinPATSample": bool(osm_lines),
            "patVerticesToOSM": pat_to_osm,
            "osmVerticesToPAT": osm_to_pat,
            "patEndpointNodeProximityCandidates": near,
            "reviewStatus": stage,
            "quality": {
                "gate": "G0", "canonicalLinkCreated": False,
                "PAT_OSMIdentityVerified": False,
                "PAT_OSMPhysicalConnectionVerified": False,
                "nearestOSMNodeProvesConnection": False,
                "routeOperationallyVerified": False, "accessToPlacesVerified": False,
                "SA_SAA_VF2026Verified": False,
                "routingAllowed": False, "safetyVerified": False,
                "publicationAllowed": False,
            },
        })
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False, "newCanonicalLinksCreated": False,
        "sources": {
            "patOriginalArchiveSha256": pat_sha,
            "patSatSourceAuditChannel": PAT_SAT_CHANNEL,
            "osmOriginalSnapshotSha256": osm["sourceSnapshotSha256"],
            "existingSATG1ReferenceSnapshotSha256": overlay.get("osmSourceSnapshotSha256"),
            "bbox": osm["bbox"],
            "comparisonCrs": "EPSG:25832",
            "pointConversion": "PROJ_pyproj_4326_to_25832_always_xy",
            "bboxClipMethod": "original_vertices_only_no_interpolated_edges",
        },
        "counts": {**dict(sorted(stats.items())),
                   "existingG1SourceRefsSampled": len(output),
                   "verifiedPATOSMPhysicalConnections": 0},
        "quality": {"gate": "G0", "existingSATG1RefsUntouched": True,
                    "PAT_OSMNodeIdentityVerified": False,
                    "PAT_OSMGraphConnectionVerified": False,
                    "routingAllowed": False, "safetyVerified": False,
                    "publicationAllowed": False},
        "review": output,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pat", type=Path, required=True)
    p.add_argument("--pat-audit", type=Path, required=True)
    p.add_argument("--pat-zip", type=Path, required=True)
    p.add_argument("--pat-sat", type=Path, required=True)
    p.add_argument("--overlay", type=Path, required=True)
    p.add_argument("--osm", type=Path, required=True)
    p.add_argument("--osm-original", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    with gzip.open(a.pat, "rt", encoding="utf-8") as f:
        pat = json.load(f)
    audit = json.loads(a.pat_audit.read_text(encoding="utf-8"))
    pat_sat = json.loads(a.pat_sat.read_text(encoding="utf-8"))
    overlay = json.loads(a.overlay.read_text(encoding="utf-8"))
    osm = json.loads(a.osm.read_text(encoding="utf-8"))
    original = json.loads(a.osm_original.read_text(encoding="utf-8"))
    result = build_audit(
        pat, audit, pat_sat, overlay, osm, original,
        original_pat_zip=a.pat_zip.read_bytes())
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "pat-osm-node-evidence-g0.json").write_text(
        json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(result["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError) as exc:
        sys.exit(str(exc))
