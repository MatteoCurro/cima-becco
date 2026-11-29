#!/usr/bin/env python3
"""Audit *all* discovered official tour pages by provider family, G0 only.

Shared provider-independent HTML identity/category probe. Batch fetch with a
small bounded worker pool; no new per-ferrata adapters, copied text, published
GPX, automatic G2 promotions or pretend official technical connections.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from discover_ferrata_source_families_g0_v1 import canonical

ROOT = Path(__file__).resolve().parents[1]
DISCOVERY = ROOT / "build/via-ferrata-g0/official-family-discovery/review.json"
OFFICIAL = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
OUT = ROOT / "build/via-ferrata-g0/source-tour-page-triage"
CHANNEL = "FERRATA_FULL_FAMILY_TOUR_PAGE_TRIAGE_G0_V1"
MAX_URLS = 300
MAX_BYTES = 2_500_000
FERRATA = re.compile(r"\b(?:via[\s-]+ferrat[ae]|klettersteig|ferrata)\b", re.I)
TECH_GRADE = re.compile(
    r"\bDifficolt[àa]\s+(?:tecnica\s+)?([A-F](?:/[A-F])?)\s+"
    r"(?:Facile|Media|Difficile|Molto difficile|Estrema|Moderata)\b", re.I)
TRIAGE_COMPOSITE = re.compile(
    r"\b(?:sentiero attrezzato|tappa\s+\d+|stage\s+\d+|"
    r"anello.*(?:ferrat|sentiero attrezzato))\b", re.I)


class EvidenceText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_title = self.in_h1 = False
        self.title, self.h1, self.after_h1 = [], [], []
        self.after_h1_started = False
        self.skip_depth = 0
        self.description = ""

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg"}:
            self.skip_depth += 1
        if tag == "title":
            self.in_title = True
        elif tag == "h1":
            self.in_h1 = True
            self.after_h1_started = True
        elif tag == "meta":
            att = dict(attrs)
            if att.get("name", "").lower() == "description":
                self.description = att.get("content", "")[:500]

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg"} and self.skip_depth:
            self.skip_depth -= 1
        if tag == "title":
            self.in_title = False
        elif tag == "h1":
            self.in_h1 = False

    def handle_data(self, data):
        if self.skip_depth or not data.strip():
            return
        if self.in_title:
            self.title.append(data.strip())
        if self.in_h1:
            self.h1.append(data.strip())
        elif self.after_h1_started and len(self.after_h1) < 6000:
            self.after_h1.append(data.strip())


def clean_text(parts, limit=450):
    return " ".join(" ".join(parts).split())[:limit]


def source_page_evidence(row, raw):
    expected = canonical(row["sourceUrl"], row["providerFamily"])
    if not expected or expected["sourceId"] != row["sourceId"]:
        raise ValueError("Unverified provider tour URL/ID")
    if not isinstance(raw, bytes) or not 100 <= len(raw) <= MAX_BYTES:
        raise ValueError("Missing/oversized official source page")
    parser = EvidenceText()
    parser.feed(raw.decode("utf-8", "replace"))
    title, h1 = clean_text(parser.title), clean_text(parser.h1)
    if not title or not h1:
        raise ValueError("No auditable source title and h1")
    visible = clean_text(parser.after_h1, limit=30_000)
    # Only page-specific text AFTER H1. Never classify by footer or listing
    # keyword repeated on a generic page's navigation.
    technical = TECH_GRADE.search(visible[:14000])
    grade = technical.group(1).upper() if technical else None
    has_route_category = bool(FERRATA.search(h1 + " " + title))
    has_ferrata_description = bool(FERRATA.search(visible[:3500]))
    composite = bool(TRIAGE_COMPOSITE.search(h1))
    if composite:
        state = "composite_or_equipped_trail_review_g0"
    elif technical and (has_route_category or has_ferrata_description):
        state = "technical_grade_and_ferrata_text_review_g0"
    elif has_route_category or has_ferrata_description:
        state = "official_ferrata_text_without_grade_review_g0"
    else:
        state = "no_ferrata_category_evidence_review_g0"
    return {
        "sourceId": row["sourceId"],
        "sourceTourId": row["sourceTourId"],
        "sourceUrl": row["sourceUrl"],
        "providerFamily": row["providerFamily"],
        "sourceHtmlSha256": sha256(raw).hexdigest(),
        "sourceTitle": title,
        "sourceHeading": h1,
        "sourceDescriptionExcerpt": parser.description[:200],
        "technicalGradeCandidateVerbatim": grade,
        "technicalGradeFromOfficialPage": bool(technical),
        "pageHasFerrataTextInHeadingOrTitle": has_route_category,
        "pageHasFerrataTextNearHeading": has_ferrata_description,
        "candidateTriage": state,
        "alreadyG2Registered": row["alreadyVerifiedSourceIdInG2Registry"],
        "sourcePageIsTechnicalFerrataVerified": False,
        "documentIsUniqueFerrataVerified": False,
        "geometryVerified": False,
        "osmSameAsVerified": False,
        "routingAllowed": False,
        "seoIndexable": False,
        "publishAsAtlasEntity": False,
    }


def fetch_page(url):
    req = Request(url, headers={
        "User-Agent": "CimaBecco-FerrataTourAuditG0/1.0 (https://www.cimabecco.it)",
        "Accept": "text/html",
    })
    with urlopen(req, timeout=22) as resp:
        if resp.status != 200:
            raise ValueError("Official source page not HTTP 200")
        actual = resp.geturl()
        if actual.rstrip("/") != url.rstrip("/") or urlsplit(actual).hostname != urlsplit(url).hostname:
            raise ValueError("Source page redirected to different tour identity")
        raw = resp.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("Oversize source document")
        return raw


def audit(discovery, official, fetcher=fetch_page, max_urls=MAX_URLS,
          workers=4, checked_at=None):
    if discovery.get("releaseChannel") != "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1":
        raise ValueError("Input must be a provider-family G0 audit")
    if discovery.get("isPublished") or official.get("isPublished") is not True:
        raise ValueError("Source/published G2 quality contract violated")
    rows = discovery["candidates"]
    if not isinstance(rows, list) or len(rows) > max_urls:
        raise ValueError("Unbounded discovery: shard source tour pages, do not truncate")
    if not 1 <= workers <= 4:
        raise ValueError("Bounded source-host concurrency must be 1..4")
    if len({x["sourceId"] for x in rows}) != len(rows):
        raise ValueError("Duplicate source tour identifiers in discovery")
    found, errors = {}, []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        future_ids = {pool.submit(fetcher, row["sourceUrl"]): row for row in rows}
        for future in as_completed(future_ids):
            row = future_ids[future]
            try:
                raw = future.result()
                found[row["sourceId"]] = source_page_evidence(row, raw)
            except (OSError, TimeoutError, UnicodeError, ValueError) as exc:
                errors.append({"sourceId": row["sourceId"],
                               "sourceUrl": row["sourceUrl"],
                               "errorClass": type(exc).__name__,
                               "detail": str(exc)[:180]})
    results = sorted(found.values(), key=lambda x: (x["providerFamily"], int(x["sourceTourId"])))
    failures = sorted(errors, key=lambda x: x["sourceId"])
    counts = {
        "sourceToursAttempted": len(rows),
        "sourcePagesSuccessfullyRead": len(results),
        "sourceErrors": len(failures),
        "sourcePagesWithFerrataTextNearHeading": sum(x["pageHasFerrataTextNearHeading"] for x in results),
        "technicalFerrataGradeCandidatesG0": sum(
            x["candidateTriage"] == "technical_grade_and_ferrata_text_review_g0"
            for x in results),
        "compositeOrEquippedTrailDocumentsG0": sum(
            x["candidateTriage"] == "composite_or_equipped_trail_review_g0"
            for x in results),
        "ferrataTextWithoutGradeDocumentsG0": sum(
            x["candidateTriage"] == "official_ferrata_text_without_grade_review_g0"
            for x in results),
        "documentsWithoutFerrataEvidenceG0": sum(
            x["candidateTriage"] == "no_ferrata_category_evidence_review_g0"
            for x in results),
        "reviewCandidatesNotAlreadyPublishedG2": sum(
            not x["alreadyG2Registered"] and x["candidateTriage"] in {
                "technical_grade_and_ferrata_text_review_g0",
                "official_ferrata_text_without_grade_review_g0",
            } for x in results),
        "newVerifiedTechnicalFerrataIdentities": 0,
        "newG2PagesPublished": 0,
    }
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "generatedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "counts": counts, "candidateSourcePages": results,
        "sourceErrors": failures,
        "sourcePageGradeIsNotFerrataGradeVerified": True,
        "sourceTourIsNotTechnicalFerrataGeometry": True,
        "sourcePointIsNotTechnicalEntrance": True,
        "autoSameAs": False, "autoPromoteIdentity": False,
        "routingAllowed": False,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", type=Path, default=DISCOVERY)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--max-urls", type=int, default=MAX_URLS)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--min-success", type=int, default=50)
    args = ap.parse_args()
    if not str(args.out.resolve()).startswith(str((ROOT / "build").resolve()) + "/"):
        raise SystemExit("No source-only output outside build")
    discovery = json.loads(args.input.read_text(encoding="utf-8"))
    official = json.loads(OFFICIAL.read_text(encoding="utf-8"))
    report = audit(discovery, official, max_urls=args.max_urls, workers=args.workers)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "review.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    print(json.dumps(report["counts"], ensure_ascii=False, sort_keys=True))
    if report["counts"]["sourcePagesSuccessfullyRead"] < args.min_success:
        raise SystemExit("Too few source documents validated, review errors (artifact preserved)")


if __name__ == "__main__":
    main()
