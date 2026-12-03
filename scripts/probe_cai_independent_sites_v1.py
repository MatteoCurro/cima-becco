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

def legal_street_civic_match(source_line, site_text):
    """Match the road and its exact civic together, never a number elsewhere.

    CAI sometimes appends "(presso ...)" after the street and the section
    website writes "n. 76" or "76/A". These are *formatting* variations, not
    evidence for another address. Missing house number remains unverified.
    """
    if not isinstance(source_line, str):
        return False
    address = normalized(re.split(r"\s*\(", source_line, maxsplit=1)[0])
    m = re.fullmatch(r"(.+?)\s+([0-9]{1,5})(?:\s+([a-z0-9]{1,3}))?", address)
    if not m:
        return False
    road, civic, suffix = m.groups()
    if len(road) < 7 or len(road.split()) < 2:
        return False
    road_variants = [road]
    if road.startswith("p zza "):
        road_variants.append("piazza " + road[6:])
    if road.startswith("pzza "):
        road_variants.append("piazza " + road[5:])
    if road.startswith("v le "):
        road_variants.append("viale " + road[5:])
    if road.startswith("vle "):
        road_variants.append("viale " + road[4:])
    if " s " in road:
        road_variants.extend(road.replace(" s ", " " + x + " ")
                             for x in ("san", "santa", "santo"))
    site = normalized(site_text)
    ending = (r"\s+" + re.escape(suffix)) if suffix else ""
    return any(bool(re.search(
        r"\b" + re.escape(prefix)
        + r"\s+(?:(?:n|nr|numero|civico)\s+)?" + civic + ending + r"\b",
        site
    )) for prefix in road_variants)


