#!/usr/bin/env python3
"""Three source-family ferrata listing discovery, source-only G0.

One deterministic URL classifier per *provider family*, not per ferrata.
The catalogue can be dynamic or incomplete: source links are *candidates*.
Never promote a named official tour to a unique technical ferrata, route or
G2 dossier without the existing G1/G2 identity/grade/provenance quality gates.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / "scripts/ferrata_source_families_g0_v1.json"
OFFICIAL = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
OUT = ROOT / "build/via-ferrata-g0/official-family-discovery"
CHANNEL = "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1"
MAX_HTML_BYTES = 3_000_000
MAX_LINKS_PER_INDEX = 1000
REGEX = {
    "valgardena": re.compile(
        r"^https://www\.valgardena\.it/it/outdoor/base/outdoor/([a-z0-9-]+)/([1-9][0-9]*)/$"),
    "visittrentino": re.compile(
        r"^https://www\.visittrentino\.info/it/guida/tour/([a-z0-9-]+)_tour_([1-9][0-9]*)$"),
    "gardatrentino": re.compile(
        r"^https://www\.gardatrentino\.it/it/activity/([a-z0-9-]+)_([1-9][0-9]*)$"),
}
FERRATA_HINT = re.compile(r"(?:ferrat|klettersteig|alpinism)", re.I)


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.current = None
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.current = {"href": dict(attrs).get("href", ""), "text": []}
    def handle_data(self, text):
        if self.current is not None:
            self.current["text"].append(text)
    def handle_endtag(self, tag):
        if tag == "a" and self.current is not None:
            self.links.append({
                "href": self.current["href"],
                "text": " ".join(" ".join(self.current["text"]).split())[:180]})
            self.current = None


def canonical(url, family):
    """Accept only an exact official source-family tour URL and numeric ID."""
    if family not in REGEX or not isinstance(url, str):
        return None
    url = unescape(url).replace("\\/", "/")
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.query or parts.fragment or parts.username or parts.password:
        return None
    # Deliberately disallow redirectors, mixed hosts, translated paths.
    standard = urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, "", ""))
    if family == "valgardena" and not standard.endswith("/"):
        standard += "/"
    match = REGEX[family].fullmatch(standard)
    if not match:
        return None
    return {"providerFamily": family, "sourceTourId": match.group(2),
            "sourceId": family + ":" + match.group(2),
            "originalTourSlug": match.group(1), "sourceUrl": standard}


def parse_listing(family, index_url, raw):
    if family not in REGEX or not index_url.startswith("https://"):
        raise ValueError("Unapproved source family or index URL")
    if not isinstance(raw, bytes) or not raw or len(raw) > MAX_HTML_BYTES:
        raise ValueError("Invalid source index response")
    parser = LinkParser()
    parser.feed(raw.decode("utf-8", errors="replace"))
    discovered = {}
    for link in parser.links[:MAX_LINKS_PER_INDEX]:
        target = urljoin(index_url, link["href"])
        record = canonical(target, family)
        if record:
            key = record["sourceId"]
            record["linkTextEvidence"] = link["text"]
            record["ferrataHintInUrlOrLink"] = bool(FERRATA_HINT.search(
                record["originalTourSlug"] + " " + link["text"]))
            discovered.setdefault(key, record)
    return sorted(discovered.values(), key=lambda r: (r["sourceTourId"], r["sourceUrl"]))


def validate_config(config):
    if config.get("schemaVersion") != "1.0" or not isinstance(config.get("families"), list):
        raise ValueError("Unexpected source-family manifest")
    seen = set()
    for f in config["families"]:
        family, url = f["family"], f["indexUrl"]
        if family not in REGEX or family in seen:
            raise ValueError("Duplicate or unapproved source family")
        seen.add(family)
        parts = urlsplit(url)
        if (parts.scheme != "https" or not parts.hostname or parts.query or
            parts.fragment or parts.username or parts.password or
            not f["indexUrl"].startswith("https://")):
            raise ValueError("Source listing must be a canonical HTTPS page")
        allowed = {
            "valgardena": "www.valgardena.it",
            "visittrentino": "www.visittrentino.info",
            "gardatrentino": "www.gardatrentino.it",
        }
        if parts.hostname != allowed[family]:
            raise ValueError("Source listing host must match provider family")
    return config["families"]


def fetch_page(url):
    request = Request(url, headers={
        "User-Agent": "CimaBecco-FerrataFamilySourceG0/1.0 (https://www.cimabecco.it)",
        "Accept": "text/html",
    })
    with urlopen(request, timeout=35) as reply:
        if reply.status != 200 or reply.geturl().split("?")[0] != url:
            raise ValueError("Invalid HTTP status or changed source listing identity")
        content = reply.read(MAX_HTML_BYTES + 1)
        if len(content) > MAX_HTML_BYTES:
            raise ValueError("Oversize source listing")
        return content


def discover(config, official, fetcher=fetch_page, checked_at=None):
    families = validate_config(config)
    if official.get("isPublished") is not True:
        raise ValueError("Official ferrata identity catalogue is not published")
    known = set()
    for item in official.get("entities", []):
        for name, prefix in (("valGardenaOutdoor", "valgardena"),
                             ("visitTrentinoTour", "visittrentino")):
            v = item.get("sourceIds", {}).get(name)
            if v:
                known.add(prefix + ":" + str(v))
    reports, found, errors = [], {}, []
    for f in families:
        family, index_url = f["family"], f["indexUrl"]
        try:
            raw = fetcher(index_url)
            records = parse_listing(family, index_url, raw)
            for rec in records:
                rec["alreadyVerifiedSourceIdInG2Registry"] = rec["sourceId"] in known
                rec["qualityGate"] = "G0"
                rec["singlePhysicalFerrataVerified"] = False
                rec["osmCrosswalkVerified"] = False
                rec["routingAllowed"] = False
                rec["seoIndexable"] = False
                found.setdefault(rec["sourceId"], rec)
            reports.append({"family": family, "listingUrl": index_url,
                            "sourceHtmlSha256": sha256(raw).hexdigest(),
                            "linkedToursFound": len(records),
                            "listingMayBeDynamicOrIncomplete": True,
                            "fetchStatus": "ok"})
        except (OSError, TimeoutError, ValueError, UnicodeError) as err:
            errors.append({"family": family, "sourceUrl": index_url,
                           "errorClass": type(err).__name__,
                           "errorBrief": str(err)[:180]})
            reports.append({"family": family, "listingUrl": index_url,
                            "linkedToursFound": 0, "fetchStatus": "source_error"})
    rows = sorted(found.values(), key=lambda r: (r["providerFamily"], int(r["sourceTourId"])))
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL, "qualityGate": "G0",
        "generatedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "isPublished": False, "seoIndexable": False, "routingAllowed": False,
        "sourceFamilyIndexes": reports, "candidates": rows, "sourceErrors": errors,
        "counts": {"familiesAttempted": len(families),
                   "familiesRead": sum(r["fetchStatus"] == "ok" for r in reports),
                   "sourceTourLinksObserved": len(rows),
                   "tourLinksByProviderFamily": {
                       fam: sum(x["providerFamily"] == fam for x in rows)
                       for fam in sorted(REGEX)},
                   "sourceLinksWithFerrataTextHint": sum(
                       x["ferrataHintInUrlOrLink"] for x in rows),
                   "unreviewedSourceLinksWithFerrataTextHint": sum(
                       x["ferrataHintInUrlOrLink"] and
                       not x["alreadyVerifiedSourceIdInG2Registry"] for x in rows),
                   "alreadyPresentOfficialG2SourceDocs": sum(
                       x["alreadyVerifiedSourceIdInG2Registry"] for x in rows),
                   "potentialUnreviewedSourceDocs": sum(
                       not x["alreadyVerifiedSourceIdInG2Registry"] for x in rows),
                   "sourceFailures": len(errors), "newG2Ferratas": 0,
                   "verifiedTechnicalRoutes": 0},
        "sourceLinkIsNotCanonicalViaIdentity": True,
        "noAutoPromotion": True, "noSameAsByName": True,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--min-families", type=int, default=2)
    args = parser.parse_args()
    report = discover(
        json.loads(SOURCES.read_text(encoding="utf-8")),
        json.loads(OFFICIAL.read_text(encoding="utf-8")))
    if report["counts"]["familiesRead"] < args.min_families:
        raise SystemExit("Source-family coverage below expected minimum")
    if not str(args.out.resolve()).startswith(str((ROOT / "build").resolve()) + "/"):
        raise SystemExit("Source-family staging must remain under build/")
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "review.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    print(json.dumps(report["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
