#!/usr/bin/env python3
"""Reconcile CAI codes printed in the *current public directory* against current CAI keyed JSON.

Source: publicly rendered CAI /sezione?codice=... (no code guessing).
Identity G0 only; the official parent, head office and map need separate
evidence and G1/G2 review. A partial directory is allowed as a bounded batch,
but never mislabeled as a complete national census.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import time

try:
    from scripts.discover_cai_public_directory_v1 import DIRECTORY, exact_cai_code
    from scripts.import_cai_organizations_v1 import fetch, endpoint_url, key_for, normalize, digest
except ModuleNotFoundError:
    from discover_cai_public_directory_v1 import DIRECTORY, exact_cai_code
    from import_cai_organizations_v1 import fetch, endpoint_url, key_for, normalize, digest


def select_candidates(doc, *, code=None, offset=0, limit=10):
    if (doc.get("schemaVersion") != "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1"
            or doc.get("source", {}).get("url") != DIRECTORY
            or doc.get("source", {}).get("method") not in {
                "official_html", "official_public_browser_dom"}
            or doc.get("publishable") is not False
            or doc.get("identityCoverageVerified") is not False
            or not doc.get("quality", {}).get("sourceAccessibleWithCards")
            or doc.get("quality", {}).get("collisions")):
        raise ValueError("Official public directory source/gate not verified")
    entries = doc.get("entities")
    if not isinstance(entries, list) or not entries:
        raise ValueError("Current CAI directory must have at least one card")
    normalized, missing, duplicate = [], [], set()
    keys = set()
    for row in entries:
        source_id = row.get("sourceIds", {}).get("cai")
        if not source_id:
            missing.append(row.get("candidateId"))
            continue
        if source_id.get("tipo") not in {"sezione", "sottosezione"}:
            raise ValueError("Unexpected official type")
        source_key = key_for(source_id["tipo"], source_id.get("codice"))
        declared = exact_cai_code(row.get("detailUrl"))
        if declared != source_id:
            raise ValueError("CAI code and published detail URL disagree")
        if ((source_id["tipo"] == "sezione") !=
                (row.get("subtypeCandidate") == "cai_section")):
            raise ValueError("Type differs between official heading and detail URL")
        if not isinstance(row.get("name"), str) or not row["name"].strip():
            raise ValueError("Blank institutional title")
        if row.get("quality", {}).get("publishable") is not False:
            raise ValueError("Candidate incorrectly prepublished")
        if source_key in keys:
            duplicate.add(source_key)
            continue
        keys.add(source_key)
        normalized.append(row)
    if duplicate:
        raise ValueError("Multiple directory cards with the same official ID: "
                         + ",".join(sorted(duplicate)[:10]))
    normalized.sort(key=lambda e: (e["sourceIds"]["cai"]["tipo"],
                                   e["sourceIds"]["cai"]["codice"]))
    if code is not None:
        chosen = [e for e in normalized if e["sourceIds"]["cai"]["codice"] == code]
        if len(chosen) != 1:
            raise ValueError("Requested code was not printed in current source")
        return chosen, missing
    if not 0 <= offset < len(normalized) or not 1 <= limit <= 25:
        raise ValueError("Invalid bounded source window")
    return normalized[offset:offset + limit], missing


def crosscheck(row, payload, at):
    src = row["sourceIds"]["cai"]
    source_key = key_for(src["tipo"], src["codice"])
    detail = row["detailUrl"]
    seed = {"sourceKey": source_key, "tipo": src["tipo"], "codice": src["codice"],
            "expectedName": row["name"], "evidenceUrl": detail}
    record, _ = normalize(seed, payload, at)
    record["identityEvidence"] = {
        "sourceCodeFrom": "current_CAI_public_directory",
        "directorySourceUrl": detail,
        "directoryCheckedAt": row["checkedAt"],
        "verifiedAgainstCurrentKeyedApiAt": at,
        "crosscheck": "same_CAI_code+same_subtype+exact_name"
    }
    # The directory office is a second observation, not automatically equal
    # to the legal office in the keyed API (and neither is a geolocation).
    record["directoryOfficeObservation"] = {
        "addressReported": row["headOffice"]["addressReported"],
        "geo": row["headOffice"].get("geo"),
        "sourceUrl": DIRECTORY,
        "checkedAt": row["checkedAt"],
        "status": "requires_exact_office_crosscheck"
    }
    return record


def run(doc, *, code=None, offset=0, limit=10, delay=1.25):
    chosen, missing = select_candidates(doc, code=code, offset=offset, limit=limit)
    records, review = [], []
    for idx, candidate in enumerate(chosen):
        src = candidate["sourceIds"]["cai"]
        key = key_for(src["tipo"], src["codice"])
        try:
            body, _ = fetch(endpoint_url(src["tipo"], src["codice"]), retries=1, timeout=18)
            payload = json.loads(body.decode("utf-8-sig"))
            checked = datetime.now(timezone.utc).isoformat(timespec="seconds")
            records.append(crosscheck(candidate, payload, checked))
            review.append({"sourceKey": key, "state": "G0_identity_verified",
                           "checkedAt": checked})
        except (ValueError, RuntimeError, TypeError, KeyError, UnicodeError,
                json.JSONDecodeError) as exc:
            review.append({"sourceKey": key, "state": "unverified_review",
                           "type": type(exc).__name__, "reason": str(exc)[:200]})
        if idx + 1 < len(chosen) and delay > 0:
            time.sleep(delay)
    record_ids = [x["organizationId"] for x in records]
    result = {"schemaVersion": "CAI_CURRENT_DIRECTORY_CROSSCHECK_V1",
              "sourceCheckedAt": doc["checkedAt"],
              "currentDirectoryReportedResultCount": doc.get("reportedResultCount"),
              "directoryPageCards": doc.get("parsedCandidateCount"),
              "directoryHasUnloadedPages": doc.get("hasUnloadedPages"),
              "nationalCurrentCoverageVerified": False,
              "subsectionsCoverageVerified": False,
              "publishAllowed": False,
              "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "sourceCount": len(chosen), "parsedCount": len(records),
              "verifiedCurrentKeyedIdentityCount": len(records),
              "unverified": len(chosen) - len(records),
              "directoryCandidatesWithoutExplicitCode": len(missing),
              "review": review,
              "identityDigest": digest(sorted(record_ids))}
    return {"organizations": records}, result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--directory", required=True)
    ap.add_argument("--code", help="Must be explicitly published in source directory")
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--limit", type=int, default=10)
    ap.add_argument("--delay", type=float, default=1.25)
    ap.add_argument("--output", default="build/cai-public-directory-v1/verified-g0")
    args = ap.parse_args()
    if not 0 <= args.delay <= 10:
        ap.error("Invalid delay")
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        ap.error("Never publish staged current CAI G0 records")
    directory = json.loads(Path(args.directory).read_text(encoding="utf-8"))
    records, report = run(directory, code=args.code, offset=args.offset,
                          limit=args.limit, delay=args.delay)
    out.mkdir(parents=True, exist_ok=True)
    (out / "normalized.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "review"},
                     ensure_ascii=False))
    if report["parsedCount"] == 0:
        raise RuntimeError("No official CAI current identity confirmed: do not overwrite snapshot")


if __name__ == "__main__":
    main()
