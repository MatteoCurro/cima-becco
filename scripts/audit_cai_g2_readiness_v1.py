#!/usr/bin/env python3
"""National CAI G0→G2 readiness; statistics never promote source candidates.

Input is the 533-card *current* public CAI directory, plus independently
checked CAI keyed G0 batches and explicitly approved editorial evidence.
No invented historic facts, site relationships, coordinates or SEO flags.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import unicodedata


def canonical_name(s):
    value = unicodedata.normalize("NFKD", (s or "").casefold())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "", value)


def audit(directory, g0_batches=(), editorial=None, release=None):
    records = directory.get("entities")
    declared = directory.get("reportedResultCount")
    if (directory.get("schemaVersion") != "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1"
            or directory.get("publishable") is not False or
            not isinstance(records, list) or not records):
        raise ValueError("Must use staged CAI national directory candidates")
    if declared != len(records) or directory.get("hasUnloadedPages"):
        raise ValueError("Incomplete public CAI directory; do not publish audit")
    by_code = {}
    for record in records:
        src = record.get("sourceIds", {}).get("cai") or {}
        if (src.get("tipo") != "sezione" or
                not re.fullmatch(r"\\d{4,15}", str(src.get("codice", "")))):
            raise ValueError("Current source ID missing or unexpected subtype")
        code = str(src["codice"])
        if code in by_code:
            raise ValueError("Duplicate official CAI section code")
        by_code[code] = record

    verified, conflicting = {}, []
    for group in g0_batches:
        for org in group.get("organizations", []):
            src = org.get("sourceIds", {}).get("cai") or {}
            code = str(src.get("codice", ""))
            candidate = by_code.get(code)
            if (not candidate or src.get("tipo") != "sezione" or
                    canonical_name(org.get("name")) != canonical_name(candidate["name"]) or
                    org.get("id") != "org:cai:sezione:" + code or
                    org.get("organizationId") != org.get("id") or
                    org.get("identityEvidence", {}).get("crosscheck") !=
                    "same_CAI_code+same_subtype+exact_name" or
                    not org.get("identityEvidence", {}).get(
                        "verifiedAgainstCurrentKeyedApiAt")):
                conflicting.append(code or "missing_code")
                continue
            if code in verified:
                # Same code in independent batches needs reconciliation instead
                # of silently overwriting newer or older observations.
                conflicting.append(code)
                continue
            verified[code] = org
    if conflicting:
        raise ValueError("G0 current identity conflicts: " +
                         ",".join(sorted(set(conflicting))[:10]))
    editorial_refs = {}
    if editorial is not None:
        for e in editorial.get("organizations", []):
            key = e.get("organizationId")
            if key in editorial_refs:
                raise ValueError("Duplicate editorial organization")
            editorial_refs[key] = e
    g2 = {}
    if release is not None:
        if release.get("isPublished") is not False:
            raise ValueError("Expected non-public QA staging release")
        for org in release.get("entities", []):
            if (org.get("quality", {}).get("gate") == "G2" and
                    org.get("quality", {}).get("sourceEditorialVerified") is True and
                    org.get("quality", {}).get("seoIndexable") is True and
                    org.get("description") and org.get("textSources")):
                code = str(org.get("sourceIds", {}).get("cai", {}).get("codice", ""))
                candidate = by_code.get(code)
                if candidate and canonical_name(org.get("name")) == canonical_name(candidate["name"]):
                    g2[code] = org
    totals = Counter()
    queue = []
    for code, card in sorted(by_code.items()):
        org = verified.get(code)
        totals["directoryCards"] += 1
        totals["sourceCodes"] += bool(card["sourceIds"]["cai"])
        totals["sourceAddressCount"] += bool(card.get("headOffice", {}).get("addressReported"))
        totals["sourceEmailContacts"] += len(card.get("contactsReported", []))
        totals["sourceOfficeCoordinates"] += bool(card.get("headOffice", {}).get("geo"))
        missing = []
        if org is None:
            missing.append("current_keyed_identity")
        else:
            totals["currentKeyedIdentities"] += 1
            totals["withCurrentKeyedHeadOffice"] += bool(
                org.get("headOffice", {}).get("addressLines"))
            totals["withCurrentKeyedRegion"] += bool(
                org.get("facts", {}).get("regionalNameReported"))
            totals["withCurrentKeyedFoundationYear"] += bool(
                org.get("facts", {}).get("foundationYearReported"))
            totals["withCurrentKeyedTelephone"] += any(
                x.get("type") == "telefono" for x in org.get("contacts", []))
            totals["withCurrentKeyedWebsite"] += bool(org.get("websites"))
            if not org.get("headOffice", {}).get("addressLines"):
                missing.append("head_office")
            if not org.get("websites"):
                missing.append("verified_section_website")
            if not org.get("facts", {}).get("foundationYearReported"):
                missing.append("documented_foundation_year")
        org_id = "org:cai:sezione:" + code
        e = editorial_refs.get(org_id)
        totals["editorialEvidenceSeeds"] += bool(e)
        if not e:
            missing.append("original_editorial_from_official_sources")
        if not e or not e.get("headOfficeConfirmed"):
            missing.append("independent_office_corroboration")
        if not e or not e.get("boardLinks"):
            missing.append("official_news_courses_or_activities_links")
        if code in g2:
            totals["vettedStagedG2"] += 1
            stage = "G2_staged"
        elif org is not None:
            stage = "G0_keyed_verified"
        else:
            stage = "directory_discovery"
        queue.append({"sourceCode": code, "name": card["name"],
                      "stage": stage, "needs": missing,
                      "g2CandidateWithoutFurtherResearch": False})
    return {
        "schemaVersion": "CAI_G2_READINESS_AUDIT_V1",
        "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "directorySource": directory["source"]["url"],
        "directorySnapshotAt": directory["checkedAt"],
        "nationalCurrentDirectoryComplete": True,
        "publicationAuthorized": False,
        "counts": dict(totals),
        "remainingIdentitiesToCheck": len(records) - len(verified),
        "remainingG2ToProve": len(records) - len(g2),
        "sourceOnlyG2PromotionForbidden": True,
        "workQueue": queue,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--directory", required=True)
    p.add_argument("--g0", action="append", default=[],
                   help="One or more normalized.json keyed G0 batch files")
    p.add_argument("--editorial", help="Vetted editorial evidence manifest")
    p.add_argument("--g2", help="Already vetted, unpublished G2 QA release")
    p.add_argument("--output", default="build/cai-g2-readiness/report.json")
    args = p.parse_args()
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Do not publish readiness audit or G0 candidates")
    data = json.loads(Path(args.directory).read_text(encoding="utf-8"))
    g0_batches = [json.loads(Path(path).read_text(encoding="utf-8")) for path in args.g0]
    editorial = json.loads(Path(args.editorial).read_text(encoding="utf-8")) if args.editorial else None
    release = json.loads(Path(args.g2).read_text(encoding="utf-8")) if args.g2 else None
    report = audit(data, g0_batches, editorial, release)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({
        "counts": report["counts"],
        "remainingIdentitiesToCheck": report["remainingIdentitiesToCheck"],
        "remainingG2ToProve": report["remainingG2ToProve"],
        "publicationAuthorized": report["publicationAuthorized"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
