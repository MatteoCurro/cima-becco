#!/usr/bin/env python3
"""Bounded independent-site identity checks for official CAI G0 organizations.

Source websites come only from official keyed CAI G0. The HTML is untrusted
and is NEVER stored or reused. G1 candidate proof requires institutional CAI
name AND exact CAI-reported street/civic AND office city visibly reproduced.
Unmatched pages remain review-only; no publication or link to refuge ownership.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from html.parser import HTMLParser
import ipaddress
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

UA = "CimaBecco-CAI-Organization-Audit/1.0 (+https://www.cimabecco.it)"
MAX_BYTES = 350_000

def normalized(value):
    chars = unicodedata.normalize("NFKD", str(value or "").casefold())
    chars = "".join(c for c in chars if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", chars)).strip()

def public_url(url):
    if not isinstance(url, str) or len(url) > 500:
        return False
    try:
        u = urlparse(url)
        host = (u.hostname or "").strip(".").lower()
        if (u.scheme not in {"http", "https"} or not host or u.username or u.password
                or host in {"localhost", "local"} or host.endswith((".localhost", ".local",
                                                               ".internal", ".test"))
                or u.port not in (None, 80, 443)):
            return False
        try:
            return ipaddress.ip_address(host).is_global
        except ValueError:
            return "." in host
    except ValueError:
        return False

class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_url(newurl):
            raise ValueError("Non-public redirect target")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

class VisibleHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template", "svg", "noscript"}:
            self.depth += 1
    def handle_endtag(self, tag):
        if tag in {"script", "style", "template", "svg", "noscript"}:
            self.depth = max(0, self.depth-1)
    def handle_data(self, data):
        if self.depth == 0 and data.strip():
            self.parts.append(data.strip())

def parse_visible(body):
    parser = VisibleHTML()
    parser.feed(body.decode("utf-8", "replace"))
    return " ".join(parser.parts)[:100_000]

def assess(row, visible, checked_at, actual_url):
    """Independent textual proof, not geographic proximity or guessed matches."""
    uid = row.get("organizationId")
    ids = row.get("sourceIds", {}).get("cai", {})
    office = (row.get("headOffice") or {}).get("addressLines") or []
    name = normalized(row.get("name"))
    text = normalized(visible)
    street = normalized(office[0] if len(office) > 0 else "")
    city = normalized(re.split(r"\s*[-–]\s*|\s+\d{5}\b",
                               office[1])[0] if len(office) > 1 else "")
    # Require CAI adjacent to the *specific* section name, not only a page
    # footer with CAI and an unrelated city.
    exact_name = bool(name and re.search(r"\b(?:cai|club alpino italiano)\s+(?:sezione\s+(?:di\s+)?)?"
                                         + re.escape(name) + r"\b", text))
    office_match = bool(street and city and len(street) >= 8
                        and re.search(r"\b" + re.escape(street) + r"\b", text)
                        and re.search(r"\b" + re.escape(city) + r"\b", text))
    admitted = exact_name and office_match
    evidence = None
    if admitted:
        evidence = {
            "organizationId": uid,
            "sourceUrl": actual_url,
            "checkedAt": checked_at,
            "identityName": row.get("name"),
            "identityVerified": True,
            "headOfficeConfirmed": True,
            "officialSiteVerified": True,
            "historyFactsVerified": False,
            "boardLinks": [], "media": [], "relations": [],
            "editorial": None
        }
    return {
        "organizationId": uid,
        "officialCaiSourceIds": ids,
        "officeReportedByCAI": office,
        "sourceWebsiteChecked": actual_url,
        "checkedAt": checked_at,
        "nameMatch": exact_name, "officeStreetCivicMatch": office_match,
        "candidateG1Evidence": bool(evidence),
        "gate": "G1_candidate_independent_site" if admitted else "G0_review_only",
        "evidence": evidence
    }

def fetch_page(url, timeout=7):
    if not public_url(url):
        raise ValueError("Rejected nonpublic, credentialed, or unsupported site URL")
    opener = build_opener(SafeRedirect())
    with opener.open(Request(url, headers={"User-Agent": UA,
                                          "Accept": "text/html,application/xhtml+xml"}),
                     timeout=timeout) as res:
        target = res.geturl()
        if not public_url(target):
            raise ValueError("Unsafe final website target")
        ctype = res.headers.get("Content-Type", "").lower()
        if "text/html" not in ctype and "application/xhtml+xml" not in ctype:
            raise ValueError("Website not HTML")
        body = res.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError("Website exceeds bounded read")
    return parse_visible(body), target

def process(records, offset, limit, fetcher=fetch_page, delay=0.2):
    if offset < 0 or limit <= 0 or limit > 50:
        raise ValueError("Bounded 1-50 source records per shard")
    chosen = records[offset:offset + limit]
    out = []
    for rec in chosen:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        sites = [item.get("url") for item in rec.get("websites", [])
                 if isinstance(item, dict) and public_url(item.get("url"))]
        base = {"organizationId": rec.get("organizationId"),
                "checkedAt": now, "sourceWebsitesDeclaredByCAI": len(sites)}
        if not sites:
            out.append({**base, "status": "no_accessible_declared_site", "evidence": None})
            continue
        # One user-visible site per section per cycle; no site-wide crawling.
        url = sites[0]
        try:
            visible, final_url = fetcher(url)
            proof = assess(rec, visible, now, final_url)
            out.append({**base, **proof,
                        "status": "strict_G1_candidate" if proof["evidence"] else "site_checked_unconfirmed"})
        except (HTTPError, URLError, TimeoutError, ValueError, UnicodeError, OSError) as exc:
            out.append({**base, "status": "site_unavailable_review",
                        "sourceWebsiteChecked": url, "errorType": type(exc).__name__,
                        "evidence": None})
        if delay:
            time.sleep(delay)
    return {"schemaVersion": "CAI_G1_INDEPENDENT_SITE_SHARD_V1",
            "offset": offset, "sourceCount": len(chosen), "records": out,
            "publishAllowed": False, "seoIndexable": False}

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--g0", required=True)
    ap.add_argument("--offset", type=int, required=True)
    ap.add_argument("--limit", type=int, default=50)
    ap.add_argument("--output", required=True)
    args = ap.parse_args()
    output = Path(args.output)
    if "public" in output.parts or "dist" in output.parts:
        ap.error("Site evidence is review-only")
    data = json.loads(Path(args.g0).read_text(encoding="utf-8"))
    records = data.get("organizations")
    if not isinstance(records, list) or len(records) != 533:
        ap.error("Require the verified national 533-record G0 snapshot")
    # Canonical ordering is stable across shard boundaries.
    records = sorted(records, key=lambda x: x["organizationId"])
    result = process(records, args.offset, args.limit)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"offset": args.offset, "records": len(result["records"]),
                      "g1Candidate": sum(bool(r.get("evidence")) for r in result["records"]),
                      "review": sum(not bool(r.get("evidence")) for r in result["records"])},
                     ensure_ascii=False))
if __name__ == "__main__":
    main()
