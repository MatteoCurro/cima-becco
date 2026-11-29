#!/usr/bin/env python3
"""Merge CAI keyed-identity G0 shards, preserving every unresolved CAI candidate.

Every source row must be attempted exactly once. A rejected/inaccessible
record stays in review; it is never removed silently or published. Strict
crosscheck is on current directory CAI code/type/name, not historical PDF.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from collections import Counter

try:
    from scripts.audit_cai_g2_readiness_v1 import canonical_name
except ModuleNotFoundError:
    from audit_cai_g2_readiness_v1 import canonical_name


def merge(directory, shards):
    rows = directory.get("entities")
    if (directory.get("schemaVersion") != "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1"
            or not isinstance(rows, list) or not rows
            or len(rows) != directory.get("reportedResultCount")
            or directory.get("hasUnloadedPages") or directory.get("publishable") is not False):
        raise ValueError("Current directory source not fully observed")
    expected = {}
    for c in rows:
        src = c.get("sourceIds", {}).get("cai") or {}
        if src.get("tipo") != "sezione" or not isinstance(src.get("codice"), str):
            raise ValueError("Unidentified current CAI section")
        key = "cai:sezione:" + src["codice"]
        if key in expected:
            raise ValueError("Duplicate current CAI source code")
        expected[key] = c
    successes, review = {}, {}
    for normalized, audit in shards:
        if (audit.get("schemaVersion") != "CAI_CURRENT_DIRECTORY_CROSSCHECK_V1"
                or audit.get("sourceCheckedAt") != directory.get("checkedAt")
                or audit.get("currentDirectoryReportedResultCount") != len(rows)
                or audit.get("publishAllowed") is not False):
            raise ValueError("Shard source/census mismatch")
        attempted = audit.get("review", [])
        accepted = normalized.get("organizations", [])
        if (not isinstance(attempted, list) or
                len(attempted) != audit.get("sourceCount") or
                len(accepted) != audit.get("parsedCount")):
            raise ValueError("Malformed shard: lost attempted records")
        for entry in attempted:
            key = entry.get("sourceKey")
            if key not in expected or key in review:
                raise ValueError("Unknown or duplicate attempted source code: " + str(key))
            if entry.get("state") not in {"G0_identity_verified", "unverified_review"}:
                raise ValueError("Unexpected official CAI state")
            review[key] = entry
        for org in accepted:
            key = org.get("source", {}).get("sourceId")
            if key not in review or review[key]["state"] != "G0_identity_verified":
                raise ValueError("Accepted CAI identity has no keyed verification entry")
            source = expected[key]
            src = org.get("sourceIds", {}).get("cai", {})
            evidence = org.get("identityEvidence", {})
            if (src != source["sourceIds"]["cai"] or
                    canonical_name(org.get("name")) != canonical_name(source["name"]) or
                    org.get("organizationId") != "org:" + key or
                    evidence.get("crosscheck") != "same_CAI_code+same_subtype+exact_name" or
                    not evidence.get("verifiedAgainstCurrentKeyedApiAt") or
                    org.get("quality", {}).get("gate") != "G0" or
                    org.get("quality", {}).get("publishable") is not False):
                raise ValueError("G0 identity proof or fail-closed quality gate missing")
            if key in successes:
                raise ValueError("Duplicate accepted CAI identity")
            successes[key] = org
    absent = sorted(set(expected) - set(review))
    accepted_status = {k for k,v in review.items() if v["state"]=="G0_identity_verified"}
    if accepted_status != set(successes):
        raise ValueError("Verified status and accepted G0 payloads disagree")
    entities = [successes[k] for k in sorted(successes)]
    out = {"organizations": entities}
    report = {
        "schemaVersion": "CAI_ALL_533_KEYED_G0_MERGE_V1",
        "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "directorySnapshotAt": directory["checkedAt"],
        "officialCurrentResultCount": len(expected),
        "attemptedCodes": len(review), "verifiedCurrentG0": len(entities),
        "sourceReview": sum(v["state"] == "unverified_review" for v in review.values()),
        "notYetAttempted": len(absent),
        "allDirectoryCodesAttempted": not absent,
        "completeCurrentG0": not absent and len(entities) == len(expected),
        "unattemptedCodes": absent,
        "unverified": [review[k] for k in sorted(review)
                       if review[k]["state"] == "unverified_review"],
        "g1Published": 0, "g2Published": 0,
        "publishAllowed": False, "seoIndexable": False,
    }
    return out, report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--directory",required=True)
    p.add_argument("--shards-root",required=True)
    p.add_argument("--output",default="build/cai-533-current-g0")
    args=p.parse_args()
    out=Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Staging only")
    directory=json.loads(Path(args.directory).read_text(encoding="utf-8"))
    root=Path(args.shards_root)
    parts=[]
    for report_path in sorted(root.rglob("report.json")):
        normalized_path=report_path.with_name("normalized.json")
        if not normalized_path.is_file():
            raise RuntimeError("Missing normalized.json for " + str(report_path))
        normalized=json.loads(normalized_path.read_text(encoding="utf-8"))
        audit=json.loads(report_path.read_text(encoding="utf-8"))
        parts.append((normalized,audit))
    if not parts:
        raise RuntimeError("No CAI verified batch artifacts")
    normalized,report=merge(directory,parts)
    out.mkdir(parents=True,exist_ok=True)
    (out/"normalized.json").write_text(json.dumps(normalized,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    (out/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k not in {"unverified","unattemptedCodes"}},ensure_ascii=False))
    if not report["allDirectoryCodesAttempted"]:
        raise RuntimeError("Unattempted official CAI IDs: preserve previous snapshot")


if __name__=="__main__":
    main()
