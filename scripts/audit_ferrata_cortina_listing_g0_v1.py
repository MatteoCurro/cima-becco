#!/usr/bin/env python3
"""Source-only *family* census of official Cortina via ferrata listing (3 pages).

One official provider yields many real named routes, not a new adapter per five.
Listing cards provide reported tour metrics and an ORIGINAL coarse marketing
difficulty label, NOT letter-grade technical difficulty or cable geometry.
No guessed detail URLs, entrances, G1/G2 promotion, routing or SEO.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/via-ferrata-g0/cortina-official-family-listing"
CHANNEL = "FERRATA_CORTINA_OFFICIAL_LISTING_FAMILY_G0_V1"
BASE = "https://cortina.dolomiti.org/it/estate/cosa-fare/attivita/vie-ferrate/percorsi-vie-ferrate/"
INDEXES = (BASE, BASE + "2/", BASE + "3/")
MAX_HTML_BYTES = 3_000_000
DETAIL = re.compile(r"^https://cortina\.dolomiti\.org/it/vie-ferrate/([a-z0-9-]+)/$")
COARSE = ("Ferrata facile", "Ferrata intermedia", "Ferrata per esperti", "Sentiero attrezzato")
DIFFICULTY = re.compile(
    r"\bDifficolt[àa]\s*:\s*(Ferrata facile|Ferrata intermedia|Ferrata per esperti|Sentiero attrezzato)\b", re.I)
DURATION = re.compile(r"\bTempo\s*:\s*(\d{1,2})\s*h\s*(\d{1,2})?\s*(?:min|[′'])?\b?", re.I)
GAIN = re.compile(r"\bDislivello\s*:\s*([\d.]+)\s*m\b", re.I)
ALTITUDE = re.compile(r"\bAltitudine\s*:\s*([\d.]+)\s*m\b", re.I)


def norm(s):
    text = unicodedata.normalize("NFKD", s.casefold())
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[a-z0-9]+", text))


class VisibleCards(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.tokens = []
        self.headers = []
        self.in_h1 = False
        self.active_h1 = []
        self.h1_token_index = 0
        self.active_hrefs = []
        self.card_hrefs = []
        self.details = []

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            self.hidden += 1
        if self.hidden:
            return
        a = dict(attrs)
        if tag == "a":
            self.active_hrefs.append(a.get("href", ""))
        if tag == "h1":
            self.in_h1 = True
            self.active_h1 = []
            self.h1_token_index = len(self.tokens)
            self.h1_href = self.active_hrefs[-1] if self.active_hrefs else ""
        if tag == "a" and a.get("href", "").startswith("/it/vie-ferrate/"):
            self.details.append(a.get("href", ""))

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg", "nav", "footer"}:
            if self.hidden:
                self.hidden -= 1
            return
        if self.hidden:
            return
        if tag == "h1" and self.in_h1:
            heading = " ".join(" ".join(self.active_h1).split())
            if heading:
                self.headers.append((heading, self.h1_token_index, self.h1_href))
            self.in_h1 = False
        if tag == "a" and self.active_hrefs:
            self.active_hrefs.pop()

    def handle_data(self, data):
        if self.hidden or not data.strip():
            return
        text = " ".join(data.split())
        self.tokens.append(text)
        if self.in_h1:
            self.active_h1.append(text)


def canonical_detail(listing_url, href):
    if not href:
        return None
    joined = urljoin(listing_url, href)
    if DETAIL.fullmatch(joined):
        return joined
    return None


def parse_listing(index_url, html):
    if index_url not in INDEXES:
        raise ValueError("Unexpected official Cortina index")
    if not isinstance(html, bytes) or not 100 <= len(html) <= MAX_HTML_BYTES:
        raise ValueError("Missing/oversized source")
    p = VisibleCards()
    p.feed(html.decode("utf-8", "replace"))
    cards = []
    for i, (heading, start, href) in enumerate(p.headers):
        if norm(heading) in {"vie ferrate", "tutti i percorsi"}:
            continue
        end = p.headers[i+1][1] if i+1 < len(p.headers) else len(p.tokens)
        section = " ".join(p.tokens[start:end])
        section = re.split(r"\b(?:CARICA ALTRI|Newsletter)\b", section, maxsplit=1, flags=re.I)[0]
        category = DIFFICULTY.search(section[:1200])
        # Card without its own category is not a distinct ferrata, even if
        # headings elsewhere in site navigation mention technical routes.
        if not category:
            continue
        original = category.group(1)
        if original not in COARSE:
            original = next((x for x in COARSE if x.casefold() == original.casefold()), original)
        duration = DURATION.search(section[:1800])
        ascent = GAIN.search(section[:1800])
        altitude = ALTITUDE.search(section[:1800])
        minutes = (int(duration.group(1))*60 + int(duration.group(2) or 0)) if duration else None
        if minutes is not None and not 10 <= minutes <= 1440:
            minutes = None
        def meters(match):
            return int(match.group(1).replace(".", "")) if match else None
        if norm(heading) == "" or len(heading) > 160:
            continue
        category_kind = "equipped_trail_source_listed_g0" if original == "Sentiero attrezzato" else (
            "composite_tour_review_g0" if re.search(r"sentiero della pace|giro|anello", heading, re.I)
            else "official_ferrata_source_listed_g0")
        detail = canonical_detail(index_url, href)
        cards.append({
            "sourcePage": index_url,
            "sourceFamily": "cortina_marketing",
            "sourceCardName": heading,
            "sourceCardKey": "cortina:listing:" + sha256(norm(heading).encode()).hexdigest()[:20],
            "sourceDetailUrl": detail,
            "sourceDetailIdVerified": detail is not None,
            "originalSourceDifficultyLabel": original,
            "originalDifficultyScale": "Cortina Marketing: facile / intermedia / per esperti / sentiero attrezzato",
            "technicalFerrataLetterGrade": None,
            "sourceReportedWholeTourDurationMin": minutes,
            "sourceReportedWholeTourGainM": meters(ascent),
            "sourceReportedAltitudeM": meters(altitude),
            "sourceTourVsTechnicalSectionNotResolved": True,
            "triage": category_kind,
            "sourceMentionedByOfficialListing": True,
            "originalIdentityIndividuallyVerified": False,
            "technicalEntranceVerified": False,
            "technicalGeometryVerified": False,
            "osmSameAsVerified": False,
            "routingAllowed": False,
            "publishAsFerrata": False,
        })
    return cards


def fetch(url):
    if url not in INDEXES:
        raise ValueError("Unapproved source index")
    req = Request(url, headers={
        "User-Agent": "CimaBecco-CortinaFerrateG0/1.0 (https://www.cimabecco.it)",
        "Accept": "text/html",
    })
    with urlopen(req, timeout=35) as res:
        if res.status != 200 or res.geturl().rstrip("/") != url.rstrip("/"):
            raise ValueError("Official listing response identity mismatch")
        data = res.read(MAX_HTML_BYTES+1)
        if len(data) > MAX_HTML_BYTES:
            raise ValueError("Oversized official listing")
        return data


def run(fetcher=fetch, checked_at=None):
    source_pages, by_name, errors = [], {}, []
    for url in INDEXES:
        try:
            data = fetcher(url)
            rows = parse_listing(url, data)
            source_pages.append({"sourceUrl": url, "sourceHtmlSha256": sha256(data).hexdigest(),
                                 "cardsObserved": len(rows), "status": "ok"})
            for row in rows:
                key = row["sourceCardKey"]
                if key not in by_name:
                    by_name[key] = row
                else:
                    old = by_name[key]
                    # Preserve documented repeated tour cards as source evidence,
                    # but don't merge contradictory grades/metrics silently.
                    if (old["originalSourceDifficultyLabel"] != row["originalSourceDifficultyLabel"]
                        or old["sourceReportedWholeTourDurationMin"] != row["sourceReportedWholeTourDurationMin"]):
                        errors.append({"sourceUrl": url, "sourceCardName": row["sourceCardName"],
                                       "errorType": "contradictory_duplicate_card_review"})
        except (TimeoutError, OSError, UnicodeError, ValueError) as e:
            source_pages.append({"sourceUrl": url, "cardsObserved": 0, "status": "source_error"})
            errors.append({"sourceUrl": url, "errorType": type(e).__name__,
                           "errorBrief": str(e)[:180]})
    rows = sorted(by_name.values(), key=lambda x: (x["triage"], norm(x["sourceCardName"])))
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "sourceProvider": "Cortina Marketing official Cortina Dolomiti tourism site",
        "retrievedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "sourceListings": source_pages, "sourceOnlyCandidates": rows,
        "errors": errors,
        "counts": {
            "sourcePagesExpected": len(INDEXES),
            "sourcePagesRead": sum(s["status"] == "ok" for s in source_pages),
            "listingCardsCensused": sum(s["cardsObserved"] for s in source_pages),
            "distinctNamedSourceCardCandidates": len(rows),
            "officialFerrataNamedCandidatesG0": sum(r["triage"] == "official_ferrata_source_listed_g0" for r in rows),
            "equippedTrailNamedCandidatesG0": sum(r["triage"] == "equipped_trail_source_listed_g0" for r in rows),
            "compositeTourCandidatesG0": sum(r["triage"] == "composite_tour_review_g0" for r in rows),
            "originalTechnicalLetterGradesVerified": 0,
            "newTechnicalFerrataIdentitiesVerified": 0,
            "newG2FerrataProfilesPublished": 0,
        },
        "sameAsNotInferredFromName": True, "noTechnicalConnectionsInferred": True,
        "routingAllowed": False,
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("--min-cards", type=int, default=20)
    args = p.parse_args()
    if not str(args.out.resolve()).startswith(str((ROOT / "build").resolve()) + "/"):
        raise SystemExit("Only G0 build/ output allowed")
    data = run()
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "review.json").write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(data["counts"], ensure_ascii=False, sort_keys=True))
    if data["counts"]["sourcePagesRead"] != 3 or data["counts"]["distinctNamedSourceCardCandidates"] < args.min_cards:
        raise SystemExit("Incomplete official Cortina source listing census")


if __name__ == "__main__":
    main()
