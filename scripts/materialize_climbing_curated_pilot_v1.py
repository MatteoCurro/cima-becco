#!/usr/bin/env python3
"""Promote ONLY quality-gated crag.guide rows from the approved-candidate artifact.

Never copy raw sources, review candidates or admin decisions to public assets.
The result is G1/noindex; this script is NOT permission to index thin pages.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.parse import urlparse

SCHEMA = "cimabecco.climbing-curated-public.v1"
SOURCE_SCHEMA = "cimabecco.climbing-curated-source-reconciliation.staging.v1"
ALLOWED = {
    "id", "kind", "name", "parentId", "point", "sourceProvider",
    "sourceUrl", "sourceOnly", "gradeReported", "gradeSystemReported",
}
ALLOWED_POINT = {"lat", "lon", "method", "role", "coordinateSourceKey"}
PARENTS = {"site": {None}, "sector": {"site"}, "subsector": {"sector", "subsector"},
           "route": {"site", "sector", "subsector"}}


def materialize(raw: dict) -> dict:
    if raw.get("schema") != SOURCE_SCHEMA or raw.get("publicationEnabled") is not False:
        raise ValueError("Expected unpublished curated stage")
    if raw.get("approvalScope") != "CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E":
        raise ValueError("Unexpected approval scope")
    rows = raw.get("approvedCandidates")
    audit = raw.get("audit")
    if not isinstance(rows, list) or not rows or not isinstance(audit, dict):
        raise ValueError("Missing approved source or audit")
    if audit.get("approvedCandidateCount") != len(rows):
        raise ValueError("Candidate count mismatch")
    if audit.get("sameAsOsmAutomaticallyPromoted") != 0 or audit.get("sourceRowsDestroyed") != 0:
        raise ValueError("Evidence loss or inferred canonical identity")
    if audit.get("adminReviewRowsPersisted") != 0 or audit.get("publicPagesDeployed") != 0:
        raise ValueError("Unexpected source stage side effect")

    known = {}
    for row in rows:
        if not isinstance(row, dict) or not set(row).issubset(ALLOWED):
            raise ValueError("Review/private fields must not enter public manifest")
        key, kind = row.get("id"), row.get("kind")
        if not isinstance(key, str) or key in known or kind not in PARENTS:
            raise ValueError("Invalid/duplicate ID or kind")
        if not key.startswith("cragguide:"):
            raise ValueError("Cross-provider promotions must be separately verified")
        if row.get("sourceOnly") is not False or row.get("sourceProvider") != "cragguide":
            raise ValueError("Unapproved source status/provider")
        if not isinstance(row.get("name"), str) or len(row["name"].strip()) < 2:
            raise ValueError("Unverified name")
        url = row.get("sourceUrl")
        if not isinstance(url, str) or urlparse(url).hostname != "crag.guide" or not url.startswith("https://"):
            raise ValueError("Untrusted URL")
        point = row.get("point")
        if kind in {"site", "sector", "subsector"}:
            if not isinstance(point, dict) or not set(point).issubset(ALLOWED_POINT):
                raise ValueError("Unsupported position fields")
            lat, lon = point.get("lat"), point.get("lon")
            if type(lat) not in (float, int) or type(lon) not in (float, int) or not (35 <= lat <= 48 and 6 <= lon <= 20):
                raise ValueError("Invalid coordinates")
            if kind in {"sector", "subsector"} and point.get("method") == "source_parent_site_reference":
                if point.get("role") != "site_reference_not_sector" or not point.get("coordinateSourceKey"):
                    raise ValueError("Site position must not masquerade as sector position")
        elif point is not None:
            raise ValueError("Route has unverified GPS")
        known[key] = row
    for key, row in known.items():
        parent = row.get("parentId")
        parent_kind = known[parent]["kind"] if parent in known else None
        if parent_kind not in PARENTS[row["kind"]] or (row["kind"] != "site" and parent is None):
            raise ValueError("Unverified parent relationship: " + key)
        if row["kind"] == "site" and parent is not None:
            raise ValueError("Site must have no parent")
        if row.get("point", {}).get("method") == "source_parent_site_reference":
            ref = row["point"]["coordinateSourceKey"]
            site = known.get(ref)
            if not site or site["kind"] != "site" or site["point"]["lat"] != row["point"]["lat"] or site["point"]["lon"] != row["point"]["lon"]:
                raise ValueError("Invalid inherited reference GPS")
            ancestor = parent
            seen = set()
            while ancestor and ancestor not in seen and ancestor != ref:
                seen.add(ancestor)
                ancestor = known[ancestor]["parentId"]
            if ancestor != ref:
                raise ValueError("Site reference is not an ancestor")
    kinds = Counter(r["kind"] for r in rows)
    if not kinds["site"] or not kinds["route"]:
        raise ValueError("Incomplete hierarchy")
    return {
        "schema": SCHEMA,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceSnapshotSha256": raw.get("sourceIndexSha256"),
        "qualityGate": "G1",
        "publicationEnabled": True,
        "seoIndexable": False,
        "individualSeoPagesEnabled": False,
        "sourceAttribution": {"name": "crag.guide", "url": "https://crag.guide/"},
        "counts": dict(sorted(kinds.items())),
        "heldForPrivateReviewCount": audit.get("requiresPrivateReviewCount"),
        "records": sorted(rows, key=lambda row: ({"site": 0, "sector": 1, "subsector": 2, "route": 3}[row["kind"]], row["id"])),
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--stage", type=Path, required=True)
    ap.add_argument("--output", type=Path, required=True)
    args = ap.parse_args()
    if "public" not in args.output.parts or "atlas" not in args.output.parts:
        ap.error("Output must be the dedicated public atlas allowlist")
    raw = json.loads(args.stage.read_text(encoding="utf-8"))
    curated = materialize(raw)
    # Stable manifests are essential for repeated Actions. Preserve the prior
    # timestamp ONLY when the entire public allowlist is byte-equivalent apart
    # from its generation time. A changed source creates a new release.
    if args.output.exists():
        previous = json.loads(args.output.read_text(encoding="utf-8"))
        comparable = lambda data: {k:v for k,v in data.items() if k != "generatedAt"}
        if comparable(previous) == comparable(curated) and isinstance(previous.get("generatedAt"), str):
            curated["generatedAt"] = previous["generatedAt"]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(curated, ensure_ascii=False, indent=2, sort_keys=True)+"\n", encoding="utf-8")
    tmp.replace(args.output)
    print("CURATED_G1_ONLY", curated["counts"], "heldForPrivateReview", curated["heldForPrivateReviewCount"])


if __name__ == "__main__":
    main()
