#!/usr/bin/env python3
"""Cima Becco CAI organization G1/G2 promotion from G0 + vetted editorial evidence.

Preserves stable CAI IDs; never equates nearby shelters or same-named subsections.
The only sources of G2 history, media, relationships and board links are explicit,
per-organization evidence with checkedAt and official URLs. Raw input G0 remains
immutable. No current-opening claim or forward-dated event without dated proof.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlparse
try:
    try:
    from scripts.import_cai_board_v1 import within_org_site
except ModuleNotFoundError:
    from import_cai_board_v1 import within_org_site
except ModuleNotFoundError:
    # Python invoked as `python scripts/build_cai_organizations_g1_g2_v1.py`
    # sets sys.path[0] to scripts/, whereas unittest uses the repository root.
    from import_cai_board_v1 import within_org_site

SCHEMA = "cai-organizations-g1-g2-v1"
KINDS = {"cai_section", "cai_subsection"}
ROLES = {"owned_by", "managed_by", "operated_by"}
MEDIA_KINDS = {"photo", "institutional_logo", "coat_of_arms"}
ALLOWED_CAISITES = {"cai.it", "www.cai.it", "organizzazione.cai.it", "archivio.cai.it"}


def verified_date(value):
    if not isinstance(value, str):
        return False
    try:
        t = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return t.tzinfo is not None
    except ValueError:
        return False


def valid_https(url):
    if not isinstance(url, str) or not url.startswith("https://"):
        return False
    p = urlparse(url)
    return bool(p.hostname and p.username is None and p.password is None)


def host(url):
    return (urlparse(url).hostname or "").lower()


def slugify(text):
    s = unicodedata.normalize("NFKD", text.lower())
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def evidence_source(entry):
    if not isinstance(entry, dict) or not valid_https(entry.get("sourceUrl")) \
            or not verified_date(entry.get("checkedAt")):
        raise ValueError("Evidence needs HTTPS sourceUrl and timezone-aware checkedAt")
    return entry["sourceUrl"], entry["checkedAt"]


def board_link(data):
    url, checked_at = evidence_source(data)
    if data.get("kind") not in {"news", "courses", "activities", "events"}:
        raise ValueError("Unrecognized official board listing")
    if not isinstance(data.get("name"), str) or not data["name"].strip():
        raise ValueError("Board section has no title")
    return {"kind": data["kind"], "name": data["name"].strip()[:120],
            "url": url, "checkedAt": checked_at, "type": "official_section_board",
            "itemsImported": False}


def verified_media(data, org_id):
    if not isinstance(data, dict) or data.get("organizationId") != org_id:
        return None, "media_subject_unverified"
    url, _ = evidence_source(data)
    if not (valid_https(data.get("url")) and data.get("kind") in MEDIA_KINDS
            and data.get("subjectVerified") is True and
            data.get("reuseAllowed") is True and
            isinstance(data.get("licence"), str) and data["licence"].strip()
            and isinstance(data.get("author"), str) and data["author"].strip()):
        return None, "media_licence_or_identity_unverified"
    return {
        "kind": data["kind"], "url": data["url"],
        "sourceUrl": url, "author": data["author"].strip(),
        "licence": data["licence"].strip(), "subjectVerified": True,
        "reuseAllowed": True, "capturedAt": data.get("capturedAt"),
        "caption": (data.get("caption") or "")[:220]
    }, None


def verified_relation(data, org_id):
    if not isinstance(data, dict) or data.get("organizationId") != org_id:
        return None, "relation_organization_unverified"
    try:
        url, checked_at = evidence_source(data)
    except ValueError:
        return None, "relation_source_missing"
    target = data.get("targetId")
    if data.get("relation") not in ROLES or not isinstance(target, str) \
            or not target.startswith(("cai:", "refuge:", "bivouac:", "atlas:")) \
            or not data.get("targetIdentityVerified"):
        return None, "relation_role_or_target_unverified"
    return {"type": data["relation"], "fromId": target, "toId": org_id,
            "sourceUrl": url, "checkedAt": checked_at,
            "method": "documented_explicit_role"}, None


def news_item(data, org_id):
    """Static feed metadata; course announcements are NOT calendar events."""
    if not isinstance(data, dict) or data.get("organizerOrganizationId") != org_id:
        return None, "news_organizer_unverified"
    try:
        url, checked_at = evidence_source(data)
    except ValueError:
        return None, "news_unverified_source"
    published_at = data.get("publishedAt")
    published_on = data.get("publishedOn")
    is_day = isinstance(published_on, str) and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", published_on))
    if is_day:
        try:
            datetime.strptime(published_on, "%Y-%m-%d")
        except ValueError:
            is_day = False
    if not (isinstance(data.get("title"), str) and
            5 <= len(data["title"].strip()) <= 180 and
            (verified_date(published_at) or is_day) and
            data.get("category") in {"news", "course_announcement", "activity_announcement"}):
        return None, "news_missing_required_metadata"
    if data.get("startsAt") is not None and not verified_date(data.get("startsAt")):
        return None, "event_date_not_verified"
    if data.get("endsAt") is not None and not verified_date(data.get("endsAt")):
        return None, "event_date_not_verified"
    # A news item can point to a course without demonstrating the course's dates.
    eid = "board:" + org_id + ":" + slugify(url)[-72:]
    return {"id": eid, "organizerOrganizationId": org_id,
            "category": data["category"], "title": data["title"].strip(),
            "sourceUrl": url, "publishedAt": published_at if verified_date(published_at) else None,
            "publishedOn": published_on if is_day else None,
            "datePrecision": "datetime" if verified_date(published_at) else "day",
            "startsAt": data.get("startsAt"), "endsAt": data.get("endsAt"),
            "checkedAt": checked_at, "status": "source_reported_unverified_current",
            "shortSummary": None, "heroMedia": None}, None



def documented_course_listing(data, org_id, section_site):
    """One verified date-only course listing is not a timed organization_event."""
    if not isinstance(data, dict) or data.get("organizationId") != org_id:
        return None, "course_organization_unverified"
    try:
        url, checked_at = evidence_source(data)
    except ValueError:
        return None, "course_source_missing"
    label = data.get("title")
    starts_on = data.get("startsOn")
    if not (within_org_site(url, section_site) and isinstance(label, str) and
            6 <= len(label.strip()) <= 180 and isinstance(starts_on, str) and
            re.fullmatch(r"\d{4}-\d{2}-\d{2}", starts_on)):
        return None, "course_identity_or_date_unverified"
    try:
        datetime.strptime(starts_on, "%Y-%m-%d")
    except ValueError:
        return None, "course_date_invalid"
    if data.get("startDateSource") != "official_course_directory":
        return None, "course_start_date_source_missing"
    return {
        "id": "cai-course:" + org_id + ":" + slugify(url)[-90:],
        "organizerOrganizationId": org_id, "category": "course_announcement",
        "title": label.strip(), "sourceUrl": url, "checkedAt": checked_at,
        "startsOn": starts_on, "datePrecision": "day",
        "dateType": "course_start_date_reported", "registrationStatus": "unverified",
        "sourceMethod": "official_course_directory", "timeZone": None,
        "startsAt": None, "endsAt": None
    }, None

def normalize_one(record, evidence, now):
    if not isinstance(record, dict) or record.get("kind") != "organization" \
            or record.get("subtype") not in KINDS:
        raise ValueError("Unknown organization input")
    org_id = record.get("organizationId")
    if org_id != record.get("id") or not isinstance(org_id, str) \
            or not org_id.startswith("org:cai:"):
        raise ValueError("Unstable identity")
    if record.get("source", {}).get("provider") != "cai" \
            or not record.get("sourceIds", {}).get("cai"):
        raise ValueError("Official CAI source identity required")
    if not isinstance(evidence, dict) or evidence.get("organizationId") != org_id:
        raise ValueError("No matching vetted organization evidence")
    homepage, checked_at = evidence_source(evidence)
    # Official section site corroborates the name/seat but is distinct from the
    # national CAI API. No Wikidata/OSM automatic matching from names.
    if host(homepage) not in ALLOWED_CAISITES and not evidence.get("officialSiteVerified"):
        raise ValueError("Section website independent verification missing")
    if not isinstance(evidence.get("identityName"), str) or not isinstance(record.get("name"), str) or \
            evidence["identityName"].casefold() != record["name"].casefold():
        raise ValueError("Institutional name conflict")
    if not evidence.get("identityVerified") or evidence.get("headOfficeConfirmed") is not True:
        raise ValueError("Site identity or legal office still unverified")
    if not record.get("headOffice") or not record["headOffice"].get("addressLines"):
        raise ValueError("Office missing: cannot assert congruence")
    doc = deepcopy(record)
    doc["slug"] = slugify("cai-" + record["name"])
    if not doc["slug"]:
        raise ValueError("No semantic slug")
    doc["slugAliases"] = []
    doc["quality"] = {
        "gate": "G1", "identityVerified": True,
        "sourceIdentityVerifiedBy": "CAI_keyed_API+official_section_site",
        "headOfficeVerified": True, "seoIndexable": False,
        "publishable": True, "reviewRequired": False
    }
    doc["editorialStatus"] = "linked"
    doc["verifiedHomepage"] = {"url": homepage, "checkedAt": checked_at}
    doc["relations"] = []
    doc["media"] = []
    doc["boardLinks"] = []
    doc["boardItems"] = []
    doc["courseListings"] = []
    doc["mediaReview"] = []
    doc["relationsReview"] = []
    doc["boardReview"] = []
    doc["source"]["officialSiteUrl"] = homepage
    for row in evidence.get("boardLinks", []):
        if not isinstance(row, dict) or not within_org_site(row.get("sourceUrl"), homepage):
            doc["boardReview"].append("board_directory_link_wrong_section")
            continue
        doc["boardLinks"].append(board_link(row))
    for row in evidence.get("courseListings", []):
        item, issue = documented_course_listing(row, org_id, homepage)
        (doc["courseListings"] if item else doc["boardReview"]).append(item if item else issue)
    seen_news_urls = set()
    for row in evidence.get("boardItems", []):
        if not isinstance(row, dict) or not within_org_site(row.get("sourceUrl"), homepage):
            doc["boardReview"].append("board_news_link_wrong_section")
            continue
        item, issue = news_item(row, org_id)
        if item is not None:
            if item["sourceUrl"] not in seen_news_urls:
                doc["boardItems"].append(item)
                seen_news_urls.add(item["sourceUrl"])
        else:
            doc["boardReview"].append(issue)
    for row in evidence.get("media", []):
        item, issue = verified_media(row, org_id)
        (doc["media"] if item else doc["mediaReview"]).append(item if item else issue)
    for row in evidence.get("relations", []):
        item, issue = verified_relation(row, org_id)
        (doc["relations"] if item else doc["relationsReview"]).append(item if item else issue)
    for row in evidence.get("organizationEvents", []):
        # Conservatively retain unresolved events outside published calendar:
        doc["boardReview"].append("event_pending_schedule_and_consent_review")
    narrative = evidence.get("editorial")
    if isinstance(narrative, dict):
        historical_url = narrative.get("sourceUrl")
        text = narrative.get("description")
        if (isinstance(text, str) and len(text.strip()) >= 150 and
                historical_url and valid_https(historical_url) and
                verified_date(narrative.get("checkedAt")) and
                narrative.get("authoredOriginal") is True and
                evidence.get("historyFactsVerified") is True and
                doc.get("facts", {}).get("foundationYearReported") and
                doc["boardLinks"] and not doc["mediaReview"] and
                not doc["relationsReview"] and not doc["boardReview"]):
            doc["description"] = text.strip()
            doc["history"] = narrative.get("history")
            doc["textSources"] = [{
                "sourceUrl": historical_url, "retrievedAt": narrative["checkedAt"],
                "textReuse": "original_editorial_synthesis", "licence": "original_editorial",
                "author": "Redazione Cima Becco"}]
            doc["editorialStatus"] = "enriched"
            doc["quality"] = {
                **doc["quality"], "gate": "G2",
                "seoIndexable": True, "sourceEditorialVerified": True
            }
    if doc["quality"]["gate"] != "G2":
        doc["description"] = None
    return doc


def build(g0, evidence, now, board_snapshot=None):
    if not isinstance(g0, dict) or not isinstance(g0.get("organizations"), list):
        raise ValueError("G0 normalized.json must contain organizations[]")
    if not isinstance(evidence, dict) or not isinstance(evidence.get("organizations"), list):
        raise ValueError("Evidence must contain organizations[]")
    refs = {}
    for v in evidence["organizations"]:
        key = v.get("organizationId")
        if not isinstance(key, str) or key in refs:
            raise ValueError("Duplicate or invalid evidence ID")
        refs[key] = v
    if board_snapshot is not None:
        if not isinstance(board_snapshot, dict) or not isinstance(board_snapshot.get("records"), list):
            raise ValueError("Board snapshot has invalid schema")
        for feed in board_snapshot["records"]:
            org = feed.get("organizationId")
            if org not in refs:
                continue
            section_site = refs[org].get("sourceUrl", "")
            if not within_org_site(feed.get("feedUrl"), section_site):
                raise ValueError("Board feed does not belong to verified organization")
            for item in feed.get("posts", [])[:30]:
                if (item.get("organizerOrganizationId") != org or
                        not within_org_site(item.get("sourceUrl"), section_site) or
                        item.get("sourceMethod") != "official_feed_metadata"):
                    raise ValueError("Board source provenance mismatch")
                refs[org].setdefault("boardItems", []).append(item)
    entities, reviews = [], []
    seen_ids, seen_slugs = set(), set()
    for rec in g0["organizations"]:
        key = rec.get("organizationId")
        if key in seen_ids:
            raise ValueError("Duplicate CAI source ID")
        seen_ids.add(key)
        if key not in refs:
            reviews.append({"organizationId": key, "reason": "site_identity_evidence_missing"})
            continue
        try:
            entity = normalize_one(rec, refs[key], now)
        except ValueError as e:
            reviews.append({"organizationId": key, "reason": str(e)})
            continue
        if entity["slug"] in seen_slugs:
            raise ValueError("Slug collision across CAI identities: " + entity["slug"])
        seen_slugs.add(entity["slug"])
        entities.append(entity)
    entities.sort(key=lambda x: x["id"])
    return {
        "schemaVersion": SCHEMA, "generatedAt": now,
        "releaseChannel": "CAI_ORGANIZATIONS_G1_G2",
        "isPublished": False, "entities": entities,
        "heldEntities": reviews,
        "stats": {"sourceCount": len(g0["organizations"]),
                  "g1": sum(e["quality"]["gate"] == "G1" for e in entities),
                  "g2": sum(e["quality"]["gate"] == "G2" for e in entities),
                  "held": len(reviews),
                  "mediaVerified": sum(len(e["media"]) for e in entities),
                  "boardItems": sum(len(e["boardItems"]) for e in entities),
                  "courseListings": sum(len(e["courseListings"]) for e in entities)}
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--g0", required=True)
    p.add_argument("--evidence", default="scripts/cai_organization_editorial_evidence_v1.json")
    p.add_argument("--output", default="build/cai-organizations-g1-g2/cai-organizations-v1.json")
    p.add_argument("--board-snapshot", help="Optional verified, scoped RSS/Atom metadata staging")
    p.add_argument("--publish", action="store_true",
                   help="Forbidden until standalone UI/SEO release review is completed")
    args = p.parse_args()
    if args.publish:
        p.error("Only staging; production release requires separate QA publisher")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    board = (json.loads(Path(args.board_snapshot).read_text(encoding="utf-8"))
             if args.board_snapshot else None)
    result = build(json.loads(Path(args.g0).read_text(encoding="utf-8")),
                   json.loads(Path(args.evidence).read_text(encoding="utf-8")), now, board)
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("G1/G2 staging cannot write to public or dist")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(result["stats"], ensure_ascii=False))


if __name__ == "__main__":
    main()
