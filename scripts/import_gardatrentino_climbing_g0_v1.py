#!/usr/bin/env python3
"""Source-fact pilot for Garda Trentino's official climbing crag pages (§14).

Extract only attributed, short *facts*, not copyrighted guide text, topos, or
photos. This staging-only pipeline never resolves OSM/OpenBeta identity, route
children, access, per-route grades, or publication/SEO eligibility.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from time import sleep
from urllib.request import Request, urlopen

SOURCE = "https://www.gardatrentino.it/it/info/"
# Exact official pages read individually; not inferred sequential ID enumeration.
SEEDS = {
    "8631": ("falesia-placche-di-baone_8631", "Placche di Baone"),
    "8676": ("falesia-belvedere_8676", "Belvedere"),
    "8885": ("falesia-segrom_8885", "Segrom"),
    "8878": ("falesia-calvario-_8878", "Calvario"),
    "8880": ("falesia-abissi_8880", "Abissi"),
    "8892": ("falesia-spiaggia-delle-lucertole_8892", "Spiaggia delle Lucertole"),
    "8894": ("falesia-piazzole_8894", "Piazzole"),
    "57261": ("falesia-san-siro_57261", "San Siro"),
}
RETRIEVAL_AGENT = "CimaBecco-Climbing-Official-Source/0.1 (https://www.cimabecco.it)"
STAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)\Z")
# Preserve source spelling of compound grades (e.g. '8b+/c', '7b/c').
GRADE = r"[3-9][abc](?:\+(?:/[abc]\+?)?|/[3-9]?[abc]\+?)?"
COUNT_RE = re.compile(
    r"\b(\d{1,3})\s+vie(?:\s+d.arrampicata)?\s+dal\s+"
    r"(" + GRADE + r")\s+al\s+(" + GRADE + r")(?=\s|[,.;]|$)", re.IGNORECASE)
COUNT_GENERIC_RE = re.compile(r"\b(\d{1,3})\s+vie\b", re.IGNORECASE)
EXPOSURE_RE = re.compile(r"\bEsposizione\s*:\s*(nord(?:[- ]?est|[- ]?ovest)?|sud(?:[- ]?est|[- ]?ovest)?|est|ovest)\b", re.IGNORECASE)
LENGTH_RE = re.compile(r"\bLunghezza\s+vie\s*:\s*(\d{1,3})\s*/\s*(\d{1,3})\s*(?:m|mt)\b", re.IGNORECASE)


class VisibleText(HTMLParser):
    """Tokenise visible text. Never write whole scraped document to disk."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.headings = []
        self.h1 = False
        self.h1parts = []
        self.h1start = None
        self.words = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "svg"):
            self.hidden += 1
        if tag == "h1" and not self.hidden:
            self.h1 = True
            self.h1parts = []
            self.h1start = len(self.words)

    def handle_endtag(self, tag):
        if tag == "h1" and self.h1:
            val = " ".join(self.h1parts).strip()
            if val:
                self.headings.append((val,self.h1start))
            self.h1 = False
        if tag in ("script", "style", "noscript", "svg") and self.hidden:
            self.hidden -= 1

    def handle_data(self, data):
        if self.hidden:
            return
        word = " ".join(data.split())
        if word:
            self.words.append(word)
            if self.h1:
                self.h1parts.append(word)


def fact(value, source, checked, *, unit=None):
    return {
        "value": value, "method": "reported", "sourceId": source["sourceId"],
        "sourceUrl": source["url"], "licence": None, "usage": "source-attributed factual citation, no source prose",
        "retrievedAt": checked, "confidence": 1.0,
        **({"unit": unit} if unit else {}),
    }


def parse_one(html, source_id, checked):
    if source_id not in SEEDS:
        raise ValueError("Unknown source ID")
    slug, expected_name = SEEDS[source_id]
    url = SOURCE + slug
    text = VisibleText()
    text.feed(html)
    # Extraction starts after the actual official h1, never a site's global menu.
    target = next(((h,offset) for h,offset in text.headings
                   if h.lower().startswith("falesia ")), None)
    if not target:
        return None, "missing_falesia_heading"
    heading, start_index = target
    normalized_heading = re.sub(r"^falesia\s+", "", heading, flags=re.I).strip()
    if normalized_heading.casefold() != expected_name.casefold():
        return None, "official_name_mismatch"
    # Index taken from the actual H1 node; not an earlier <title>, menu or
    # a suggested neighbouring crag of the same name.
    page = " ".join(text.words[start_index:])[:12000]
    if not page.startswith(heading):
        return None, "missing_heading_text"
    # The "Period of opening" field belongs to THIS crag, not a suggested place.
    status_start = re.search(r"Periodo\s+d.apertura\b", page, flags=re.I)
    if not status_start:
        return None, "missing_official_status"
    body = page[:status_start.start()]
    # Only the FIRST value immediately following this crag's labelled field.
    # A suggested nearby crag appearing later as "sempre aperto" must NEVER
    # silently change an unknown/closed source status into an open claim.
    status_window = page[status_start.end():status_start.end() + 115].strip().lower()
    declared = re.match(r"^(chiuso\s+temporaneamente|sempre\s+aperto)\b",status_window)
    state = ("temporarily_closed" if declared and declared.group(1).startswith("chiuso")
             else "always_open_reported" if declared else None)
    if not state:
        return None, "unrecognized_official_status"
    source = {"provider": "gardatrentino", "sourceId": f"gardatrentino:crag:{source_id}",
              "url": url, "retrievedAt": checked}
    facts = {
        "openingStatusReported": fact(state, source, checked),
    }
    count = COUNT_RE.search(body)
    if count:
        facts["routesCountReported"] = fact(int(count.group(1)), source, checked, unit="routes")
        facts["gradeMinReported"] = fact(count.group(2), source, checked)
        facts["gradeMaxReported"] = fact(count.group(3), source, checked)
    else:
        candidates = COUNT_GENERIC_RE.findall(body)
        if candidates:
            return None, "ambiguous_route_count"
    exposure = EXPOSURE_RE.search(body)
    if exposure:
        facts["exposureReported"] = fact(exposure.group(1).lower(), source, checked)
    length = LENGTH_RE.search(body)
    if length:
        lo, hi = int(length.group(1)), int(length.group(2))
        if 1 <= lo <= hi <= 250:
            facts["routeLengthMinReportedM"] = fact(lo, source, checked, unit="m")
            facts["routeLengthMaxReportedM"] = fact(hi, source, checked, unit="m")
        else:
            return None, "invalid_route_length_range"
    if len(facts) < 3:
        return None, "insufficient_type_specific_facts"
    return {
        "id": source["sourceId"], "kind": "climbing_crag", "name": expected_name,
        "slug": None, "geo": {"point": None, "pointMethod": None, "area": None},
        "source": source, "sourceIds": {"gardatrentino": source_id}, "facts": facts,
        "sourceCrosswalk": None, "accessPointVerified": False,
        "restrictions": [], "media": [], "relations": [], "routes": [],
        "editorialStatus": "official_source_g0_requires_identity_review",
        "quality": {"gate": "G0", "publishable": False, "seoIndexable": False,
                    "identityVerified": False, "noAccessOrSafetyInference": True},
        "notes": "Reported opening status is not an independent safety or accessibility certification.",
    }, None


