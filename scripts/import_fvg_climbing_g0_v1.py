#!/usr/bin/env python3
"""Metadata-only G0 pilot from exact PromoTurismoFVG climbing crag pages.

The original guide's prose, topo, grade tables, route descriptions and images
are not copied. Captures only a handful of attributed labelled facts. This
stage never resolves an OSM crosswalk, creates route children or publishes SEO.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
from time import sleep
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

if __package__:
    from .import_gardatrentino_climbing_g0_v1 import VisibleText, fact, STAMP
else:
    from import_gardatrentino_climbing_g0_v1 import VisibleText, fact, STAMP

BASE = "https://www.turismofvg.it/it/montagna365/arrampicata/"
# Identified official destination URLs, never extrapolated by a numeric ID.
SEEDS = {
    "erto-no-big": ("erto-settore-no-big", "Erto - settore No Big"),
    "avostanis-placche": ("avostanis-settore-placche", "Avostanis - Settore placche"),
    "pal-piccolo-emmenthal": (
        "pal-piccolo-scogliera-sinistra-emmenthal",
        "Pal Piccolo - Scogliera sinistra Emmenthal"),
    "val-romana-bassa": ("val-romana-bassa", "Val Romana bassa"),
}
USER_AGENT = "CimaBecco-FVG-Climbing-Source/0.1 (https://www.cimabecco.it)"
ALLOWED_HOSTS = {"www.turismofvg.it", "turismofvg.it"}
MONTHS = ("gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
          "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre")
DIRECTION = ("nord", "sud", "est", "ovest", "nord-est", "nord-ovest",
             "sud-est", "sud-ovest")


def official_url(source_id):
    return BASE + SEEDS[source_id][0] + "?LangSetCMS=it"


def parse_one(html, source_id, retrieved_at):
    if source_id not in SEEDS:
        raise ValueError("Unknown official FVG source")
    p = VisibleText()
    p.feed(html)
    expected_name = SEEDS[source_id][1]
    target = next(((name, at) for name, at in p.headings
                   if " ".join(name.split()).casefold() == expected_name.casefold()), None)
    if not target:
        return None, "official_heading_missing_or_different"
    heading, offset = target
    page = " ".join(p.words[offset:])[:16_000]
    if not page.startswith(heading) or "Informazioni generali" not in page:
        return None, "technical_section_missing"
    body = page.split("Informazioni generali", 1)[1]
    body = re.split(r"Avvertenze|E. NECESSARIO|Warnings|IT IS NECESSARY",
                    body, maxsplit=1, flags=re.I)[0]
    source = {"provider": "turismofvg", "sourceId": "turismofvg:crag:" + source_id,
              "url": official_url(source_id), "retrievedAt": retrieved_at,
              "licence": None}
    facts = {}
    heading_dir = re.search(
        r"\bOrientamento\s*:\s*(nord[- ]?est|nord[- ]?ovest|sud[- ]?est|sud[- ]?ovest|nord|sud|est|ovest)\b",
        body, flags=re.I)
    if heading_dir:
        direction = heading_dir.group(1).lower().replace(" ", "-")
        if direction in DIRECTION:
            facts["orientationReported"] = fact(direction, source, retrieved_at)
    altitude = re.search(r"\bQuota\s*:\s*(\d{1,2}(?:[.,]\d{3})?|\d{3,4})\s*m\b",
                         body, flags=re.I)
    if altitude:
        elevation = int(altitude.group(1).replace(".", "").replace(",", ""))
        if not 50 <= elevation <= 4000:
            return None, "invalid_reported_altitude"
        facts["baseAltitudeReportedM"] = fact(elevation, source, retrieved_at, unit="m")
    season = re.search(
        r"\bPeriodo\s+consigliato\s*:\s*da\s+([a-z]+)\s+a\s+([a-z]+)\b",
        body, flags=re.I)
    if season:
        start, end = season.group(1).lower(), season.group(2).lower()
        if start in MONTHS and end in MONTHS:
            # Season is a recommendation, never an opening/closure statement.
            facts["recommendedSeasonReported"] = fact(
                {"fromMonth": start, "toMonth": end}, source, retrieved_at)
    approach = re.search(
        r"\bAvvicinamento\s*:\s*(\d+\s+ora(?:\s+e\s+\d+\s+minut[io])?|\d+\s+minut[io])\b",
        body, flags=re.I)
    if approach:
        facts["approachDurationReportedText"] = fact(
            " ".join(approach.group(1).split()), source, retrieved_at)
    if len(facts) < 3:
        return None, "insufficient_labelled_source_facts"
    return {
        "id": source["sourceId"], "kind": "climbing_crag", "name": expected_name,
        "slug": None, "geo": {"point": None, "pointMethod": None, "area": None},
        "source": source, "sourceIds": {"turismofvg": source_id},
        "facts": facts, "sourceCrosswalk": None,
        "media": [], "restrictions": [], "relations": [], "routes": [],
        "accessVerified": False, "openingStatusVerified": False,
        "editorialStatus": "official_source_g0_identity_pending",
        "quality": {"gate": "G0", "publishable": False, "seoIndexable": False,
                    "identityVerified": False, "noAccessOrSafetyInference": True},
    }, None


def fetch_one(source_id):
    url = official_url(source_id)
    req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html",
                                "Accept-Language": "it-IT,it;q=0.9"})
    with urlopen(req, timeout=45) as response:
        if (response.status != 200 or
                "text/html" not in response.headers.get("Content-Type", "").lower()):
            raise ValueError("Official source returned non-HTML or non-200")
        final_url = response.geturl()
        if urlsplit(final_url).hostname not in ALLOWED_HOSTS:
            raise ValueError("Official source redirected to unknown host")
        raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError("Unbounded HTML response")
        return raw.decode("utf-8", errors="replace"), {
            "url": url, "finalUrl": final_url, "sourceId": source_id,
            "provider": "turismofvg", "status": response.status,
            "sourceSha256": sha256(raw).hexdigest(),
            "etag": response.headers.get("ETag"),
            "lastModified": response.headers.get("Last-Modified"),
        }


def dump(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")


def run(ids, fixture_dir=None, retrieved_at=None, *, output=None,
        require_complete=True):
    if not ids or len(ids) > len(SEEDS) or len(ids) != len(set(ids)):
        raise ValueError("Expected a bounded nonempty set of source pages")
    if any(s not in SEEDS for s in ids):
        raise ValueError("Official FVG ID not in the verified seed registry")
    ts = retrieved_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts):
        raise ValueError("Use an ISO-8601 UTC retrievedAt")
    records, review, manifest, failures = [], [], [], []
    for sid in ids:
        try:
            if fixture_dir:
                raw = (fixture_dir / (sid + ".html")).read_bytes()
                html = raw.decode("utf-8")
                meta = {"provider": "turismofvg", "sourceId": sid, "url": official_url(sid),
                        "status": "offline_fixture", "sourceSha256": sha256(raw).hexdigest()}
            else:
                html, meta = fetch_one(sid)
                sleep(.5)
            rec, reason = parse_one(html, sid, ts)
            manifest.append(meta)
            if rec is not None:
                records.append(rec)
            else:
                review.append({"sourceId": sid, "reason": reason, "url": meta["url"]})
        except (OSError, ValueError, UnicodeError) as err:
            failures.append({"sourceId": sid, "reason": str(err)[:240]})
    report = {
        "schemaVersion": 1, "provider": "turismofvg", "retrievedAt": ts,
        "requested": len(ids), "fetched": len(manifest), "normalizedG0": len(records),
        "reviewCount": len(review), "sourceFailures": failures,
        "reviewReasons": dict(Counter(x["reason"] for x in review)),
        "sourceOnly": True, "nationalCoverage": False,
        "publishedG1": 0, "publishedG2": 0, "seoPagesCreated": 0,
        "routeChildrenCreated": 0, "crossSourceMerges": 0,
        "copiedTopoOrProse": False, "isPublished": False,
    }
    if output:
        output.mkdir(parents=True, exist_ok=True)
        dump(output / "normalized.json", {"schemaVersion": 1, "records": records})
        dump(output / "review.json", {"schemaVersion": 1, "entries": review})
        dump(output / "source-manifest.json", {"schemaVersion": 1, "sources": manifest})
        dump(output / "report.json", report)
    if require_complete and (len(records) != len(ids) or failures or review):
        raise RuntimeError("FVG official source pilot incomplete: no promotion")
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ids", default="erto-no-big,avostanis-placche,val-romana-bassa")
    cli.add_argument("--fixture-dir", type=Path)
    cli.add_argument("--retrieved-at")
    cli.add_argument("--output", type=Path, default=Path("build/climbing-fvg-official-g0"))
    cli.add_argument("--allow-partial", action="store_true")
    args = cli.parse_args()
    run([x.strip() for x in args.ids.split(",") if x.strip()], args.fixture_dir,
        args.retrieved_at, output=args.output, require_complete=not args.allow_partial)


if __name__ == "__main__":
    main()
