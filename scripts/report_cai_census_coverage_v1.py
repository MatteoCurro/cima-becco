#!/usr/bin/env python3
"""CAI historical census vs verified identities: audit gaps without inventing rows.

2025 national aggregates are a dated benchmark, NOT evidence of any active
2026 section or subsection. Section candidates from the 2023 PDF and subsection
candidates from current official directories are separately labelled. Never
silently promote names, counts, or missing parents into published Atlas entities.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import unicodedata

BASELINE = "CAI_CENSUS_2025_REGIONAL_BASELINE_V1"
HISTORICAL = "CAI_HISTORICAL_SECTION_CODES_V1"
SUBSECTIONS = "CAI_SUBSECTION_CANDIDATES_V1"


def norm(s):
    s = unicodedata.normalize("NFKD", s.casefold())
    return re.sub(r"[^a-z0-9]+", " ", "".join(
        c for c in s if not unicodedata.combining(c))).strip()


def validate_baseline(source):
    if source.get("schemaVersion") != BASELINE or source.get("referenceYear") != 2025:
        raise ValueError("Expected official CAI 2025 census baseline")
    rows = source.get("territorialRegions", [])
    nationals = source.get("nationalSections", [])
    if len(rows) != 21 or len(nationals) != 3:
        raise ValueError("Expected 21 territorial groups and 3 national groups")
    if len({norm(v["region"]) for v in rows}) != 21:
        raise ValueError("Duplicated historical region")
    if any(type(v.get(k)) is not int or v[k] < 0 for v in rows
           for k in ("sections", "subsections")):
        raise ValueError("Invalid historical census count")
    territorial = (sum(v["sections"] for v in rows),
                   sum(v["subsections"] for v in rows))
    national = (sum(v["sections"] for v in nationals),
                sum(v["subsections"] for v in nationals))
    totals = source["totals"]
    if territorial != (521, 291) or national != (3, 17) or \
            (totals.get("sections"), totals.get("subsections")) != (524, 308):
        raise ValueError("CAI official census subtotals inconsistent")
    return rows


def audit(baseline, historical=None, subsections=None, current_verified=None):
    rows = validate_baseline(baseline)
    section_map = {norm(v["region"]): set() for v in rows}
    subsection_map = {norm(v["region"]): set() for v in rows}
    verified_map = {norm(v["region"]): set() for v in rows}
    linked_map = {norm(v["region"]): set() for v in rows}
    region_aliases = {"emilia romagna": "emilia romagna",
                      "friuli venezia giulia": "friuli venezia giulia",
                      "trentino alto adige": "trentino"}
    if historical is not None:
        if historical.get("schemaVersion") != HISTORICAL or historical.get("sourceYear") != 2023:
            raise ValueError("Unrecognized historical code evidence")
        for item in historical.get("candidates", []):
            region = norm(item.get("regionHistorical", ""))
            region = region_aliases.get(region, region)
            if region in section_map:
                section_map[region].add(item["codice"])
    if subsections is not None:
        if subsections.get("schemaVersion") != SUBSECTIONS or subsections.get("publishable") is not False:
            raise ValueError("Unrecognized/staged subsection evidence")
        for item in subsections.get("subsections", []):
            if item.get("quality", {}).get("publishable") is not False:
                raise ValueError("Discovery-only subsection must not be marked publishable")
            region = norm(item.get("regionReported", ""))
            if region in subsection_map:
                subsection_map[region].add(item["candidateId"])
                if item.get("parentOrganizationId"):
                    linked_map[region].add(item["candidateId"])
    if current_verified is not None:
        for item in current_verified.get("organizations", []):
            evidence = item.get("identityEvidence", {})
            if evidence.get("crosscheck") != "same_CAI_code+same_subtype+exact_name":
                continue
            if not evidence.get("verifiedAgainstCurrentKeyedApiAt"):
                continue
            region = norm(item.get("facts", {}).get("regionalNameReported", {}).get("value", ""))
            if region in verified_map and item.get("subtype") == "cai_section":
                verified_map[region].add(item["organizationId"])
    report = []
    for row in rows:
        region = row["region"]
        key = norm(region)
        historical_found = len(section_map[key])
        discovered_sub = len(subsection_map[key])
        report.append({
            "region": region,
            "cai2025Sections": row["sections"],
            "cai2025Subsections": row["subsections"],
            "published2023SectionCodeCandidates": historical_found,
            "officialSourceSubsectionCandidates": discovered_sub,
            "verifiedCurrentCaiSectionIdentities": len(verified_map[key]),
            "verifiedCurrentCaiParentLinks": len(linked_map[key]),
            "subsectionCandidateGapVs2025": max(0, row["subsections"] - discovered_sub),
            "nationalCompletenessVerified": False})
    return {
        "schemaVersion": "CAI_CENSUS_COVERAGE_AUDIT_V1",
        "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "baselineYear": 2025,
        "baselineUrl": baseline["sourceUrl"],
        "sourceHistoryYear": 2023,
        "totalsOfficial2025": baseline["totals"],
        "historicalSectionCandidateCount": sum(len(x) for x in section_map.values()),
        "officialSubsectionCandidateCount": sum(len(x) for x in subsection_map.values()),
        "verifiedCurrentSectionCount": sum(len(x) for x in verified_map.values()),
        "verifiedParentLinkCount": sum(len(x) for x in linked_map.values()),
        "nationalComplete": False,
        "publishAllowed": False,
        "regionalAudit": report}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline", default="scripts/cai_census_2025_regional_baseline_v1.json")
    p.add_argument("--historical")
    p.add_argument("--subsections")
    p.add_argument("--verified-sections")
    p.add_argument("--output", default="build/cai-national-2025-pilot/coverage-audit.json")
    args = p.parse_args()

    def read(path):
        return json.loads(Path(path).read_text(encoding="utf-8")) if path else None

    result = audit(read(args.baseline), read(args.historical), read(args.subsections),
                   read(args.verified_sections))
    path = Path(args.output)
    if "public" in path.parts or "dist" in path.parts:
        p.error("Coverage audit cannot be published")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "regionalAudit"},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
