#!/usr/bin/env python3
"""Bounded CAI G2 editorial evidence: dated institutional history + real boards.

Inspect only an already verified G1 organization's own HTTPS institutional
website. Historical founding year must independently match the keyed CAI
record. Never copy source paragraphs, scrape photos, infer facility management,
treat announcements as dated events, or promote generic corporate CAI text.
Outputs are unpublished review artifacts until the canonical builder approves.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, build_opener

try:
    from scripts.probe_cai_independent_sites_v1 import (
        SafeRedirect, MAX_BYTES, normalized, parse_visible, public_url
    )
except ModuleNotFoundError:
    from probe_cai_independent_sites_v1 import (
        SafeRedirect, MAX_BYTES, normalized, parse_visible, public_url
    )

UA = "CimaBecco-CAI-G2-Editorial/1.0 (+https://www.cimabecco.it)"
HISTORY_RE = re.compile(r"(?:storia|storiche?|origini|fondazione|chi.siamo|la.sezione|cenni.storici)",
                        re.I)
BOARD_RE = {
    "news": re.compile(r"(?:notizie|news|bacheca|avvisi|comunicazioni)", re.I),
    "courses": re.compile(r"(?:corsi|formazione|scuola)", re.I),
    "activities": re.compile(r"(?:attivita|attività|escursioni|gite|programma|calendario)", re.I),
}

def site_scope(home, candidate):
    if not public_url(candidate) or urlparse(candidate).scheme != "https":
        return False
    a, b = urlparse(home), urlparse(candidate)
    host = lambda x: (x.hostname or "").lower().removeprefix("www.")
    if host(a) != host(b):
        return False
    if host(a) == "organizzazione.cai.it":
        prefix = a.path.strip("/").split("/")[0]
        return bool(prefix.startswith("sez-") and b.path.strip("/").split("/")[0] == prefix)
    return True


class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.href = None
        self.caption = []
        self.depth = 0

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.depth += 1
            if self.depth == 1:
                self.href = dict(attrs).get("href")
                self.caption = []

    def handle_data(self, data):
        if self.depth and self.href and data.strip():
            self.caption.append(data.strip())

    def handle_endtag(self, tag):
        if tag == "a" and self.depth:
            self.depth -= 1
            if not self.depth and isinstance(self.href, str):
                self.links.append((self.href, " ".join(self.caption).strip()[:100]))
                self.href = None
                self.caption = []

def links_from(raw, source_url):
    parser = Links()
    parser.feed(raw.decode("utf-8", "replace"))
    found, seen = [], set()
    for href, label in parser.links:
        url = urljoin(source_url, href).split("#", 1)[0]
        if (not site_scope(source_url, url) or urlparse(url).query
                or url in seen or url.rstrip("/") == source_url.rstrip("/")):
            continue
        seen.add(url)
        found.append((url, label))
    return found


def fetch_official(url, scope, timeout=6):
    if not site_scope(scope, url):
        raise ValueError("G2 cannot visit another CAI section's site")
    with build_opener(SafeRedirect()).open(Request(url, headers={
        "User-Agent": UA, "Accept": "text/html,application/xhtml+xml"}), timeout=timeout) as res:
        target = res.geturl()
        if not site_scope(scope, target):
            raise ValueError("G2 page redirected outside verified official section")
        mime = res.headers.get("Content-Type", "").lower()
        if "text/html" not in mime and "application/xhtml+xml" not in mime:
            raise ValueError("Unexpected G2 source MIME")
        raw = res.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("G2 source page too large")
    return parse_visible(raw), target, links_from(raw, target)


def founding_year_documented(text, year):
    if not isinstance(year, int) or not 1800 <= year <= 2026:
        return False
    body = normalized(text)
    y = str(year)
    # Do not count a calendar item (or CAI 1863 generic boilerplate) as proof
    # of this section's founding. Require history-specific context.
    return bool(
        re.search(r"\b(?:fondat[aoei]|fondazione|costituit[aoei]|costituzione|"
                  r"anno di fondazione|nascita della sezione|nasce la sezione)"
                  r"\b.{0,105}\b" + y + r"\b", body)
        or re.search(r"\b" + y + r"\b.{0,65}\b(?:fondat[aoei]|costituit[aoei]|"
                     r"fondazione|costituzione)\b", body)
    )


def homepage_section_history(text, year, section_name):
    """Accept independent history published *on the verified homepage itself*.

    The homepage is already verified as belonging to this CAI section. A generic
    reference to the national CAI founding (1863), a footer or a random date
    cannot establish the foundation of an individual section. Require an
    explicit local section name, founding verb and matching year in one passage.
    """
    if not isinstance(year, int) or not isinstance(section_name, str):
        return False
    body, section = normalized(text), normalized(section_name)
    if len(body) < 220 or len(section) < 3:
        return False
    marker = (
        r"(?:sezione(?:\s+[a-z0-9]+){0,6}\s+"
        + re.escape(section)
        + r"\b|\b" + re.escape(section)
        + r"(?:\s+[a-z0-9]+){0,3}\s+sezione\b)"
    )
    founded = (r"(?:fondata|costituita|nata|nasce|fondazione\s+della\s+sezione|"\n               r"costituzione\s+della\s+sezione|nascita\s+della\s+sezione)")
    documented = (
        re.search(marker + r".{0,95}\b" + founded
                  + r"\b.{0,55}\b" + str(year) + r"\b", body)
        or re.search(r"\b" + founded + r"\b.{0,55}\b"
                     + str(year) + r"\b.{0,100}" + marker, body)
    )
    return bool(documented)


def board_pages(links):
    """A menu name alone is not an official board unless the page responds."""
    picked = {}
    for url, title in links:
        label = normalized(title + " " + urlparse(url).path.split("/")[-2])
        for kind, rx in BOARD_RE.items():
            if rx.search(label) and kind not in picked:
                picked[kind] = (url, title or kind)
                break
    return picked


def g2_evidence_from_verified_g1(org, fetcher=fetch_official, pause=0):
    oid = org.get("organizationId")
    quality = org.get("quality") or {}
    homepage = (org.get("verifiedHomepage") or {}).get("url")
    source = org.get("source") or {}
    year = (org.get("facts") or {}).get("foundationYearReported", {}).get("value")
    if (quality.get("gate") != "G1" or quality.get("identityVerified") is not True
            or quality.get("headOfficeVerified") is not True
            or quality.get("seoIndexable") is not False
            or not isinstance(homepage, str) or not site_scope(homepage, homepage)
            or source.get("provider") != "cai"):
        return {"organizationId": oid, "status": "not_eligible_verified_g1", "evidence": None}
    if not isinstance(year, int) or year < 1800 or year > 2026:
        return {"organizationId": oid, "status": "founding_year_not_reported", "evidence": None}
    at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    try:
        homepage_text, final_url, links = fetcher(homepage, homepage)
        if not site_scope(homepage, final_url):
            raise ValueError("Source redirect off verified organization")
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, UnicodeError) as exc:
        return {"organizationId": oid, "status": "homepage_unavailable",
                "errorType": type(exc).__name__, "evidence": None}
    history_urls = [u for u, title in links
                    if HISTORY_RE.search(normalized(title + " " + urlparse(u).path))]
    # Only an official linked history/about page can document the history.
    history_url = None
    historic_body = None
    for url in history_urls[:4]:
        if not site_scope(homepage, url):
            continue
        if pause:
            time.sleep(pause)
        try:
            body, dest, _ = fetcher(url, homepage)
            if (len(normalized(body)) >= 220
                    and site_scope(homepage, dest)
                    and founding_year_documented(body, year)
                    and normalized(org.get("name")) in normalized(homepage_text + " " + body)):
                history_url, historic_body = dest, body
                break
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, UnicodeError):
            pass
    if not history_url and homepage_section_history(homepage_text, year, org["name"]):
        # Some sections place their original foundation history in the homepage
        # rather than a distinct /storia/ URL. This is one real verified page,
        # never an inferred historical source or a second network request.
        history_url, historic_body = final_url, homepage_text
    if not history_url:
        return {"organizationId": oid, "status": "no_independent_dated_section_history",
                "linkedHistoricalCandidates": len(history_urls), "evidence": None}
    candidates = board_pages(links)
    boards = []
    for kind, (url, title) in candidates.items():
        if len(boards) >= 3:
            break
        if not site_scope(homepage, url):
            continue
        if pause:
            time.sleep(pause)
        try:
            body, target, _ = fetcher(url, homepage)
            if (not site_scope(homepage, target) or
                    len(normalized(body)) < 100):
                continue
            names = {"news": "Notizie della sezione",
                     "courses": "Corsi e formazione",
                     "activities": "Attività e programmi sezionali"}
            boards.append({"kind": kind, "name": names[kind],
                           "sourceUrl": target, "checkedAt": at})
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, UnicodeError):
            pass
    if len(boards) < 2:
        return {"organizationId": oid, "status": "board_sources_insufficient",
                "verifiedBoardCount": len(boards), "historyUrl": history_url,
                "evidence": None}
    office = (org.get("headOffice") or {}).get("addressLines") or []
    if len(office) < 2 or not isinstance(org.get("name"), str):
        return {"organizationId": oid, "status": "office_incomplete", "evidence": None}
    region = ((org.get("facts") or {}).get("regionalNameReported") or {}).get("value")
    name = org["name"].strip().title()
    board_label = ", ".join(b["name"].lower() for b in boards)
    region_info = (" nel territorio amministrativo del " + str(region)) if region else ""
    description = (
        f"La sezione di {name} del Club Alpino Italiano risulta fondata nel {year}: "
        f"l'anno indicato dall'anagrafe CAI trova riscontro nella documentazione "
        f"storica pubblicata dal sito istituzionale della sezione. "
        f"La sede legale dichiarata è in {office[0].strip()}, {office[1].strip()},"
        f"{region_info}; l'indirizzo identifica la sede associativa, non "
        f"un punto di accesso alla montagna. La consultazione del portale "
        f"ufficiale consente di approfondire la storia dell'associazione e "
        f"raggiungere le pagine dedicate a {board_label}. Gli annunci e i "
        f"programmi rimangono soggetti a modifiche: Cima Becco rinvia alle "
        f"fonti aggiornate e non attribuisce alla sezione proprietà, gestione "
        f"di rifugi o manutenzione di sentieri senza una prova specifica."
    )
    evidence = {
        "organizationId": oid, "sourceUrl": final_url,
        "checkedAt": at, "identityName": org["name"],
        "identityVerified": True, "headOfficeConfirmed": True,
        "officialSiteVerified": True, "historyFactsVerified": True,
        "boardLinks": boards, "boardItems": [], "courseListings": [],
        "media": [], "relations": [], "organizationEvents": [],
        "editorial": {
            "description": description,
            "history": (f"Il sito ufficiale della sezione documenta "
                        f"la fondazione nel {year}; la fonte storica è {history_url}."),
            "sourceUrl": history_url, "checkedAt": at,
            "authoredOriginal": True
        },
    }
    return {
        "organizationId": oid,
        "status": "source_verified_g2_editorial_candidate",
        "foundingYearIndependentlyMatched": year,
        "historyUrl": history_url,
        "boardCount": len(boards),
        "sourceUrl": final_url,
        "evidence": evidence
    }


def build_shard(organizations, offset, limit, fetcher=fetch_official):
    if not 0 <= offset < 1000 or not 1 <= limit <= 40:
        raise ValueError("G2 source audit must stay bounded")
    rows = sorted(organizations, key=lambda x: x.get("organizationId", ""))
    output = [g2_evidence_from_verified_g1(row, fetcher=fetcher, pause=0.1)
              for row in rows[offset:offset + limit]]
    return {
        "schemaVersion": "CAI_G2_OFFICIAL_HISTORY_BOARD_SHARD_V1",
        "offset": offset, "sourceCount": len(output),
        "reviewOnly": True, "publishAllowed": False,
        "records": output
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--release", required=True)
    p.add_argument("--offset", type=int, required=True)
    p.add_argument("--limit", type=int, default=25)
    p.add_argument("--output", required=True)
    a = p.parse_args()
    target = Path(a.output)
    if "public" in target.parts or "dist" in target.parts:
        p.error("G2 source audit never writes public files")
    release = json.loads(Path(a.release).read_text(encoding="utf-8"))
    if (release.get("isPublished") is not True
            or release.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
            or len(release.get("entities", [])) < 104):
        p.error("Require full verified public CAI G1/G2 source release")
    g1 = [x for x in release["entities"] if x.get("quality", {}).get("gate") == "G1"]
    data = build_shard(g1, a.offset, a.limit)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"offset": a.offset, "audited": data["sourceCount"],
                      "verifiedG2": sum(bool(r["evidence"]) for r in data["records"])},
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
