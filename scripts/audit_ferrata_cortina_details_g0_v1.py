#!/usr/bin/env python3
"""Batched official Cortina via-ferrata *detail page* audit (G0 source facts).

Follow only first-party PRECEDENTE/SUCCESSIVO document navigation from one
verified page. Those UI links are NOT trail/ferrata route connectivity.
Corroborate route headings against independent official 3-page listing.
No invented URLs or grades, route geometry, cable metrics or public page edits.
"""
from __future__ import annotations

import argparse
from collections import deque
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urljoin
from urllib.request import Request, urlopen

from audit_ferrata_cortina_listing_g0_v1 import (
    COARSE, DETAIL, norm,
)

ROOT = Path(__file__).resolve().parents[1]
LISTING = ROOT / "build/via-ferrata-g0/cortina-official-family-listing/review.json"
OUT = ROOT / "build/via-ferrata-g0/cortina-official-detail-pages"
CHANNEL = "FERRATA_CORTINA_OFFICIAL_DETAIL_SOURCE_AUDIT_G0_V1"
SEED = "https://cortina.dolomiti.org/it/vie-ferrate/via-ferrata-ettore-bovero/"
MAX_PAGES = 90
MAX_BYTES = 3_000_000
PART_RE = re.compile(r"(?i)\b(?:sentier[oi]|traccia)\s*(?:n[°o.]?\s*)?(\d{2,4}[A-Z]?)\b")


class DetailHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.sections = []
        self.active_heading = None
        self.active_text = []
        self.current_section = None
        self.heading_level = None
        self.h1 = ""
        self.links = []
        self.a = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            self.hidden += 1
        if self.hidden:
            return
        d = dict(attrs)
        if tag in {"h1", "h2", "h3"}:
            self.active_heading = tag
            self.active_text = []
        if tag == "a":
            self.a = {"href": d.get("href", ""), "text": []}

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            if self.hidden:
                self.hidden -= 1
            return
        if self.hidden:
            return
        if tag in {"h1", "h2", "h3"} and self.active_heading == tag:
            label = " ".join(" ".join(self.active_text).split())
            if label:
                if tag == "h1" and not self.h1:
                    self.h1 = label
                self.current_section = {"label": label, "level": tag, "text": []}
                self.sections.append(self.current_section)
            self.active_heading = None
        if tag == "a" and self.a:
            self.links.append({"href": self.a["href"],
                               "text": " ".join(" ".join(self.a["text"]).split())})
            self.a = None

    def handle_data(self, data):
        if self.hidden or not data.strip():
            return
        cleaned = " ".join(data.split())
        if self.a:
            self.a["text"].append(cleaned)
        if self.active_heading:
            self.active_text.append(cleaned)
        elif self.current_section and len(self.current_section["text"]) < 12000:
            self.current_section["text"].append(cleaned)


def linked_docs(page_url, rows):
    candidates = []
    for row in rows:
        label = row["text"].casefold()
        if not re.match(r"^(precedente|successivo)(?:\s|$)", label):
            continue
        href = urljoin(page_url, row["href"])
        # Cortina's document navigation uses the exact same-host
        # language-neutral article URL; normalize that observed link
        # to the canonical Italian article URL, never guess slugs.
        neutral = re.fullmatch(
            r"https://cortina\.dolomiti\.org/vie-ferrate/([a-z0-9-]+)/?", href)
        if neutral:
            href = "https://cortina.dolomiti.org/it/vie-ferrate/" + neutral.group(1) + "/"
        elif href.startswith("https://cortina.dolomiti.org/it/vie-ferrate/") and not href.endswith("/"):
            href += "/"
        if DETAIL.fullmatch(href):
            candidates.append(href)
    return sorted(set(candidates))

def source_place_mentions(start, end, support):
    """Original source-text place roles; no Atlas identity or routing claim."""
    mentions = []
    for role, value in (("tour_start_as_text", start),
                        ("tour_end_as_text", end)):
        if value and value.strip():
            mentions.append({
                "sourceName": value.strip(), "sourceRole": role,
                "sourceTextHasAlternatives": "/" in value,
                "canonicalEntityId": None, "identityVerified": False,
                "isTechnicalEntranceOrExit": False, "routingAllowed": False,
            })
    if support:
        for name in support.split(","):
            name = name.strip()
            if name:
                mentions.append({
                    "sourceName": name, "sourceRole": "support_place_mentioned",
                    "sourceTextHasAlternatives": "/" in name,
                    "canonicalEntityId": None, "identityVerified": False,
                    "isTechnicalEntranceOrExit": False, "routingAllowed": False,
                })
    return mentions