def exact_cai_name_match(name, site_text):
    section = normalized(name)
    if not section:
        return False
    variants = [section]
    if section.startswith("s "):
        variants.extend(x + section[1:] for x in ("san", "santa", "santo"))
    text = normalized(site_text)
    return any(bool(re.search(
        r"\b(?:cai|club alpino italiano)\s+"
        r"(?:sezione\s+(?:di\s+)?)?" + re.escape(s) + r"\b", text))
        for s in variants)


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
    # Preserve exact CAI institutional identity while tolerating only
    # documented abbreviations S. / San / Santa / Santo.
    exact_name = exact_cai_name_match(row.get("name"), visible)
    office_match = bool(city and legal_street_civic_match(
                            office[0] if len(office)>0 else "", visible)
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

class ContactLinks(HTMLParser):
    """Read only links printed on the official home page, never crawl a site."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hrefs = []
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            attrs = dict(attrs)
            href = attrs.get("href")
            if isinstance(href, str) and len(href) <= 500:
                self.hrefs.append(href)


def same_site(a, b):
    """www -> apex is accepted; arbitrary cross-domain ownership is not."""
    pa, pb = urlparse(a), urlparse(b)
    return (pa.hostname or "").removeprefix("www.") == (pb.hostname or "").removeprefix("www.")


def institutional_contact_links(body, homepage):
    links = ContactLinks()
    links.feed(body.decode("utf-8", "replace"))
    candidates = []
    for href in links.hrefs:
        url = urljoin(homepage, href)
        parsed = urlparse(url)
        if (not public_url(url) or parsed.scheme != "https"
                or parsed.query or parsed.fragment
                or not same_section_scope(homepage, url)
                or not re.search(r"(?:contatt|dove.siamo|sede|chi.siamo|sezione|about)",
                                 parsed.path, re.I)):
            continue
        if url.rstrip("/") == homepage.rstrip("/") or url in candidates:
            continue
        candidates.append(url)
    return candidates[:2]


def official_network_candidate(rec):
    """Site URL is a DISCOVERY GUESS, never evidence until independent proof."""
    name = normalized(rec.get("name"))
    slug = "-".join(name.split())
    if (not slug or len(slug) > 90 or len(slug) < 3
            or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug)):
        return None
    return "https://organizzazione.cai.it/sez-" + slug + "/"


def same_section_scope(homepage, candidate):
    if not same_site(homepage, candidate):
        return False
    if urlparse(homepage).hostname == "organizzazione.cai.it":
        base = urlparse(homepage).path.strip("/").split("/")[0]
        path = urlparse(candidate).path.strip("/").split("/")[0]
        return bool(base.startswith("sez-") and path == base)
    return True


def fetch_page_with_links(url, timeout=7):
    if not public_url(url):
        raise ValueError("Rejected nonpublic, credentialed, or unsupported site URL")
    opener = build_opener(SafeRedirect())
    with opener.open(Request(url, headers={"User-Agent": UA,
                                          "Accept": "text/html,application/xhtml+xml"}),
                     timeout=timeout) as res:
        target = res.geturl()
        if not public_url(target) or not same_section_scope(url, target):
            raise ValueError("Website redirected off its official institution domain")
        ctype = res.headers.get("Content-Type", "").lower()
        if "text/html" not in ctype and "application/xhtml+xml" not in ctype:
            raise ValueError("Website not HTML")
        body = res.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError("Website exceeds bounded read")
    links = institutional_contact_links(body, target) if urlparse(target).scheme == "https" else []
    return parse_visible(body), target, links


def fetch_page(url, timeout=7):
    """Backward-compatible first-page probe: no extra requests."""
    visible, target, _ = fetch_page_with_links(url, timeout)
    return visible, target


def process(records, offset, limit, fetcher=fetch_page_with_links, delay=0.2, skip_ids=None):
    if offset < 0 or limit <= 0 or limit > 50:
        raise ValueError("Bounded 1-50 source records per shard")
    chosen = records[offset:offset + limit]
    out = []
    skip_ids = set(skip_ids or ())
    for rec in chosen:
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        if rec.get("organizationId") in skip_ids:
            out.append({"organizationId": rec["organizationId"], "checkedAt": now,
                        "status": "published_G1_G2_proof_retained",
                        "candidateG1Evidence": False, "evidence": None,
                        "sourceWebsitesDeclaredByCAI": len(rec.get("websites") or []),
                        "sourceWebsiteChecked": None})
            continue
        sites = [item.get("url") for item in rec.get("websites", [])
                 if isinstance(item, dict) and public_url(item.get("url"))]
        official = official_network_candidate(rec)
        declared = list(dict.fromkeys(sites))[:3]
        candidates = declared + ([official] if official and official not in declared else [])
        base = {"organizationId": rec.get("organizationId"),
                "checkedAt": now, "sourceWebsitesDeclaredByCAI": len(sites),
                "additionalOfficialNetworkCandidate": official}
        # A plausible organizational slug is not independent proof: the
        # exact section name and complete legal seat must still be visible.
        last_issue = None
        for candidate_url in candidates:
          url = candidate_url
          try:
            fetched = fetcher(url)
            visible, final_url = fetched[:2]
            links = fetched[2] if len(fetched) >= 3 else []
            if not same_section_scope(url, final_url):
                raise ValueError("Website redirected outside the section scope")
            # CAI lists some HTTP domains. A source's existing HTTP redirect
            # or a separately fetched HTTPS homepage must confirm identity.
            # Do not publish mere HTTP content as independently corroborated G1.
            if urlparse(final_url).scheme != "https":
                secure = urlparse(final_url)._replace(scheme="https").geturl()
                secure_result = fetcher(secure)
                visible, final_url = secure_result[:2]
                links = secure_result[2] if len(secure_result) >= 3 else []
                if urlparse(final_url).scheme != "https" or not same_section_scope(url, final_url):
                    raise ValueError("CAI official site did not verify over HTTPS")
            proof = assess(rec, visible, now, final_url)
            contact_proof_url = None
            checked_contacts = 0
            if not proof["evidence"]:
                for link in links[:2]:
                    if (not public_url(link) or urlparse(link).scheme != "https"
                            or not same_section_scope(final_url, link)):
                        continue
                    try:
                        contact = fetcher(link)
                        contact_text, contact_url = contact[:2]
                        if (not same_section_scope(final_url, contact_url)
                                or urlparse(contact_url).scheme != "https"):
                            continue
                        checked_contacts += 1
                        candidate = assess(rec, visible + " " + contact_text, now, final_url)
                        if candidate["evidence"]:
                            candidate["evidence"]["officeEvidenceUrl"] = contact_url
                            proof = candidate
                            contact_proof_url = contact_url
                            break
                    except (HTTPError, URLError, TimeoutError, ValueError, UnicodeError, OSError):
                        # One unavailable contact page is not reason to lose
                        # an already verified section identity.
                        continue
            if proof["evidence"]:
                out.append({**base, **proof, "contactPagesChecked": checked_contacts,
                            "contactPageIdentityAndOfficeWitness": contact_proof_url,
                            "sourceWebsiteKind": "cai_declared" if url in sites else "institutional_network_candidate_verified",
                            "status": "strict_G1_candidate"})
                break
            last_issue = {**base, **proof, "contactPagesChecked": checked_contacts,
                          "status": "site_checked_unconfirmed"}
          except (HTTPError, URLError, TimeoutError, ValueError, UnicodeError, OSError) as exc:
            last_issue = {**base, "status": "site_unavailable_review",
                          "sourceWebsiteChecked": url, "errorType": type(exc).__name__,
                          "evidence": None}
        else:
            out.append(last_issue or {**base, "status":"no_verifiable_official_site",
                                      "evidence":None})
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
    ap.add_argument("--skip-published", help="Current verified CAI release; do not re-probe approved G1/G2")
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
    already_verified = set()
    if args.skip_published:
        published = json.loads(Path(args.skip_published).read_text(encoding="utf-8"))
        audit = published.get("releaseAudit") or {}
        if (published.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
                or published.get("isPublished") is not True
                or audit.get("sourceG0Count") != 533
                or (audit.get("g1Noindex", -1) + audit.get("g2Indexable", -1)
                    + audit.get("g0HeldOutsidePublic", -1) != 533)):
            ap.error("Only approved 533-source CAI release can suppress G1 re-probes")
        known = {r["organizationId"] for r in records}
        for entity in published.get("entities", []):
            oid = entity.get("organizationId")
            quality = entity.get("quality") or {}
            if (oid in already_verified or oid not in known
                    or quality.get("gate") not in {"G1", "G2"}
                    or quality.get("identityVerified") is not True
                    or quality.get("headOfficeVerified") is not True):
                ap.error("Refused invalid existing G1/G2 identity suppression")
            already_verified.add(oid)
        if len(already_verified) != audit["g1Noindex"] + audit["g2Indexable"]:
            ap.error("Published CAI G1/G2 count inconsistent")
    result = process(records, args.offset, args.limit, skip_ids=already_verified)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"offset": args.offset, "records": len(result["records"]),
                      "alreadyPublishedSkipped": sum(r.get("status") == "published_G1_G2_proof_retained" for r in result["records"]),
                      "g1Candidate": sum(bool(r.get("evidence")) for r in result["records"]),
                      "review": sum(not bool(r.get("evidence")) for r in result["records"])},
                     ensure_ascii=False))
if __name__ == "__main__":
    main()
