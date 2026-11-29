#!/usr/bin/env python3
"""Merge bounded CAI G1 independent-site witnesses; all 533 G0 remain accounted for.

Only strict identity + street/civic + city proof yields unpublished G1
candidate evidence. Existing vetted CAI editorial G2 seeds have precedence.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

def aggregate(g0, shards, existing=None):
    rows = g0.get("organizations", [])
    if len(rows) != 533:
        raise ValueError("Must receive 533 verified G0 records")
    source_ids = {r.get("organizationId") for r in rows}
    if len(source_ids) != 533:
        raise ValueError("Duplicate G0 identities")
    observed = {}
    for shard in shards:
        if shard.get("schemaVersion") != "CAI_G1_INDEPENDENT_SITE_SHARD_V1" \
                or shard.get("publishAllowed") is not False:
            raise ValueError("Invalid G1 source shard")
        if len(shard.get("records", [])) != shard.get("sourceCount"):
            raise ValueError("Shard count mismatch")
        for row in shard["records"]:
            key = row.get("organizationId")
            if key not in source_ids or key in observed:
                raise ValueError("Unrecognized or duplicate source identity")
            observed[key] = row
    if set(observed) != source_ids:
        raise ValueError("G1 source verification lost some CAI G0 identities")
    verified = []
    for key in sorted(observed):
        row = observed[key]
        if row.get("candidateG1Evidence") is True:
            witness = row.get("evidence")
            if (not isinstance(witness, dict)
                    or witness.get("organizationId") != key
                    or witness.get("identityVerified") is not True
                    or witness.get("headOfficeConfirmed") is not True
                    or witness.get("officialSiteVerified") is not True
                    or not row.get("nameMatch")
                    or not row.get("officeStreetCivicMatch")):
                raise ValueError("G1 witness missing independent identity and exact office")
            verified.append(witness)
        elif row.get("evidence") is not None:
            raise ValueError("Unverified row smuggled a G1 witness")
    all_proofs = {x["organizationId"]: x for x in verified}
    preserved = 0
    skipped_http = 0
    for vetted in (existing or {}).get("organizations", []):
        key = vetted.get("organizationId")
        if (key not in source_ids or vetted.get("identityVerified") is not True
                or vetted.get("headOfficeConfirmed") is not True
                or vetted.get("officialSiteVerified") is not True):
            raise ValueError("Previous CAI evidence not independently identity/office verified")
        # Initial CAI run also recorded some HTTP-only witnesses; the
        # canonical G1/G2 builder correctly refused them. HTTPS is required.
        if not str(vetted.get("sourceUrl", "")).startswith("https://"):
            skipped_http += 1
            continue
        if key not in all_proofs or (vetted.get("editorial") and vetted.get("historyFactsVerified")):
            all_proofs[key] = vetted
            preserved += 1
    return {
        "evidence": {"schemaVersion": "cai-organization-editorial-evidence-v1",
                     "organizations": [all_proofs[k] for k in sorted(all_proofs)]},
        "report": {
            "schemaVersion": "CAI_G1_SITE_RECONCILIATION_V1",
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "g0Verified": 533, "independentSiteFullyVerified": len(verified),
            "vettedEditorialSeeds": len((existing or {}).get("organizations", [])),
            "previousIndependentEvidenceRetained": preserved,
            "previousHttpWitnessesNotPromoted": skipped_http,
            "totalEvidenceRecords": len(all_proofs),
            "awaitingG1Review": 533 - len(all_proofs),
            "publishAllowed": False, "seoIndexable": False,
            "quality": {
                "strictG1SourceOnly": True,
                "G2NotAutomaticallyPromoted": True,
                "preservedEveryG0Identity": True
            },
            "unverifiedQueue": [
                {"organizationId":k, "status":observed[k].get("status"),
                 "sourceWebsiteChecked":observed[k].get("sourceWebsiteChecked"),
                 "sourceWebsitesDeclaredByCAI": observed[k].get("sourceWebsitesDeclaredByCAI",0),
                 "additionalOfficialNetworkCandidate":
                    observed[k].get("additionalOfficialNetworkCandidate"),
                 "institutionalNameFound":observed[k].get("nameMatch",False),
                 "exactOfficeAndCityFound":observed[k].get("officeStreetCivicMatch",False),
                 "errorType":observed[k].get("errorType")}
                for k in sorted(source_ids) if k not in all_proofs
            ]
        }
    }

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--g0", required=True)
    p.add_argument("--shards", required=True)
    p.add_argument("--existing")
    p.add_argument("--output", default="build/cai-g1-site-aggregate")
    a=p.parse_args()
    out=Path(a.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("No public G1/G2 release from source verification")
    read=lambda path: json.loads(Path(path).read_text(encoding="utf-8"))
    paths=sorted(Path(a.shards).rglob("result.json"))
    if not paths:
        p.error("Missing CAI G1 source shards")
    report=aggregate(read(a.g0), [read(x) for x in paths],
                     read(a.existing) if a.existing else None)
    out.mkdir(parents=True, exist_ok=True)
    for name, data in report.items():
        (out/(name+".json")).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",
                                        encoding="utf-8")
    print(json.dumps({k:v for k,v in report["report"].items() if k!="unverifiedQueue"},
                     ensure_ascii=False))

if __name__=="__main__":
    main()
