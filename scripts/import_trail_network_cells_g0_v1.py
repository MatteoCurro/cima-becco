#!/usr/bin/env python3
"""Incremental, checksum-verified OSM physical trail network by bounded cells (G0).

Reuses import_trail_network_v1.build_graph, parse_way, parse_relation, fetch_osm.
Each Overpass response is an immutable per-cell snapshot named by SHA-256.
A combined graph is DERIVED from full source ways (not geometry-clipped ways);
duplicated OSM objects require exact versioned topology cores across cells;
auxiliary response-field differences remain audited with raw source variants. Connectivity uses shared OSM node IDs only.

Running without --fetch-missing/--refresh makes ZERO network requests. Replaying
the same cached sources makes byte-identical outputs. On a source change, retain
prior snapshots and audit accepted/changed/disappeared way IDs. A disappearance
from a bounded sample is NOT proof that a path was removed from OSM.

G0 source audit ONLY: no public/, no new canonical trails, routing, safety,
access to places, SA/SAA/VF, automated schedule or Pages changes.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sys

from import_trail_network_v1 import (
    build_graph, canonical_source_json, fetch_osm, parse_relation, parse_way,
    validate_bbox,
)

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "scripts/trail_network_cells_g0_v1.json"
DEFAULT_OUT = ROOT / "build/trail-network-cells-g0"
CHANNEL = "OSM_TRAIL_PHYSICAL_NETWORK_CELLS_G0_V1"
SOURCE_CHANNEL = "OSM_TRAIL_PHYSICAL_GRAPH_G0_STAGING_V1"
CELL_ID = re.compile(r"^[a-z][a-z0-9-]{1,42}$")
SHA = re.compile(r"^[0-9a-f]{64}$")
MAX_CELLS = 8
MAX_SOURCE_ELEMENTS = 20000
MAX_WAYS = 10000
CORE_FINGERPRINT_METHOD = "osm_way_core_version_timestamp_tags_nodes_geometry_v1"


def encoded(data):
    return (json.dumps(data, ensure_ascii=False, sort_keys=True,
                       separators=(",", ":")) + "\n").encode("utf-8")


def digest(data):
    return sha256(data).hexdigest()


def pipeline_digest():
    """Changes to the normalizer or shared graph code require a re-build."""
    modules = (Path(__file__).resolve(),
               ROOT / "scripts/import_trail_network_v1.py",
               ROOT / "scripts/import_osm_routes.py")
    return digest(b"\0".join(path.read_bytes() for path in modules))


def load_config(doc):
    """Explicit fixed cells; grid intersection must not imply trail continuity."""
    if (not isinstance(doc, dict) or doc.get("schemaVersion") != "1.0" or
        not isinstance(doc.get("cells"), list) or
        not 1 <= len(doc["cells"]) <= MAX_CELLS):
        raise ValueError("Invalid bounded cell configuration")
    ids = set()
    cells = []
    for item in doc["cells"]:
        ident = item.get("id")
        bbox = item.get("bbox")
        if (not isinstance(ident, str) or not CELL_ID.fullmatch(ident) or
            ident in ids or not isinstance(bbox, list) or len(bbox) != 4 or
            any(type(x) not in (int, float) for x in bbox)):
            raise ValueError("Cell ID or bounding box invalid/duplicated")
        validate_bbox(bbox)
        if any(round(x, 6) != x for x in bbox):
            raise ValueError("Cell coordinates must have at most six decimal places")
        ids.add(ident)
        cells.append({"id": ident, "bbox": list(bbox)})
    cells.sort(key=lambda c: c["id"])
    # Adjacent borders may touch, but overlapping cell INTERIORS are a config
    # error. Whole ways may appear in both source samples and are deduplicated.
    for ix, a in enumerate(cells):
        s1, w1, n1, e1 = a["bbox"]
        for b in cells[ix + 1:]:
            s2, w2, n2, e2 = b["bbox"]
            if (min(n1, n2) > max(s1, s2) + 1e-9 and
                min(e1, e2) > max(w1, w2) + 1e-9):
                raise ValueError("Geographic cell interiors must not overlap")
    return cells


def validated_original(source):
    if (not isinstance(source, dict) or not isinstance(source.get("elements"), list) or
        source.get("remark") or not source["elements"] or
        len(source["elements"]) > MAX_SOURCE_ELEMENTS):
        raise ValueError("Missing, rejected or unbounded original Overpass response")
    for item in source["elements"]:
        if not isinstance(item, dict) or item.get("type") not in ("way", "relation"):
            raise ValueError("Unexpected Overpass source object kind")
        if type(item.get("id")) is not int or item["id"] < 1:
            raise ValueError("Missing original OSM entity identifier")
    return source


def _utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _read_state(snapshot_dir):
    path = snapshot_dir / "current-snapshots-g0.json"
    if not path.exists():
        return {}
    state = json.loads(path.read_text(encoding="utf-8"))
    if (state.get("releaseChannel") != CHANNEL or
        not isinstance(state.get("cells"), dict)):
        raise ValueError("Invalid source cache index; refusing partial reuse")
    return state["cells"]


def _read_cached(snapshot_dir, cell, item):
    ident = cell["id"]
    if (not isinstance(item, dict) or not SHA.fullmatch(str(item.get("sha256", ""))) or
        item.get("bbox") != cell["bbox"] or
        not isinstance(item.get("acquiredAtUtc"), str)):
        raise ValueError("Snapshot cache and cell identity disagree: " + ident)
    snapshot = snapshot_dir / ident / (item["sha256"] + ".json")
    if not snapshot.is_file():
        raise ValueError("Snapshot index points to missing source: " + ident)
    raw = snapshot.read_bytes()
    source = validated_original(json.loads(raw))
    if digest(canonical_source_json(source).encode("utf-8")) != item["sha256"]:
        raise ValueError("Original Overpass cache checksum mismatch: " + ident)
    return source


def collect_sources(cells, snapshot_dir, *, fetch_missing=False, refresh=False,
                    fetcher=fetch_osm, clock=_utc_now):
    """No network unless explicitly opted in; retains immutable source data."""
    state = _read_state(snapshot_dir)
    if refresh and not fetch_missing:
        raise ValueError("--refresh requires explicit --fetch-missing")
    fresh = {}
    info = {}
    for cell in cells:
        ident = cell["id"]
        previous = state.get(ident)
        if previous and not refresh:
            original = _read_cached(snapshot_dir, cell, previous)
            info[ident] = previous.copy()
        else:
            if not fetch_missing:
                raise ValueError("Missing source cache for " + ident +
                                 "; --fetch-missing is required")
            original = validated_original(fetcher(cell["bbox"]))
            source_hash = digest(canonical_source_json(original).encode("utf-8"))
            if previous and previous.get("sha256") == source_hash:
                # A matching fresh response must NOT conceal a corrupt cached
                # immutable snapshot; validate the existing bytes too.
                _read_cached(snapshot_dir, cell, previous)
                # No fake update on a periodic fetch returning identical source.
                info[ident] = previous.copy()
            else:
                info[ident] = {
                    "bbox": cell["bbox"], "sha256": source_hash,
                    "acquiredAtUtc": clock(), "source": "Overpass API",
                    "license": "ODbL 1.0", "sourceElementCount": len(original["elements"]),
                }
        source_hash = digest(canonical_source_json(original).encode("utf-8"))
        if info[ident]["sha256"] != source_hash:
            raise ValueError("Incoming source hash diverges from selected snapshot")
        fresh[ident] = original
    return fresh, info


def _source_core(row):
    """Versioned topology/relation identity, excluding ancillary response data.

    'user', 'uid', 'changeset' and service-specific auxiliary metadata may
    differ between mirrors or requests; they never define graph connectivity.
    Full original rows remain in the immutable snapshots and audit.
    """
    core = {k: row.get(k) for k in ("type", "id", "version", "timestamp", "tags")}
    if row["type"] == "way":
        core["nodes"] = row.get("nodes")
        core["geometry"] = row.get("geometry")
    else:
        # Member IDs, roles and order are fundamental to a route relation.
        core["members"] = row.get("members")
    return core


def _union_originals(cells, originals):
    # Same OSM ID+version+geometry+tags+members can be returned with varying
    # ancillary metadata. Accept only identical TOPOLOGY CORES; retain all
    # original variants and audit the ancillary discrepancies.
    occurrences = defaultdict(list)
    per_cell = {}
    for cell in cells:
        ident = cell["id"]
        original = validated_original(originals[ident])
        counts = Counter()
        locally_seen = set()
        for row in original["elements"]:
            key = (row["type"], row["id"])
            if key in locally_seen:
                raise ValueError("Duplicate original source object in one cell")
            locally_seen.add(key)
            counts[row["type"] + "Elements"] += 1
            if row["type"] == "way":
                if parse_way(row):
                    counts["acceptedPhysicalWays"] += 1
                else:
                    counts["heldNonWalkingOrMalformedWays"] += 1
            elif row["type"] == "relation":
                if parse_relation(row):
                    counts["acceptedRouteRelationMetadata"] += 1
                else:
                    counts["heldOtherRelationMetadata"] += 1
            occurrences[key].append((ident, row))
        per_cell[ident] = dict(sorted(counts.items()))
    held = []
    auxiliary_differences = []
    safe = {}
    membership = defaultdict(set)
    for key, items in sorted(occurrences.items()):
        variants = defaultdict(list)
        for cell_id, row in items:
            variants[digest(canonical_source_json(row).encode("utf-8"))].append(
                (cell_id, row))
        if len(variants) > 1:
            all_rows = [row for items_ in variants.values() for _, row in items_]
            cores = {
                digest(canonical_source_json(_source_core(row)).encode("utf-8"))
                for row in all_rows
            }
            variants_report = [{
                "fingerprintSha256": fingerprint,
                "cellIds": sorted(cid for cid, _ in variants[fingerprint]),
                "osmVersionOriginal": variants[fingerprint][0][1].get("version"),
                "sourceUpdatedAt": variants[fingerprint][0][1].get("timestamp"),
                "sourceNodeCount": len(variants[fingerprint][0][1].get("nodes") or []),
                "sourceGeometryPointCount": len(
                    variants[fingerprint][0][1].get("geometry") or []),
            } for fingerprint in sorted(variants)]
            if len(cores) == 1:
                # Same original node IDs, coordinates, tags, version and
                # relation members. A deterministic complete row is used in
                # the DERIVED graph. Other raw variants remain in source cache.
                # This is deduplication, never OSM↔PAT linking.
                representative = variants[min(variants)][0][1]
                auxiliary_differences.append({
                    "osmType": key[0], "osmId": key[1],
                    "sourceTopologyCoreSha256": next(iter(cores)),
                    "rawVariants": variants_report,
                    "reason": "ancillary_source_metadata_drift_only",
                    "reconciliationMethod": "exact_OSM_source_topology_core",
                    "routingAllowed": False,
                })
                row = representative
            else:
                versions = {str(r.get("version")) for r in all_rows}
                node_geom = {
                    digest(canonical_source_json({
                        "nodes": r.get("nodes"), "geometry": r.get("geometry"),
                        "members": r.get("members"),
                    }).encode("utf-8")) for r in all_rows
                }
                tag_values = {canonical_source_json(r.get("tags"))
                              for r in all_rows}
                timestamps = {str(r.get("timestamp")) for r in all_rows}
                reason = ("source_version_drift" if len(versions) > 1 else
                          "source_geometry_or_members_drift"
                          if len(node_geom) > 1 else
                          "source_tag_drift" if len(tag_values) > 1 else
                          "source_timestamp_drift" if len(timestamps) > 1 else
                          "source_core_inconsistent")
                held.append({
                    "osmType": key[0], "osmId": key[1],
                    "reason": reason, "variants": variants_report,
                    "sourceConflictHeldNotReconciled": True,
                    "routingAllowed": False,
                })
                continue
        else:
            row = items[0][1]
        safe[key] = row
        if key[0] == "way" and parse_way(row):
            membership[key[1]].update(cid for cid, _ in items)
    union = {"elements": [safe[key] for key in sorted(safe)]}
    return union, membership, per_cell, held, auxiliary_differences

def _components_and_endpoints(segments):
    parent = {}
    degree = Counter()
    xy = {}
    node_to_way = defaultdict(set)

    def root(x):
        parent.setdefault(x, x)
        if parent[x] != x:
            parent[x] = root(parent[x])
        return parent[x]

    for seg in segments:
        nodes = seg["osmNodeIds"]
        coords = seg["geometry"]["coordinates"]
        way_id = int(seg["sourceIds"]["osmWay"].split("/")[1])
        if len(nodes) != len(coords):
            raise ValueError("OSM source geometry and node IDs misaligned")
        for node, point in zip(nodes, coords):
            if node in xy and xy[node] != point:
                raise ValueError("Conflicting coordinates for same source OSM node ID")
            xy[node] = point
            node_to_way[node].add(way_id)
            root(node)
        for a, b in zip(nodes, nodes[1:]):
            if a == b:
                continue
            parent[root(a)] = root(b)
            degree[a] += 1
            degree[b] += 1
    count = Counter(root(node) for node in xy)
    return {
        "observedComponentCount": len(count),
        "componentNodeSizeLargest": max(count.values(), default=0),
        "componentNodeSizesLargest10": sorted(count.values(), reverse=True)[:10],
        "observedDegreeOneTerminals": sum(v == 1 for v in degree.values()),
        "observedIsolatedNodes": sum(node not in degree for node in xy),
        "originalOSMNodeCount": len(xy),
        "crossWayOSMJunctionNodes": sum(len(w) > 1 for w in node_to_way.values()),
    }, node_to_way


def _adjacent_border(a, b):
    """Return a common cell border, not a claimed on-the-ground connection."""
    s1, w1, n1, e1 = a["bbox"]
    s2, w2, n2, e2 = b["bbox"]
    if (abs(e1-w2) < 1e-9 or abs(e2-w1) < 1e-9) and min(n1,n2)>max(s1,s2):
        return {"axis":"longitude", "value":e1 if abs(e1-w2)<1e-9 else e2,
                "from":max(s1,s2), "to":min(n1,n2)}
    if (abs(n1-s2) < 1e-9 or abs(n2-s1) < 1e-9) and min(e1,e2)>max(w1,w2):
        return {"axis":"latitude", "value":n1 if abs(n1-s2)<1e-9 else n2,
                "from":max(w1,w2), "to":min(e1,e2)}
    return None


def _boundary_network_audit(cells, segments, way_membership, conflicts):
    """Only original node-ID observations; close geometry NEVER joins nodes.

    The Overpass way geometry contains the full way, even outside the queried
    bbox. Border-near observations are therefore filtered by original vertex
    position and the exact shared border, not by arbitrary cell membership.
    """
    from import_osm_routes import haversine

    pos = {}
    by_cell = defaultdict(set)
    node_ways_by_cell = defaultdict(lambda: defaultdict(set))
    degree = Counter()
    for edge in segments:
        way = int(edge["sourceIds"]["osmWay"].split("/")[1])
        ids, points = edge["osmNodeIds"], edge["geometry"]["coordinates"]
        if len(ids) != len(points):
            raise ValueError("Node/geometry drift in cross-border audit")
        for node, point in zip(ids,points):
            if node in pos and pos[node] != point:
                raise ValueError("Same node ID has conflicting source geometry")
            pos[node] = point
            for cell in way_membership[way]:
                by_cell[cell].add(node)
                node_ways_by_cell[node][cell].add(way)
        for left, right in zip(ids, ids[1:]):
            if left != right:
                degree[left] += 1
                degree[right] += 1

    pairs = []
    for i, a in enumerate(cells):
        for b in cells[i+1:]:
            border = _adjacent_border(a,b)
            if border is None:
                continue
            ida, idb = a["id"], b["id"]
            shared_ways = sorted(
                way for way, cell_ids in way_membership.items()
                if ida in cell_ids and idb in cell_ids)
            candidate_nodes = sorted(by_cell[ida] | by_cell[idb])

            def on_border(node):
                lon, lat = pos[node]
                if border["axis"] == "longitude":
                    if not border["from"] <= lat <= border["to"]:
                        return False
                    target = [border["value"],lat]
                else:
                    if not border["from"] <= lon <= border["to"]:
                        return False
                    target = [lon,border["value"]]
                return haversine([lon,lat],target) <= 40.0

            near = [n for n in candidate_nodes if on_border(n)]
            exact_shared = [n for n in near if (
                n in by_cell[ida] and n in by_cell[idb])]
            cross_way_junctions = []
            for n in exact_shared:
                wa=node_ways_by_cell[n][ida]
                wb=node_ways_by_cell[n][idb]
                # One repeated way is not evidence of a junction between ways.
                if any(x != y for x in wa for y in wb):
                    cross_way_junctions.append(n)
            terminals = [n for n in near if degree[n] == 1]
            conflicting = sorted(x["osmId"] for x in conflicts if any(
                ida in v["cellIds"] and idb in v["cellIds"]
                for v in x["variants"]))
            pairs.append({
                "cells":[ida,idb], "commonBorder":border,
                "sharedOriginalWayIdCount":len(shared_ways),
                "sharedOriginalWayIdSamples":shared_ways[:12],
                "sharedOSMNodeIdNearBorderCount":len(exact_shared),
                "exactCrossWayOSMNodeIdNearBorderCount":len(cross_way_junctions),
                "exactCrossWayOSMNodeIdsSample":cross_way_junctions[:12],
                "degreeOneSourceNodeNearBorderReviewCount":len(terminals),
                "degreeOneSourceNodeIdsSample":terminals[:12],
                "quarantinedObjectIdCount":len(conflicting),
                "sourceBorderDistanceThresholdM":40,
                "allGeometryOnlyCandidates":True,
                "nearBorderMeansPathDiscontinuity":False,
                "nodeProximityCreatesGraphJoin":False,
                "accessOrRoutingVerified":False,
            })
    return pairs


def construct(cells, originals, info, *, previous=None):
    """Source-only aggregate graph and delta; deterministic for same sources."""
    if set(originals) != {c["id"] for c in cells} or set(info) != set(originals):
        raise ValueError("Incomplete per-cell data")
    combined, membership, per_cell, conflicts, aux = _union_originals(cells, originals)
    if len(combined["elements"]) > MAX_SOURCE_ELEMENTS:
        raise ValueError("Combined Overpass bounded pilot exceeded element limit")
    # Never substitute cell-border coordinate interpolation for source node IDs.
    at = max(x["acquiredAtUtc"] for x in info.values())
    # build_graph is already fully tested for same-node topology and ferrata
    # conservatism, so rerun it on the UNION of original complete ways.
    # The graph covers the UNION of cells; never label it with the first
    # alphabetically sorted cell's bbox (a misleading historical QA field).
    extent = [
        min(c["bbox"][0] for c in cells),
        min(c["bbox"][1] for c in cells),
        max(c["bbox"][2] for c in cells),
        max(c["bbox"][3] for c in cells),
    ]
    graph = build_graph(combined, extent, at=at, max_ways=MAX_WAYS)
    if graph["releaseChannel"] != SOURCE_CHANNEL or graph["isPublished"] is not False:
        raise ValueError("Source graph changed its G0 contract")
    graph_source_sha = digest(canonical_source_json(combined).encode("utf-8"))
    if graph["sourceSnapshotSha256"] != graph_source_sha:
        raise ValueError("Derived combined graph source SHA mismatch")
    topo, node_to_way = _components_and_endpoints(graph["segments"])
    border_pairs = _boundary_network_audit(
        cells, graph["segments"], membership, conflicts)
    # A node recorded by a *single duplicate way* in two cells is NOT
    # cross-way evidence. Require at least two distinct original way IDs.
    cross_cell_nodes = []
    for node, ways in sorted(node_to_way.items()):
        if len(ways) < 2:
            continue
        memberships = {w: membership[w] for w in ways}
        if len(set().union(*memberships.values())) < 2:
            continue
        cross_cell_nodes.append({
            "osmNodeId": node,
            "wayIds": sorted(ways),
            "observedCellIds": sorted(set().union(*memberships.values())),
            "sourceExactOSMNodeId": True, "operationalJunctionVerified": False,
        })
    way_by_id = {}
    for row in combined["elements"]:
        if row["type"] != "way" or not parse_way(row):
            continue
        ident = str(row["id"])
        way_by_id[ident] = digest(canonical_source_json(_source_core(row)).encode("utf-8"))
    held_way_ids = {str(c["osmId"]) for c in conflicts
                    if c["osmType"] == "way"}
    old_ways = ((previous or {}).get("sourceWayFingerprintSha256") or {})
    if not isinstance(old_ways, dict):
        raise ValueError("Previous manifest way fingerprints invalid")
    new_keys, old_keys = set(way_by_id), set(old_ways)
    old_geography = {
        (x["id"], tuple(x["bbox"]))
        for x in ((previous or {}).get("cacheCells") or [])
    }
    new_geography = {(c["id"],tuple(c["bbox"])) for c in cells}
    source_extent_changed = previous is not None and old_geography != new_geography
    method_changed = (previous is not None and
                      previous.get("sourceWayFingerprintMethod") !=
                      CORE_FINGERPRINT_METHOD)
    old_quarantine = {
        str(c["osmId"]) for c in
        ((previous or {}).get("quarantinedSourceObjectEvidence") or [])
        if c.get("osmType") == "way"
    }
    # Fingerprints of raw complete rows and of versioned topology cores are
    # different *algorithms*. A migration between them is not 166 OSM edits!
    # Invalidate historical delta comparisons until a consistent baseline
    # exists; still record genuine recovery from previously held source IDs.
    delta = {
        "firstRun": previous is None,
        "fingerprintSchemaMigration": method_changed,
        "sourceGeographyChanged": source_extent_changed,
        "newlyObservedWaysNotProofOfOSMCreation": True,
        "comparisonAvailable": not method_changed,
        "newlyObservedWays": None if method_changed else len(new_keys-old_keys),
        "noLongerObservedWays": None if method_changed else
            len(old_keys-(new_keys | held_way_ids)),
        "previousWaysNowQuarantined": None if method_changed else
            len(old_keys & held_way_ids),
        "quarantinedSourceWays": len(held_way_ids),
        "changedSourceWays": None if method_changed else
            sum(way_by_id[k] != old_ways[k] for k in (new_keys & old_keys)),
        "unchangedSourceWays": None if method_changed else
            sum(way_by_id[k] == old_ways[k] for k in (new_keys & old_keys)),
        "recoveredFromPriorQuarantine": len(new_keys & old_quarantine),
        "disappearanceDoesNotMeanOSMDeletion": True,
    }
    original_holders = Counter(c for holders in membership.values() for c in holders)
    counts = {
        **topo, "cellsAudited": len(cells),
        "sourceWayIdsDeduplicated": len(way_by_id),
        "rawWayAppearancesAcrossCells": sum(original_holders.values()),
        "overlapRepeatedWayAppearances": sum(len(s)-1 for s in membership.values()),
        "waysSeenInMultipleCells": sum(len(s)>1 for s in membership.values()),
        "crossCellOSMNodeEvidenceCount": len(cross_cell_nodes),
        "graphSegmentsFromUnion": len(graph["segments"]),
        "relationsObserved": len(graph["routeRelations"]),
        "relationsMissingMappedMembers": sum(
            bool(r["missingMemberWayIds"]) for r in graph["routeRelations"]),
        "relationsWithDisconnectedObservedWays": sum(
            r["topologyComponentCount"] > 1 for r in graph["routeRelations"]),
        "explicitFerrataWaySegments": graph["counts"]["ferrataSegmentsExplicit"],
        "adjacentCellBorderPairsAudited":len(border_pairs),
        "sourceNodeJunctionsNearCellBordersObserved":sum(
            p["exactCrossWayOSMNodeIdNearBorderCount"] for p in border_pairs),
        "degreeOneNodesNearCellBordersHeldForReview":sum(
            p["degreeOneSourceNodeNearBorderReviewCount"] for p in border_pairs),
        "quarantinedConflictingWays": sum(c["osmType"] == "way" for c in conflicts),
        "quarantinedConflictingRelations": sum(c["osmType"] == "relation" for c in conflicts),
        "duplicateWaysWithOnlyAuxMetadataDifferences": sum(
            c["osmType"] == "way" for c in aux),
        "duplicateRelationsWithOnlyAuxMetadataDifferences": sum(
            c["osmType"] == "relation" for c in aux),
    }
    if counts["rawWayAppearancesAcrossCells"] != (
        counts["sourceWayIdsDeduplicated"] + counts["overlapRepeatedWayAppearances"]):
        raise ValueError("Cross-cell source identity conservation failed")
    manifest = {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False,
        "sourceType": "OSM_original_Overpass_bounded_way_relation",
        "sourceLicense": "ODbL 1.0",
        "sourceAttribution": "© OpenStreetMap contributors",
        "derivedCombinedSourceSha256": graph_source_sha,
        "cacheCells": [
            {"id": cell["id"], **info[cell["id"]],
             "originalElements": per_cell[cell["id"]]}
            for cell in cells
        ],
        "sourceWayFingerprintSha256": dict(sorted(way_by_id.items())),
        "wayObservationCells": {str(k): sorted(v) for k, v in sorted(membership.items())},
        "deltaSincePriorDistinctSourceSet": delta,
        "counts": dict(sorted(counts.items())),
        "geographicSampleBbox": extent,
        "adjacentCellBorderAudits": border_pairs,
        "crossCellNodeEvidenceExamples": cross_cell_nodes[:40],
        "quarantinedSourceObjectEvidence": conflicts[:100],
        "quarantinedSourceObjectCount": len(conflicts),
        "auxiliaryOriginalMetadataDifferences": aux[:100],
        "auxiliaryOriginalMetadataDifferenceCount": len(aux),
        "sourceWayFingerprintMethod": CORE_FINGERPRINT_METHOD,
        "quality": {
            "gate": "G0", "routingAllowed": False,
            "safetyVerified": False, "traversabilityVerified": False,
            "networkCoverageComplete": False,
            "sourceNodeConnectionInternalToOSM": True,
            "externalPAT_SAT_NodeIdentityVerified": False,
            "sourceWayDisappearanceProvesDeletion": False,
            "ferrataRouteSubtype2026Verified": False,
            "allCellsSameOSMRevisionVerified": False,
            "originalObjectsInConflictHeld": bool(conflicts),
            "conflictingObjectsNotUsedForTopology": True,
            "auxiliarySourceDifferencesAudited": True,
            "sourceBoundaryDegreeOneProvesDiscontinuity": False,
            "nearbyCoordinateCreatesNewOSMNode": False,
            "publicationAllowed": False,
        },
    }
    return graph, manifest


def _write_atomic(path, contents):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".tmp")
    temp.write_bytes(contents)
    os.replace(temp, path)


def _guard_source_staging(path):
    """Never allow CLI overrides to write G0 snapshots into a public tree."""
    target = path.resolve()
    build = (ROOT / "build").resolve()
    if (target == ROOT or ROOT in target.parents) and not (
        target == build or build in target.parents
    ):
        raise ValueError("G0 cell snapshots must live in build/ or outside the repository")


def run(config, snapshot_dir, out, *, fetch_missing=False, refresh=False,
        fetcher=fetch_osm, clock=_utc_now):
    _guard_source_staging(out)
    _guard_source_staging(snapshot_dir)
    cells = load_config(config)
    original, info = collect_sources(
        cells, snapshot_dir, fetch_missing=fetch_missing, refresh=refresh,
        fetcher=fetcher, clock=clock)
    manifest_path = out / "cell-network-manifest-g0.json"
    previous = None
    if manifest_path.is_file():
        previous = json.loads(manifest_path.read_text(encoding="utf-8"))
        if previous.get("releaseChannel") != CHANNEL:
            raise ValueError("Existing output manifest is not G0")
        old_cells = {x["id"]: x["sha256"] for x in previous["cacheCells"]}
        new_cells = {c["id"]: info[c["id"]]["sha256"] for c in cells}
        if (old_cells == new_cells and
            previous.get("pipelineCodeSha256") == pipeline_digest()):
            # Exact replay: do not change audit deltas, timestamps or files.
            old_graph = json.loads((out/"combined-physical-graph-g0.json").read_text())
            if (old_graph.get("sourceSnapshotSha256") !=
                previous["derivedCombinedSourceSha256"]):
                raise ValueError("Previous aggregate graph is corrupt")
            return old_graph, previous, True
    graph, manifest = construct(cells, original, info, previous=previous)
    manifest["pipelineCodeSha256"] = pipeline_digest()
    # Stage and validate everything before modifying the current pointers.
    snapshot_blobs = {}
    for cell in cells:
        ident = cell["id"]
        path = snapshot_dir / ident / (info[ident]["sha256"] + ".json")
        data = (canonical_source_json(original[ident]) + "\n").encode("utf-8")
        if path.exists():
            if digest(path.read_bytes().rstrip(b"\n")) != info[ident]["sha256"]:
                raise ValueError("Refusing to overwrite mutated immutable snapshot")
        else:
            snapshot_blobs[path] = data
    for path, data in snapshot_blobs.items():
        _write_atomic(path, data)
    if previous:
        old_bytes = encoded(previous)
        old_sha = digest(old_bytes)
        _write_atomic(out / "history" / (old_sha + ".json"), old_bytes)
        manifest["previousManifestSha256"] = old_sha
    _write_atomic(out / "combined-physical-graph-g0.json", encoded(graph))
    _write_atomic(manifest_path, encoded(manifest))
    # Keep previously cached source cells for reproducibility when the pilot
    # grows or is later narrowed; only active cells enter the derived graph.
    all_cached_cells = {**_read_state(snapshot_dir), **info}
    _write_atomic(snapshot_dir / "current-snapshots-g0.json",
                  encoded({"releaseChannel": CHANNEL, "cells": all_cached_cells}))
    return graph, manifest, False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--snapshot-dir", type=Path)
    parser.add_argument("--fetch-missing", action="store_true",
                        help="Opt in to real Overpass for uncached cells")
    parser.add_argument("--refresh", action="store_true",
                        help="Explicitly re-fetch existing cells; no automatic cron")
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    snapshots = args.snapshot_dir or args.out / "original-snapshots"
    graph, manifest, reused = run(
        config, snapshots, args.out, fetch_missing=args.fetch_missing,
        refresh=args.refresh)
    print(json.dumps({"reusedUnchangedSnapshot": reused,
                      "counts": manifest["counts"],
                      "delta": manifest["deltaSincePriorDistinctSourceSet"],
                      "combinedSourceSha256": graph["sourceSnapshotSha256"]},
                     ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, TypeError, OverflowError) as exc:
        sys.exit(str(exc))
