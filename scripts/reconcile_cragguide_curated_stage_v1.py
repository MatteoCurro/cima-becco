#!/usr/bin/env python3
"""Reconcile real crag.guide hierarchy with G0 OSM evidence and curated gate.

Fail-closed stage: public-candidate allowlist is NOT a deployed publication.
No raw candidate/review names, notes or source facts ever go to public/.
Drafts can only be sent by a later authenticated server-side ingestion service.
"""
from __future__ import annotations

import argparse
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path

from scripts.climbing_curated_publication_gate_v1 import (
    curated_publication_gate, valid_geo,
)
from scripts.import_cragguide_hierarchy_v1 import SCHEMA as SOURCE_SCHEMA

SCHEMA = "cimabecco.climbing-curated-source-reconciliation.staging.v1"
OSM_SCHEMA = "cimabecco.external-crag-to-original-osm-crag-crosswalk.g0.v1"


def stage(source: dict, osm: dict | None = None) -> dict:
    if source.get("schema") != SOURCE_SCHEMA:
        raise ValueError("Invalid source hierarchy snapshot schema")
    if source.get("status") != "source_only_snapshot_complete":
        raise ValueError("No partial snapshot may be used for a curated gate")
    records = source.get("records")
    if not isinstance(records, dict) or not records:
        raise ValueError("Source snapshot contains no observations")
    if osm is not None and (osm.get("schema") != OSM_SCHEMA or
                            osm.get("quality", {}).get("automaticallyVerifiedSameAs") != 0):
        raise ValueError("Unexpected OSM crosswalk semantics")
    osm_matches = {m["externalSourceId"]:m for m in osm.get("matches", [])} if osm else {}

    # A sector with no GPS can be displayed *at the known site reference*,
    # NOT as a precise sector marker. This is a typed location relationship,
    # not a new coordinate reported by the external source.
    candidates = []
    evidence_stats = Counter()
    for source_key, raw in sorted(records.items()):
        if source_key != raw.get("sourceKey"):
            raise ValueError("Source key mismatch; invalid snapshot")
        candidate = deepcopy(raw)
        kind = candidate.get("kind")
        if kind in {"sector", "subsector"} and (
            candidate.get("latitude") is None or candidate.get("longitude") is None
        ):
            parent = candidate.get("parentSourceKey")
            seen = set()
            reference = None
            while parent and parent not in seen:
                seen.add(parent)
                ancestor = records.get(parent)
                if not ancestor:
                    break
                if ancestor.get("kind") == "site" and valid_geo(
                        ancestor.get("latitude"), ancestor.get("longitude"),
                        ancestor.get("coordinateMethod")):
                    reference = ancestor
                    break
                parent = ancestor.get("parentSourceKey")
            if reference and reference.get("coordinateMethod") == "source_site_coordinates":
                candidate["latitude"] = reference["latitude"]
                candidate["longitude"] = reference["longitude"]
                candidate["coordinateMethod"] = "source_parent_site_reference"
                candidate["coordinateSourceKey"] = reference["sourceKey"]
                candidate["pointRole"] = "site_reference_not_sector"
                evidence_stats["sectorsUsingLabelledSiteReference"] += 1
            else:
                evidence_stats["sectorsWithoutPosition"] += 1
        if kind == "site":
            osm_match = osm_matches.get(source_key)
            if osm_match:
                decision = osm_match.get("decision")
                evidence_stats["osmDecision:" + str(decision)] += 1
                if decision == "exact_osm_crag_name_and_coordinates_review":
                    # Preserve the suggestion only in in-memory evidence;
                    # sameAs remains UNVERIFIED pending explicit QA.
                    candidate["crossProviderCandidate"] = osm_match.get("osmMatch")
                    candidate["sameAsOsmVerified"] = False
                    evidence_stats["osmExactNameGeoReviewCandidates"] += 1
        candidates.append(candidate)
    result = curated_publication_gate(candidates)
    record_kinds = Counter(r.get("kind") for r in records.values())
    audit = {
        "inputRecords": len(records),
        "inputByKind": dict(sorted(record_kinds.items())),
        "approvedCandidateCount": result.summary["approved"],
        "approvedCandidateByKind": result.summary["approvedByKind"],
        "requiresPrivateReviewCount": result.summary["review"],
        "reviewReasonCounts": result.summary["reviewReasonCounts"],
        "sourceIssuesObserved": len(source.get("issues", [])),
        "sourceIssueReasons": dict(sorted(Counter(
            i.get("reason") for i in source.get("issues", [])).items())),
        "sourcePositionEvidence": dict(sorted(evidence_stats.items())),
        "sourceRowsDestroyed": 0,
        "sameAsOsmAutomaticallyPromoted": 0,
        "adminReviewRowsPersisted": 0,
        "publicPagesDeployed": 0,
    }
    return {
        "schema": SCHEMA,
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sourceIndexSha256": source["indexSha256"],
        "sourceShard": source["shard"],
        "sourceShards": source["shards"],
        "sourcePages": len(source["pages"]),
        "approvalScope": "CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E",
        "publicationEnabled": False,
        "seoIndexable": False,
        # All records here are allowlisted safe fields, no draft/review payload.
        "approvedCandidates": list(result.public),
        "audit": audit,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--osm-crosswalk", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if "public" in args.output.parts or "dist" in args.output.parts:
        parser.error("Do not write pre-publication candidates to GitHub Pages assets")
    source = json.loads(args.source.read_text(encoding="utf-8"))
    osm = (json.loads(args.osm_crosswalk.read_text(encoding="utf-8"))
           if args.osm_crosswalk else None)
    output = stage(source, osm)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix(args.output.suffix + ".tmp")
    tmp.write_text(json.dumps(output, ensure_ascii=False, indent=2, sort_keys=True)+"\n",
                   encoding="utf-8")
    tmp.replace(args.output)
    print(json.dumps(output["audit"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
