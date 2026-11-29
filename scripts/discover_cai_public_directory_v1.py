#!/usr/bin/env python3
"""CAI primary public directory: bounded HTML/browser discovery, not bulk publication.

Read the publicly displayed CAI directory only; no 403 bypass, auth cookies,
REST v2 guesses, generated source codes, unverified map pins or administrative
region-centroid locations. All rows remain candidates until official keyed CAI
identity and (where applicable) subsection parent are cross-checked by the
existing G0/G1 pipeline. The map represents a *head office*, never a territory.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import parse_qs, urljoin, urlparse
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup

DIRECTORY = "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/"
MAP = DIRECTORY + "mappa-sezioni-nazionali/"
DIRECTORY_HOST = "www.cai.it"
MAX_HTML_BYTES = 4_000_000
NAME_PATTERN = re.compile(r"^(SEZ(?:IONE)?\.?|SOTTOSEZ(?:IONE)?\.?|SOTT\.?)\s+(.{2,120})$", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+\-]{2,80}@[A-Za-z0-9.\-]{3,130}\.[A-Za-z]{2,}", re.I)
RESULTS = re.compile(r"\b(\d{1,5})\s+risultati\b", re.I)
NATIONAL_LABELS = {"assoc.guide alpine ital.": "Associazione Guide Alpine Italiane"}
EXPECTED_ID = re.compile(r"^\d{6,10}$")


def cleaned(s):
    return re.sub(r"\s+", " ", (s or "").replace("\xa0", " ")).strip()


def normalized(s):
    text = unicodedata.normalize("NFKD", cleaned(s).casefold())
    return re.sub(r"[^a-z0-9]+", "-", "".join(
        c for c in text if not unicodedata.combining(c))).strip("-")


def known_cai_url(url):
    p = urlparse(url)
    return p.scheme == "https" and p.hostname == DIRECTORY_HOST and not p.username


def exact_cai_code(url):
    """Recognize IDs only when the *official CAI detail URL* declares its type.

    The live directory uses /sezione?codice=9220001 with no tipo parameter,
    while legacy keyed records use ?codice=...&tipo=sezione. No sequential
    guesses, and never equate a generic query-string codice with a CAI ID.
    """
    if not known_cai_url(url):
        return None
    parsed = urlparse(url)
    q = parse_qs(parsed.query)
    codes = q.get("codice", [])
    if len(codes) != 1 or not EXPECTED_ID.fullmatch(codes[0]):
        return None
    directory_root = "/sezioni-territoriali/sezioni-e-sottosezioni/"
    declared_type = {
        directory_root + "sezione": "sezione",
        directory_root + "sottosezione": "sottosezione",
    }.get(parsed.path.rstrip("/"))
    from_param = q.get("tipo", [])
    if len(from_param) == 1 and from_param[0] in {"sezione", "sottosezione"}:
        if declared_type is not None and declared_type != from_param[0]:
            return None
        # Legacy key must be on CAI's previously observed PHP endpoint,
        # rather than on arbitrary pages with a matching query string.
        if declared_type is None and parsed.path != (
                "/wp-content/themes/yecthemes/customFunctions/"
                "responseWebServiceCAI.php"):
            return None
        declared_type = from_param[0]
    elif from_param or declared_type is None:
        return None
    return {"tipo": declared_type, "codice": codes[0]}


def office_geo(card):
    """Accept only a point explicitly attached to this particular CAI card."""
    fields = [
        ("data-lat", "data-lng"), ("data-latitude", "data-longitude"),
        ("data-lat", "data-lon"), ("data-latitude", "data-long") ]
    for tag in [card] + list(card.find_all(True)):
        for latkey, lonkey in fields:
            if latkey not in tag.attrs or lonkey not in tag.attrs:
                continue
            try:
                lat, lon = float(tag[latkey]), float(tag[lonkey])
            except (ValueError, TypeError):
                continue
            if 35 <= lat <= 48 and 6 <= lon <= 19:
                return {"point": {"lat": lat, "lon": lon},
                        "precision": "source_reported_unverified_office",
                        "method": "official_card_explicit_coordinate",
                        "sourceUrl": DIRECTORY}
    return None


def choose_card(heading):
    for ancestor in list(heading.parents)[:7]:
        if ancestor.name in {"html", "body"}:
            break
        text = cleaned(ancestor.get_text(" ", strip=True))
        if len(text) > 3000:
            break
        if ("Dettagli" in text or "dettagli" in text.lower()) and (
                "@" in text or "location_on" in text or "indirizzo" in text.lower()):
            return ancestor
    return None


def office_address(text):
    # The card exposes a location_on icon/text followed by the address.
    m = re.search(r"\blocation_on\s+(.*?)(?=\b(?:mail|alternate_email|check_circle|Dettagli)\b|$)",
                  text, re.I)
    if not m:
        return None
    value = cleaned(m.group(1))
    return value[:350] if 8 <= len(value) <= 350 else None


def detail_url(card):
    for a in card.find_all("a", href=True):
        label = cleaned(a.get_text(" ", strip=True)).casefold()
        if "dettagli" not in label and "dettaglio" not in label:
            continue
        url = urljoin(DIRECTORY, a["href"])
        if known_cai_url(url) and url.rstrip("/") != DIRECTORY.rstrip("/"):
            return url
    return None


def parse_html(html, *, checked_at, source_mode="official_html"):
    if not isinstance(html, str) or len(html.encode("utf-8")) > MAX_HTML_BYTES:
        raise ValueError("HTML exceeds strict source cap or wrong type")
    soup = BeautifulSoup(html, "html.parser")
    result_count = RESULTS.search(cleaned(soup.get_text(" ", strip=True)))
    reported = int(result_count.group(1)) if result_count else None
    records, collisions = {}, []
    for heading in soup.find_all(["h2", "h3", "h4"]):
        heading_label = cleaned(heading.get_text(" ", strip=True))
        m = NAME_PATTERN.fullmatch(heading_label)
        if not m and heading_label.casefold() not in NATIONAL_LABELS:
            continue
        if m:
            head, name = m.groups()
            kind = "cai_subsection" if head.upper().startswith(("SOTTO", "SOTT.")) else "cai_section"
            scope = "territorial_or_unverified"
        else:
            name = NATIONAL_LABELS[heading_label.casefold()]
            kind, scope = "cai_section", "national"
        card = choose_card(heading)
        if card is None:
            continue
        text = cleaned(card.get_text(" ", strip=True))
        address = office_address(text)
        emails = sorted(set(x.lower() for x in EMAIL.findall(text)))
        detail = detail_url(card)
        source_id = exact_cai_code(detail) if detail else None
        # No Atlas ID until code, kind and current national CAI API agree.
        key = normalized(name) + "|" + normalized(address or "") + "|" + kind
        cid = "cai-directory-candidate:" + sha256(key.encode("utf-8")).hexdigest()[:24]
        row = {
            "candidateId": cid, "name": cleaned(name), "officialLabel": heading_label,
            "organizationScopeCandidate": scope, "subtypeCandidate": kind,
            "sourceIds": {"cai": source_id},
            "officialDirectoryUrl": DIRECTORY, "detailUrl": detail,
            "headOffice": {"addressReported": address, "geo": office_geo(card)},
            "contactsReported": [{"type": "email", "value": mail}
                                 for mail in emails],
            "parentOrganizationId": None, "checkedAt": checked_at,
            "evidenceMethod": source_mode,
            "quality": {"gate": "G0_candidate", "publishable": False,
                        "seoIndexable": False, "identityVerified": False,
                        "headOfficeGeoreferenced": office_geo(card) is not None},
            "reviewReasons": ["cai_current_keyed_identity_pending"]
             + (["parent_hierarchy_pending"] if kind == "cai_subsection" else [])
             + (["office_geocoding_pending"] if office_geo(card) is None else [])
        }
        if cid in records and records[cid] != row:
            collisions.append(cid)
        records.setdefault(cid, row)
    entries = sorted(records.values(), key=lambda row: row["candidateId"])
    shortfall = reported is not None and len(entries) < reported
    return {
        "schemaVersion": "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1",
        "checkedAt": checked_at, "source": {"url": DIRECTORY, "mapUrl": MAP,
                                             "method": source_mode},
        "reportedResultCount": reported, "parsedCandidateCount": len(entries),
        "hasUnloadedPages": shortfall, "identityCoverageVerified": False,
        "subsectionCoverageVerified": False, "publishable": False,
        "entities": entries,
        "quality": {"candidateCount": len(entries),
                    "explicitCaiCodes": sum(1 for e in entries if e["sourceIds"]["cai"]),
                    "headOfficeCoordinates": sum(1 for e in entries
                         if e["headOffice"]["geo"] is not None),
                    "missingAddress": sum(1 for e in entries
                         if e["headOffice"]["addressReported"] is None),
                    "collisions": collisions,
                    "jsRenderedOrPaginationIncomplete": shortfall,
                    "sourceAccessibleWithCards": len(entries) > 0}
    }


def pager_ui_diagnostics(html):
    """Restricted public-DOM control metadata; no search values or raw HTML."""
    soup = BeautifulSoup(html, "html.parser")
    buttons = []
    for tag in soup.find_all(["button", "a"]):
        label = cleaned(tag.get_text(" ", strip=True))
        aria = cleaned(tag.get("aria-label") or "")
        role = cleaned(tag.get("role") or "")
        classes = [str(x)[:60] for x in tag.get("class", [])][:8]
        title = cleaned(tag.get("title") or "")
        meta = " ".join([label, aria, title, " ".join(classes)]).casefold()
        pager_hint = any(x in meta for x in (
            "pagin", "next", "previous", "avanti", "indietro",
            "successiv", "precedent", "load more", "mostra altr", "carica altr"
        ))
        if tag.name == "button" or pager_hint:
            buttons.append({
                "tag": tag.name, "text": label[:65], "ariaLabel": aria[:100],
                "title": title[:80], "role": role[:35], "classes": classes,
                "disabled": tag.has_attr("disabled"),
                "hrefPath": (urlparse(urljoin(DIRECTORY, tag.get("href"))).path
                             if tag.name == "a" and tag.get("href") else None),
                "pagerCandidate": pager_hint
            })
    return {"buttonCount": len([x for x in buttons if x["tag"] == "button"]),
            "controls": buttons[:110], "truncated": len(buttons) > 110}


def get_html(*, browser=False):
    if browser:
        # Browser executes publicly delivered page JS; never adds credentials,
        # forges referers, calls denied REST v2 endpoints or bypasses HTTP 403.
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            engine = p.chromium.launch(headless=True)
            try:
                page = engine.new_page(locale="it-IT")
                response = page.goto(DIRECTORY, wait_until="domcontentloaded", timeout=35000)
                if response is None or response.status >= 400:
                    raise RuntimeError("CAI public directory not accessible in browser")
                try:
                    page.locator("h2, h3, h4").filter(
                        has_text=re.compile(r"Sez\.", re.I)).first.wait_for(timeout=12000)
                except Exception:
                    # A blank page is a *failed pilot*, not 0 CAI sections.
                    pass
                return page.content(), "official_public_browser_dom"
            finally:
                engine.close()
    request = Request(DIRECTORY, headers={
        "User-Agent": "CimaBecco-CaiDirectoryPilot/1.0 (+https://www.cimabecco.it)",
        "Accept": "text/html"})
    with urlopen(request, timeout=30) as response:
        if response.status != 200 or urlparse(response.geturl()).hostname != DIRECTORY_HOST:
            raise RuntimeError("CAI public HTML source HTTP failure or redirect")
        data = response.read(MAX_HTML_BYTES + 1)
    if len(data) > MAX_HTML_BYTES or not data:
        raise ValueError("Official HTML exceeds cap or is empty")
    return data.decode("utf-8-sig", errors="replace"), "official_html"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--html", help="Offline official-directory fixture, no network")
    ap.add_argument("--browser", action="store_true",
                    help="Render the normal public website UI (one page; no login)")
    ap.add_argument("--output", default="build/cai-public-directory-v1/candidates.json")
    ap.add_argument("--diagnose-pager", action="store_true",
                    help="Stage public page button/navigation metadata without raw HTML")
    args = ap.parse_args()
    if args.html and args.browser:
        ap.error("Choose offline HTML or browser")
    output = Path(args.output)
    if "public" in output.parts or "dist" in output.parts:
        ap.error("Never publish unverified CAI directory candidates")
    if args.html:
        html = Path(args.html).read_text(encoding="utf-8")
        mode = "offline_fixture"
    else:
        html, mode = get_html(browser=args.browser)
    doc = parse_html(html, checked_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     source_mode=mode)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.diagnose_pager:
        controls = output.with_name("pager-controls.json")
        controls.write_text(json.dumps(pager_ui_diagnostics(html), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"reportedResultCount": doc["reportedResultCount"],
                      "quality": doc["quality"]}, ensure_ascii=False))
    if not doc["quality"]["sourceAccessibleWithCards"] or doc["quality"]["collisions"]:
        raise RuntimeError("CAI public directory cannot be parsed reliably; preserve old snapshot")


if __name__ == "__main__":
    main()