def fetch_one(source_id):
    url = SOURCE + SEEDS[source_id][0]
    req = Request(url, headers={"User-Agent": RETRIEVAL_AGENT, "Accept": "text/html"})
    with urlopen(req, timeout=42) as resp:
        if resp.status != 200 or "text/html" not in resp.headers.get("Content-Type", ""):
            raise ValueError(f"Official HTML unavailable: {resp.status}")
        raw = resp.read(2_000_000)
        return raw.decode("utf-8", errors="replace"), {
            "provider": "gardatrentino", "id": source_id, "url": url,
            "status": resp.status, "etag": resp.headers.get("ETag"),
            "lastModified": resp.headers.get("Last-Modified"),
            "sha256": sha256(raw).hexdigest(),
        }


def write(path, value):
    path.write_text(json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8")


def run(ids, fixture_dir=None, checked=None, *, require_complete=True, output=None):
    if not ids or len(ids) != len(set(ids)) or len(ids) > 8 or any(i not in SEEDS for i in ids):
        raise ValueError("Bounded exact official ID list required")
    ts = checked or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts):
        raise ValueError("retrieved timestamp must be UTC ISO-8601")
    records, review, manifest, failures = [], [], [], []
    for sid in ids:
        try:
            if fixture_dir is not None:
                raw = (fixture_dir / (sid + ".html")).read_bytes()
                html = raw.decode("utf-8")
                meta = {"provider": "gardatrentino", "id": sid,
                        "url": SOURCE + SEEDS[sid][0], "status": "offline_fixture",
                        "sha256": sha256(raw).hexdigest()}
            else:
                html, meta = fetch_one(sid)
                sleep(.45)  # polite bounded serial requests
            rec, problem = parse_one(html, sid, ts)
            manifest.append(meta)
            if rec is None:
                review.append({"sourceId":sid,"reason":problem,"sourceUrl":meta["url"]})
            else:
                records.append(rec)
        except (OSError, ValueError, UnicodeError) as err:
            failures.append({"sourceId":sid,"reason":str(err)[:220]})
    report = {
        "schemaVersion":1, "sourceScope":"gardatrentino_official_crag_pilot",
        "retrievedAt":ts, "requested":len(ids),"fetched":len(manifest),
        "normalizedG0":len(records),"reviewCount":len(review),
        "reviewReasons":dict(Counter(r["reason"] for r in review)),
        "failureCount":len(failures),"sourceFailures":failures,
        "temporarilyClosedReported":sum(r["facts"]["openingStatusReported"]["value"] == "temporarily_closed"
                                      for r in records),
        "isPublished":False,"publishedG1":0,"publishedG2":0,"seoPagesCreated":0,
        "crossSourceMerges":0,"individualClimbingRoutesCreated":0,
        "sourceOnly":True,"notEntireOfficialCatalogue":True,
    }
    if output is not None:
        output.mkdir(parents=True, exist_ok=True)
        write(output/"normalized.json",{"schemaVersion":1,"records":records})
        write(output/"review.json",{"schemaVersion":1,"entries":review})
        write(output/"source-manifest.json",{"schemaVersion":1,"sources":manifest})
        write(output/"report.json",report)
    if require_complete and (failures or review or len(records) != len(ids)):
        raise RuntimeError("Official source pilot is incomplete; staging only")
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ids", default="8631,8885,8676,8880,8878,8892,8894,57261")
    cli.add_argument("--fixture-dir",type=Path)
    cli.add_argument("--retrieved-at")
    cli.add_argument("--output",type=Path,default=Path("build/climbing-garda-official-g0"))
    cli.add_argument("--allow-partial",action="store_true")
    args = cli.parse_args()
    run([i.strip() for i in args.ids.split(",") if i.strip()],args.fixture_dir,
        args.retrieved_at,require_complete=not args.allow_partial,output=args.output)


if __name__ == "__main__":
    main()
