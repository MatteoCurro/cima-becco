#!/usr/bin/env python3
"""CAI national G0 -> G1/G2 handoff: quality audit and documented review queue.

Uses the existing, independently reconciled 533-identity G0 artifact and the
canonical G1/G2 builder. This command NEVER writes a public catalog.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.parse import urlparse

LIVE_G2_IDS = frozenset({
    "org:cai:sezione:9220008",  # Padova
    "org:cai:sezione:9220021",  # Mestre
    "org:cai:sezione:9220004",  # Vicenza
})

def validate_handoff(g0, g0_report, staged, expected_count=533, required_g2=LIVE_G2_IDS):
    """Fail closed on incomplete G0, lost records, duplicate IDs or false G2."""
    if (g0_report.get("schemaVersion") != "CAI_ALL_533_KEYED_G0_MERGE_V1"
            or g0_report.get("completeCurrentG0") is not True
            or g0_report.get("officialCurrentResultCount") != expected_count
            or g0_report.get("attemptedCodes") != expected_count
            or g0_report.get("verifiedCurrentG0") != expected_count
            or g0_report.get("sourceReview") != 0
            or g0_report.get("notYetAttempted") != 0
            or g0_report.get("publishAllowed") is not False):
        raise ValueError("Full 533-identity G0 audit has not passed")
    originals = g0.get("organizations")
    if not isinstance(originals, list) or len(originals) != expected_count:
        raise ValueError("Incomplete national G0 normalized dataset")
    by_id = {}
    for rec in originals:
        uid = rec.get("organizationId")
        ids = rec.get("sourceIds", {}).get("cai", {})
        quality = rec.get("quality", {})
        proof = rec.get("identityEvidence", {})
        if (not isinstance(uid, str) or uid in by_id
                or uid != rec.get("id")
                or ids.get("tipo") != "sezione"
                or uid != "org:cai:sezione:" + str(ids.get("codice"))
                or quality.get("gate") != "G0"
                or quality.get("publishable") is not False
                or proof.get("crosscheck") != "same_CAI_code+same_subtype+exact_name"
                or not proof.get("verifiedAgainstCurrentKeyedApiAt")):
            raise ValueError("One original G0 identity is unsupported or duplicated")
        by_id[uid] = rec
    if (staged.get("schemaVersion") != "cai-organizations-g1-g2-v1"
            or staged.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
            or staged.get("isPublished") is not False):
        raise ValueError("Only an unpublished canonical staging release can be audited")
    entities = staged.get("entities")
    held = staged.get("heldEntities")
    if not isinstance(entities, list) or not isinstance(held, list):
        raise ValueError("Missing staging/review partitions")
    accounted = set()
    g1, g2 = [], []
    for org in entities:
        uid = org.get("organizationId")
        if uid not in by_id or uid in accounted:
            raise ValueError("Stage includes an unknown or duplicate identity")
        accounted.add(uid)
        if org.get("sourceIds", {}).get("cai") != by_id[uid]["sourceIds"]["cai"]:
            raise ValueError("Identity code changed on promotion")
        quality = org.get("quality", {})
        if quality.get("publishable") is not True or not org.get("verifiedHomepage"):
            raise ValueError("Unverified organization wrongly promoted")
        if quality.get("gate") == "G2":
            if (quality.get("seoIndexable") is not True
                    or quality.get("sourceEditorialVerified") is not True
                    or len(str(org.get("description") or "").strip()) < 150
                    or not org.get("textSources")):
                raise ValueError("G2 requires original editorial work and source evidence")
            g2.append(uid)
        elif quality.get("gate") == "G1":
            if quality.get("seoIndexable") is not False:
                raise ValueError("G1 must remain noindex")
            g1.append(uid)
        else:
            raise ValueError("No automatic G0/G3 promotion")
    for row in held:
        uid = row.get("organizationId")
        if uid not in by_id or uid in accounted or not row.get("reason"):
            raise ValueError("Invalid, duplicate or unexplained held identity")
        accounted.add(uid)
    if len(accounted) != expected_count:
        raise ValueError("Some verified G0 identities vanished from the handoff")
    if not set(required_g2).issubset(set(g2)):
        raise ValueError("One of the previously released G2 pilots regressed")
    queue = []
    for item in sorted(held, key=lambda x: x["organizationId"]):
        rec = by_id[item["organizationId"]]
        # Preserve CAI-declared HTTP and HTTPS site candidates verbatim.
        # A CAI-listed URL is NOT independently verified or safe to promote.
        def candidate_site(entry):
            if not isinstance(entry, dict) or not isinstance(entry.get("url"), str):
                return False
            parsed = urlparse(entry["url"])
            return (parsed.scheme in {"http", "https"} and bool(parsed.hostname)
                    and parsed.username is None and parsed.password is None)
        sites = sorted({w["url"] for w in rec.get("websites", []) if candidate_site(w)})
        queue.append({
            "organizationId": rec["organizationId"],
            "name": rec.get("name"),
            "regionReported": (rec.get("facts", {}).get("regionalNameReported") or {}).get("value"),
            "officialCAISourceUrl": rec.get("source", {}).get("url"),
            "websiteCandidatesUnverified": sites,
            "reviewReason": item["reason"],
            "nextGate": "independent_section_site_and_office_crosscheck",
            "afterG1": "original_specific_G2_editorial_and_verified_sources",
            "indexable": False,
        })
    queue.sort(key=lambda x: (not bool(x["websiteCandidatesUnverified"]),
                              str(x["regionReported"] or ""), str(x["name"] or "")))
    return {
        "schemaVersion": "CAI_NATIONAL_G2_HANDOFF_V1",
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sourceG0SnapshotAt": g0_report.get("directorySnapshotAt"),
        "verifiedG0": expected_count,
        "stagedG1": len(g1),
        "stagedG2": len(g2),
        "alreadyPublishedG2PilotIds": sorted(required_g2),
        "heldForEvidence": len(queue),
        "withDeclaredSiteCandidates": sum(bool(x["websiteCandidatesUnverified"]) for x in queue),
        "unpublished": True,
        "seoPublicationAuthorized": False,
        "queue": queue,
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--g0", required=True)
    p.add_argument("--report", required=True)
    p.add_argument("--staging", required=True)
    p.add_argument("--output", default="build/cai-national-g2-handoff/review-queue.json")
    args = p.parse_args()
    output = Path(args.output)
    if "public" in output.parts or "dist" in output.parts:
        p.error("G2 audit and queue must stay outside public/ and dist/")
    read = lambda path: json.loads(Path(path).read_text(encoding="utf-8"))
    report = validate_handoff(read(args.g0), read(args.report), read(args.staging))
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "queue"}, ensure_ascii=False))

if __name__ == "__main__":
    main()
