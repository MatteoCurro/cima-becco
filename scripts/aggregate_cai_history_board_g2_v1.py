#!/usr/bin/env python3
"""Audit every current CAI G1 dossier against independently fetched G2 evidence."""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

try:
    from scripts.enrich_cai_history_board_g2_v1 import site_scope
except ModuleNotFoundError:
    from enrich_cai_history_board_g2_v1 import site_scope

SHARD = "CAI_G2_OFFICIAL_HISTORY_BOARD_SHARD_V1"


def reconcile(release, shards):
    entities = release.get("entities")
    if (release.get("isPublished") is not True
            or release.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
            or not isinstance(entities, list)):
        raise ValueError("Official currently published CAI dossier release required")
    g1 = {e["organizationId"]: e for e in entities if e.get("quality", {}).get("gate") == "G1"}
    g2 = [e for e in entities if e.get("quality", {}).get("gate") == "G2"]
    if len(g1) < 101 or len(g2) < 3:
        raise ValueError("Previously published CAI G1/G2 baseline regressed")
    coverage = {}
    for shard in shards:
        if (shard.get("schemaVersion") != SHARD or shard.get("publishAllowed") is not False
                or shard.get("reviewOnly") is not True
                or shard.get("sourceCount") != len(shard.get("records", []))):
            raise ValueError("Invalid history/board source shard")
        for row in shard["records"]:
            oid = row.get("organizationId")
            if oid not in g1 or oid in coverage:
                raise ValueError("Unknown or duplicate CAI G2 candidate identity")
            coverage[oid] = row
    if set(coverage) != set(g1):
        raise ValueError("G2 survey missed verified published G1 identities")
    valid = {}
    decisions = []
    for oid in sorted(g1):
        row, entity = coverage[oid], g1[oid]
        evidence = row.get("evidence")
        if evidence is not None:
            homepage = entity.get("verifiedHomepage", {}).get("url")
            editorial = evidence.get("editorial", {})
            officeyear = entity.get("facts", {}).get("foundationYearReported", {}).get("value")
            urls = [evidence.get("sourceUrl"), editorial.get("sourceUrl")] + [
                b.get("sourceUrl") for b in evidence.get("boardLinks", [])
            ]
            if (row.get("status") != "source_verified_g2_editorial_candidate"
                    or evidence.get("organizationId") != oid
                    or evidence.get("identityName") != entity.get("name")
                    or evidence.get("headOfficeConfirmed") is not True
                    or evidence.get("identityVerified") is not True
                    or evidence.get("officialSiteVerified") is not True
                    or evidence.get("historyFactsVerified") is not True
                    or row.get("foundingYearIndependentlyMatched") != officeyear
                    or not isinstance(officeyear, int)
                    or not editorial.get("authoredOriginal")
                    or not isinstance(editorial.get("description"), str)
                    or len(editorial["description"].strip()) < 280
                    or len(evidence.get("boardLinks", [])) < 2
                    or any(not site_scope(homepage, url) for url in urls)
                    or evidence.get("media") or evidence.get("relations")
                    or evidence.get("boardItems") or evidence.get("courseListings")
                    or evidence.get("organizationEvents")):
                raise ValueError("Unverified G2 narrative, source or cross-section relation")
            valid[oid] = evidence
        decisions.append({"organizationId": oid, "outcome": row.get("status"),
                          "historyUrl": row.get("historyUrl"),
                          "boardCount": row.get("boardCount", 0),
                          "g2Promotable": oid in valid})
    return {
        "evidence": {
            "schemaVersion": "CAI_G2_OFFICIAL_HISTORY_EDITORIAL_EVIDENCE_V1",
            "organizations": [valid[k] for k in sorted(valid)]
        },
        "report": {
            "schemaVersion": "CAI_G2_OFFICIAL_HISTORY_BOARD_AUDIT_V1",
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "publishedSourceCount": len(entities),
            "g1Crawled": len(g1),
            "previousG2Preserved": len(g2),
            "sourceVerifiedG2Candidates": len(valid),
            "remainingG1Review": len(g1)-len(valid),
            "g0StillHeldOutsidePublic": (release.get("releaseAudit") or {}).get("g0HeldOutsidePublic"),
            "published": False, "seoPublicationAuthorized": False,
            "decisions": decisions
        },
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--release",required=True)
    p.add_argument("--shards",required=True)
    p.add_argument("--output",default="build/cai-g2-audit")
    args=p.parse_args()
    out=Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("G2 source evidence is review-only")
    read=lambda path:json.loads(Path(path).read_text(encoding="utf-8"))
    files=sorted(Path(args.shards).rglob("result.json"))
    if not files:
        p.error("Missing source shard evidence")
    reports=reconcile(read(args.release),[read(f) for f in files])
    out.mkdir(parents=True,exist_ok=True)
    for name,report in reports.items():
        (out/(name+".json")).write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",
                                        encoding="utf-8")
    print(json.dumps({k:v for k,v in reports["report"].items() if k!="decisions"},ensure_ascii=False))

if __name__ == "__main__":
    main()
