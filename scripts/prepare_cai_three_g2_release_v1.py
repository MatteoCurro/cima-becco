#!/usr/bin/env python3
"""Prepare only the three *already verified* CAI G2 records for a QA release.

Read source and editorial data from the official keyed importer, never from
hand-written production JSON. This is a separate, reviewable pilot: it does
not enable the 533-candidate national catalog or unresolved subsections.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import re

EXPECTED = {
    "org:cai:sezione:9220008": ("PADOVA", "cai-padova", 1908),
    "org:cai:sezione:9220021": ("MESTRE", "cai-mestre", 1927),
    "org:cai:sezione:9220004": ("VICENZA", "cai-vicenza", 1875),
}
RELEASE_CHANNEL = "CAI_ORGANIZATIONS_G1_G2"


def validate_and_prepare(release: dict) -> dict:
    if (release.get("schemaVersion") != "cai-organizations-g1-g2-v1"
            or release.get("releaseChannel") != RELEASE_CHANNEL
            or release.get("isPublished") is not False
            or not isinstance(release.get("entities"), list)
            or release.get("heldEntities")
            or len(release["entities"]) != 3):
        raise ValueError("Unexpected or incomplete CAI G2 staging release")
    selected = {}
    for source in release["entities"]:
        org_id = source.get("organizationId")
        if org_id not in EXPECTED or org_id in selected:
            raise ValueError("Unexpected/duplicate organization in pilot")
        name, slug, year = EXPECTED[org_id]
        code = org_id.rsplit(":", 1)[1]
        if (source.get("id") != org_id or source.get("kind") != "organization"
                or source.get("subtype") != "cai_section"
                or source.get("name") != name or source.get("slug") != slug
                or source.get("sourceIds", {}).get("cai")
                   != {"tipo": "sezione", "codice": code}):
            raise ValueError("CAI official identity not linked to source code")
        quality = source.get("quality") or {}
        if (quality.get("gate") != "G2"
                or quality.get("identityVerified") is not True
                or quality.get("headOfficeVerified") is not True
                or quality.get("sourceEditorialVerified") is not True
                or quality.get("seoIndexable") is not True
                or quality.get("publishable") is not True
                or quality.get("reviewRequired") is not False):
            raise ValueError("CAI pilot has not passed G2 quality gate")
        if (source.get("facts", {}).get("foundationYearReported", {}).get("value")
                != year):
            raise ValueError("CAI verified founding year missing")
        if (not source.get("headOffice", {}).get("addressLines")
                or source.get("headOffice", {}).get("geo") is not None):
            raise ValueError("CAI office has not passed precise geocoding; no map pin")
        description = source.get("description", "")
        if (not isinstance(description, str) or len(description.strip()) < 250
                or len(description.strip()) > 9000
                or not source.get("textSources")):
            raise ValueError("Unverified or generic CAI G2 editorial dossier")
        for ref in source["textSources"]:
            if (ref.get("textReuse") != "original_editorial_synthesis"
                    or ref.get("licence") != "original_editorial"
                    or not str(ref.get("sourceUrl", "")).startswith("https://")
                    or not ref.get("retrievedAt")):
                raise ValueError("Missing original text and official provenance")
        if (not source.get("verifiedHomepage", {}).get("url", "").startswith("https://")
                or len(source.get("boardLinks") or []) < 2):
            raise ValueError("Missing official organization website/board sources")
        if source.get("media") or source.get("relations"):
            raise ValueError("Media or managed facilities must undergo separate consent check")
        if source.get("mediaReview") or source.get("relationsReview") or source.get("boardReview"):
            raise ValueError("Unresolved editorial, media or organization relationship review")
        for item in source.get("boardItems") or []:
            if (not item.get("sourceUrl", "").startswith("https://")
                    or not (item.get("publishedOn") or item.get("publishedAt"))):
                raise ValueError("Undated/unproven official board article")
        for course in source.get("courseListings") or []:
            if (not re.fullmatch(r"\\d{4}-\\d{2}-\\d{2}", course.get("startsOn", ""))
                    or not course.get("sourceUrl", "").startswith("https://")
                    or course.get("registrationStatus") != "unverified"):
                raise ValueError("Course calendar unproven or status invented")
        selected[org_id] = deepcopy(source)
    if set(selected) != set(EXPECTED):
        raise ValueError("Only Padova/Mestre/Vicenza are cleared as G2 pilot")
    return {
        "schemaVersion": release["schemaVersion"],
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "releaseChannel": RELEASE_CHANNEL,
        "isPublished": True,
        "releaseAudit": {
            "scope": "three_verified_G2_pilot",
            "publicationApproval": "strict_machine_gate_v1",
            "identitySources": "CAI_current_keyed_API_and_independent_official_section_site",
            "sourceStageWasUnpublished": True,
            "mapOfficePointsApproved": 0,
            "license": "original_editorial_text_only_no_external_media",
            "nationalDirectoryIsNotPublished": True,
        },
        "entities": [selected[k] for k in sorted(selected)],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, help="Current live-checked G2 staging JSON")
    parser.add_argument("--output", default="public/data/atlas/cai-organizations-v1.json")
    opts = parser.parse_args()
    inp = Path(opts.input)
    out = Path(opts.output)
    if out.as_posix() != "public/data/atlas/cai-organizations-v1.json":
        parser.error("Allow writing only the explicitly reviewed CAI atlas release file")
    report = json.loads(inp.read_text(encoding="utf-8"))
    data = validate_and_prepare(report)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "CAI_G2_THREE_PILOT_DATA_PREPARED",
        "ids": [item["organizationId"] for item in data["entities"]],
        "published": data["isPublished"],
        "officeMapPoints": 0,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