def parse_page(url, html):
    identity = DETAIL.fullmatch(url)
    if not identity:
        raise ValueError("Unapproved Cortina ferrata source URL")
    if not isinstance(html, bytes) or not 100 <= len(html) <= MAX_BYTES:
        raise ValueError("Invalid source HTML size")
    p = DetailHTML()
    p.feed(html.decode("utf-8", "replace"))
    if not p.h1 or not 4 <= len(p.h1) <= 175:
        raise ValueError("Missing official article heading")
    sections = {}
    for row in p.sections:
        key = norm(row["label"])
        value = " ".join(" ".join(row["text"]).split())
        if key and key not in sections:
            sections[key] = value
    original_grade = sections.get("difficolta", "").split(" ", 5)
    original_grade_label = next(
        (category for category in COARSE
         if sections.get("difficolta", "").casefold().startswith(category.casefold())), None)
    duration = re.search(r"\b(\d{1,2})\s*h(?:\s*(\d{1,2})\s*(?:min|[′']))?", sections.get("tempo", ""), re.I)
    def metric(name):
        m = re.search(r"\b(\d[\d.]*)\s*m\b", sections.get(name, ""), re.I)
        return int(m.group(1).replace(".", "")) if m else None
    description = sections.get("descrizione", "")
    refs = sorted(set(PART_RE.findall(description)))
    start_name = sections.get("partenza") or None
    end_name = sections.get("arrivo") or None
    support = re.split(
        r"\b(?:PRECEDENTE|SUCCESSIVO|TORNA INDIETRO)\b",
        sections.get("punti d appoggio", ""), maxsplit=1, flags=re.I)[0].strip() or None
    record = {
        "sourceUrl": url,
        "sourceId": "cortina:article:" + identity.group(1),
        "sourcePageHeading": p.h1,
        "sourceHtmlSha256": sha256(html).hexdigest(),
        "originalCoarseSourceDifficulty": original_grade_label,
        "originalTechnicalLetterGrade": None,
        "reportedWholeTourDurationMin": (
            int(duration.group(1))*60 + int(duration.group(2) or 0)) if duration else None,
        "reportedSourceAltitudeM": metric("altitudine"),
        "reportedWholeTourAscentM": metric("dislivello positivo"),
        "reportedWholeTourDescentM": metric("dislivello negativo"),
        "sourceStartAsText": start_name,
        "sourceEndAsText": end_name,
        "sourceSupportPlacesAsText": support,
        "sourceReferencedPlacesG0": source_place_mentions(start_name, end_name, support),
        "descriptionSourceWordCount": len(description.split()),
        "descriptionSourceSha256": sha256(description.encode()).hexdigest(),
        "sourceMentionsApproachOrReturn": bool(re.search(r"\b(?:per il rientro|rientro|avvicinamento|ritorno|dalla cima)\b", description, re.I)),
        "sourceTextTrailNumbersUnverifiedAsCanonicalSAT": refs,
        "documentNavigationAdjacentArticlesNotTrailConnections": linked_docs(url, p.links),
        "sourceArticleIdentityVerified": bool(original_grade_label and p.h1),
        "officialIdentityIsSingleTechnicalFerrataVerified": False,
        "sourceStartIsTechnicalEntranceVerified": False,
        "sourceEndIsTechnicalExitVerified": False,
        "cableGeometryVerified": False,
        "osmSameAsVerified": False,
        "routingAllowed": False,
        "publishAsAtlasFerrata": False,
    }
    return record


def fetch(url):
    if not DETAIL.fullmatch(url):
        raise ValueError("Unapproved source URL")
    request = Request(url, headers={
        "User-Agent": "CimaBecco-CortinaFerrataDocumentsG0/1.0 (https://www.cimabecco.it)",
        "Accept": "text/html",
    })
    with urlopen(request, timeout=35) as response:
        if response.status != 200 or response.geturl().rstrip("/") != url.rstrip("/"):
            raise ValueError("Official source identity changed")
        html = response.read(MAX_BYTES+1)
        if len(html) > MAX_BYTES:
            raise ValueError("Official HTML exceeds source budget")
        return html


