#!/usr/bin/env python3
"""Release source-proven CAI G1 organizational profiles as noindex dossiers.

The national G0 and independently corroborated G1/G2 are already built. This
publisher never scrapes or expands identities. It keeps existing vetted G2
pilot content byte-for-byte as objects, does not import G0 candidates, and
fails on any source, quality, legal-office or pagination regression.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import json
from pathlib import Path
import re

CHANNEL = "CAI_ORGANIZATIONS_G1_G2"
SCHEMA = "cai-organizations-g1-g2-v1"
TARGET = Path("public/data/atlas/cai-organizations-v1.json")
PILOTS = {
    "org:cai:sezione:9220004",
    "org:cai:sezione:9220008",
    "org:cai:sezione:9220021",
}
IDENTITY = re.compile(r"^org:cai:(sezione|sottosezione):([1-9][0-9]{3,14})$")
SLUG = re.compile(r"^cai-[a-z0-9]+(?:-[a-z0-9]+)*$")


def verified_org(entity: dict, gate: str) -> None:
    if not isinstance(entity, dict):
        raise ValueError("Invalid CAI entity")
    oid = entity.get("organizationId")
    match = IDENTITY.fullmatch(str(oid))
    if not match or entity.get("id") != oid:
        raise ValueError("Unverified CAI identity")
    subtype = "cai_section" if match[1] == "sezione" else "cai_subsection"
    if (entity.get("kind") != "organization" or entity.get("subtype") != subtype
            or entity.get("sourceIds", {}).get("cai")
               != {"tipo": match[1], "codice": match[2]}
            or not isinstance(entity.get("name"), str)
            or not entity["name"].strip()
            or not SLUG.fullmatch(str(entity.get("slug", "")))):
        raise ValueError("CAI source type, exact code or slug mismatch")
    quality = entity.get("quality", {})
    if (quality.get("gate") != gate
            or quality.get("identityVerified") is not True
            or quality.get("headOfficeVerified") is not True
            or quality.get("publishable") is not True
            or quality.get("reviewRequired") is not False
            or quality.get("seoIndexable") is not (gate == "G2")):
        raise ValueError("CAI quality or noindex gate mismatch")
    office = (entity.get("headOffice") or {})
    if (not isinstance(office.get("addressLines"), list)
            or len(office["addressLines"]) < 2
            or office.get("geo") is not None):
        raise ValueError("Institutional office not sufficiently verified; map must stay unpinned")
    if entity.get("source", {}).get("provider") != "cai":
        raise ValueError("CAI source provenance unavailable")
    homepage = entity.get("verifiedHomepage") or {}
    if (not isinstance(homepage.get("url"), str)
            or not homepage["url"].startswith("https://")
            or not homepage.get("checkedAt")):
        raise ValueError("Verified HTTPS official CAI site is required")
    if gate == "G1":
        if (entity.get("description") is not None or entity.get("history")
                or entity.get("textSources") or entity.get("media")
                or entity.get("relations") or entity.get("boardReview")
                or entity.get("mediaReview") or entity.get("relationsReview")):
            raise ValueError("G1 must be noindex and without unreviewed editorial, images or relationships")
    else:
        if (quality.get("sourceEditorialVerified") is not True
                or not isinstance(entity.get("description"), str)
                or len(entity["description"].strip()) < 250
                or not entity.get("textSources")
                or not entity.get("boardLinks")):
            raise ValueError("Existing G2 editorial dossier was downgraded")


def release_from_staging(staging: dict, published: dict) -> dict:
    if not isinstance(staging, dict) or not isinstance(published, dict):
        raise ValueError("Missing CAI national staged/production records")
    if (staging.get("schemaVersion") != SCHEMA
            or staging.get("releaseChannel") != CHANNEL
            or staging.get("isPublished") is not False
            or not isinstance(staging.get("entities"), list)
            or not isinstance(staging.get("heldEntities"), list)
            or published.get("schemaVersion") != SCHEMA
            or published.get("releaseChannel") != CHANNEL
            or published.get("isPublished") is not True
            or not isinstance(published.get("entities"), list)):
        raise ValueError("Invalid published or national CAI staging contract")
    stats = staging.get("stats") or {}
    if (stats.get("sourceCount") != 533
            or sum(stats.get(k, -999) for k in ("g1", "g2", "held")) != 533
            or len(staging["entities"]) != stats["g1"] + stats["g2"]
            or len(staging["heldEntities"]) != stats["held"]
            or stats["g1"] + stats["g2"] < 104 or stats["g2"] < 3):
        raise ValueError("National 533 source accounting or minimum verified evidence regressed")
    stage_by_id = {}
    for entity in staging["entities"]:
        gate = entity.get("quality", {}).get("gate")
        if gate not in {"G1", "G2"}:
            raise ValueError("Unverified G0 identity attempted publication")
        verified_org(entity, gate)
        oid = entity["organizationId"]
        if oid in stage_by_id:
            raise ValueError("Duplicate staged CAI identity")
        stage_by_id[oid] = entity
    pending = [x.get("organizationId") for x in staging["heldEntities"]]
    if (any(not isinstance(x, str) or not IDENTITY.fullmatch(x) for x in pending)
            or len(set(pending)) != len(pending)
            or set(pending) & set(stage_by_id)):
        raise ValueError("Unverified identity collision with held G0 queue")
    current_by_id = {}
    for old in published["entities"]:
        gate = old.get("quality", {}).get("gate")
        if gate not in {"G1", "G2"}:
            raise ValueError("Production CAI includes a non-reviewed G0")
        verified_org(old, gate)
        oid = old["organizationId"]
        if oid in current_by_id:
            raise ValueError("Duplicate already-published CAI ID")
        current_by_id[oid] = old
    if not PILOTS <= set(current_by_id) or not PILOTS <= set(stage_by_id):
        raise ValueError("One of the three original CAI G2 pilot identities is missing")
    for oid in PILOTS:
        if (current_by_id[oid]["quality"]["gate"] != "G2"
                or stage_by_id[oid]["quality"]["gate"] != "G2"):
            raise ValueError("Original vetted G2 identity unexpectedly downgraded")
    # Never silently unpublish a previously verified G1, nor demote G2.
    for oid, old in current_by_id.items():
        staged = stage_by_id.get(oid)
        if staged is None:
            raise ValueError("Previously published CAI section disappeared from source")
        if old["quality"]["gate"] == "G2" and staged["quality"]["gate"] != "G2":
            raise ValueError("Already published G2 was downgraded")
        if (staged["sourceIds"]["cai"] != old["sourceIds"]["cai"]
                or staged["slug"] != old["slug"] or staged["name"] != old["name"]):
            raise ValueError("Previously published organization identity or permalink changed")
    result_by_id = {k: deepcopy(v) for k, v in stage_by_id.items()}
    for oid, old in current_by_id.items():
        if old["quality"]["gate"] == "G2":
            # Keep the exact production G2 with audited description, homepage,
            # news and courses. Staging is not a second license approval.
            result_by_id[oid] = deepcopy(old)
    slugs = [e["slug"] for e in result_by_id.values()]
    if len(set(slugs)) != len(slugs):
        raise ValueError("CAI full release contains slug collisions")
    g1 = sum(x["quality"]["gate"] == "G1" for x in result_by_id.values())
    g2 = sum(x["quality"]["gate"] == "G2" for x in result_by_id.values())
    if (g1 + g2 < 104 or g2 < 3 or g1 + g2 + stats["held"] != 533):
        raise ValueError("CAI national publication count mismatch")
    return {
        "schemaVersion": SCHEMA,
        "generatedAt": staging["generatedAt"],
        "releaseChannel": CHANNEL,
        "isPublished": True,
        "releaseAudit": {
            "scope": "verified_G1_noindex_plus_prior_G2",
            "publicationApproval": "national_533_G0_G1_independent_sources_v1",
            "sourceG0Count": 533,
            "g1Noindex": g1,
            "g2Indexable": g2,
            "g0HeldOutsidePublic": stats["held"],
            "publishedOnlyVerifiedIdentity": True,
            "officeMapPointsApproved": 0,
            "existingG2ContentPreserved": True,
            "unverifiedFacilityRelationsExcluded": True,
            "nationalDirectoryIsNotFullyPublished": True,
        },
        "entities": [result_by_id[k] for k in sorted(result_by_id)],
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--staging", required=True)
    p.add_argument("--current", default=str(TARGET))
    p.add_argument("--output", default=str(TARGET))
    args = p.parse_args()
    if Path(args.output).as_posix() != TARGET.as_posix():
        p.error("Publication may update only the canonical CAI organization release")
    staged = json.loads(Path(args.staging).read_text(encoding="utf-8"))
    published = json.loads(Path(args.current).read_text(encoding="utf-8"))
    result = release_from_staging(staged, published)
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["releaseAudit"], ensure_ascii=False))


if __name__ == "__main__":
    main()