def crawl(listing, fetcher=fetch, seed=SEED, max_pages=MAX_PAGES,
          checked_at=None):
    if listing.get("releaseChannel") != "FERRATA_CORTINA_OFFICIAL_LISTING_FAMILY_G0_V1":
        raise ValueError("Missing validated Cortina original listing")
    if listing.get("isPublished") or not 1 <= max_pages <= MAX_PAGES:
        raise ValueError("No publication or unbounded URL traversal")
    if not DETAIL.fullmatch(seed):
        raise ValueError("Seed is not an observed official detail page")
    expected = {norm(x["sourceCardName"]): x for x in listing["sourceOnlyCandidates"]}
    visited, queue, found, errors = set(), deque([seed]), [], []
    while queue and len(visited) < max_pages:
        url = queue.popleft()
        if url in visited:
            continue
        visited.add(url)
        try:
            record = parse_page(url, fetcher(url))
            independent = expected.get(norm(record["sourcePageHeading"]))
            record["independentlyCorroboratedByOfficialThreePageList"] = independent is not None
            record["listingSourceUrl"] = independent["sourcePage"] if independent else None
            record["originalDifficultyMatchesListing"] = (
                independent["originalSourceDifficultyLabel"] == record["originalCoarseSourceDifficulty"]
                if independent else None)
            found.append(record)
            for link in record["documentNavigationAdjacentArticlesNotTrailConnections"]:
                if link not in visited and link not in queue and len(visited) + len(queue) < max_pages:
                    queue.append(link)
        except (OSError, TimeoutError, UnicodeError, ValueError) as err:
            errors.append({"sourceUrl": url, "errorClass": type(err).__name__,
                           "errorBrief": str(err)[:180]})
    matched = {norm(x["sourcePageHeading"]) for x in found if x["independentlyCorroboratedByOfficialThreePageList"]}
    rows = sorted(found, key=lambda r: r["sourceId"])
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "generatedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "seed": seed, "sourcePages": rows, "sourceErrors": errors,
        "censusNamesAbsentInLinkedPages": sorted(
            x["sourceCardName"] for k, x in expected.items() if k not in matched),
        "counts": {
            "listingNamedCandidates": len(expected),
            "individualOfficialDetailUrlsObserved": len(visited),
            "individualOfficialDetailPagesVerified": len(rows),
            "independentlyCorroboratedOriginalListings": len(matched),
            "individualDetailedArticlesWithSupportPlaceText": sum(
                bool(x["sourceSupportPlacesAsText"]) for x in rows),
            "firstPartyNamedPlaceRoleMentionsG0": sum(
                len(x["sourceReferencedPlacesG0"]) for x in rows),
            "sourceTrailNumberMentionsG0": sum(
                len(x["sourceTextTrailNumbersUnverifiedAsCanonicalSAT"]) for x in rows),
            "individualDetailedArticlesWithAccessOrReturnText": sum(
                x["sourceMentionsApproachOrReturn"] for x in rows),
            "sourceFailures": len(errors),
            "newG2PagesPublished": 0,
            "technicalFerrataCableGeometriesVerified": 0,
        },
        "documentNextPreviousIsNotRouteNextPrevious": True,
        "autoPromoteNewFerrataIdentity": False,
        "autoMergeTourVariants": False,
        "sourceTrailReferencesNotCanonicalSAT": True,
        "routingAllowed": False,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--listing", type=Path, default=LISTING)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--min-verified-pages", type=int, default=20)
    args = parser.parse_args()
    if not str(args.out.resolve()).startswith(str((ROOT / "build").resolve()) + "/"):
        raise SystemExit("G0 source-only build/ output required")
    report = crawl(json.loads(args.listing.read_text(encoding="utf-8")))
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "review.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    print(json.dumps(report["counts"], ensure_ascii=False, sort_keys=True))
    if report["counts"]["individualOfficialDetailPagesVerified"] < args.min_verified_pages:
        raise SystemExit("Official detailed document identity coverage below QA gate")


if __name__ == "__main__":
    main()
