#!/usr/bin/env python3
"""National G0-only crag COVER discovery: Commons search, Wikidata, Openverse.

Exactly two deterministic shards; images are only metadata/review candidates.
No G1 mutations, image downloads, source scraping, or automatic publication.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from collections import Counter
import html
import json
import re
import threading
import time
import unicodedata
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

CURATED_SCHEMA = "cimabecco.climbing-curated-public.v1"
SCHEMA = "cimabecco.climbing-cover-national-candidates-g0.v1"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
OPENVERSE_API = "https://api.openverse.org/v1/images/"
UA = "CimaBeccoCoverResearch/1.0 (https://www.cimabecco.it; metadata-only; editorial review)"
MAX_RESPONSE_BYTES = 2_500_000
STOP = {"falesia", "falesie", "climbing", "crag", "crags", "rock", "wall",
        "parete", "palestra", "arrampicata", "del", "della", "di", "da", "la",
        "al", "alla", "il", "in", "dei", "the", "mount", "monte", "passo",
        "pietra", "rocca", "sasso", "sassi", "de", "des", "delle"}
ROCK_TERMS = {"falesia", "crag", "cliff", "boulder", "climbing", "climb",
              "parete", "roccia", "palestra", "kletter", "felsen", "fels",
              "rock", "rocks", "wall", "climbingwall", "escalade"}
NON_ROCK_HINTS = {"road", "strada", "station", "stazione", "hotel",
                  "church", "chiesa", "vigneto", "vineyard", "street",
                  "restaurant", "ristorante", "parking", "parcheggio",
                  "train", "treno", "insect", "butterfly", "beetle"}
ALLOWED_OPENVERSE = {"by", "by-sa", "cc0", "pdm", "publicdomain"}
API_COUNTS = Counter()
API_LOCK = threading.Lock()
# Shared pacing across Commons, Wikidata and Openverse on each runner.
REQUEST_SPACING_SECONDS = 1.0
NEXT_REQUEST_AT = 0.0


def clean(text: object) -> str:
    value = html.unescape(re.sub(r"<[^>]*>", " ", str(text or "")))
    return re.sub(r"\s+", " ", value).strip()[:250]


def tokens(value: object) -> list[str]:
    flat = unicodedata.normalize("NFKD", str(value or "").lower())
    flat = "".join(ch for ch in flat if not unicodedata.combining(ch))
    return re.findall(r"[a-z0-9]+", flat)


def meaningful(value: object) -> set[str]:
    return {t for t in tokens(value) if len(t) >= 3 and t not in STOP}


def title_match(name: str, title: str) -> tuple[int, str]:
    """Metadata rank only: even score 100 NEVER means photo identity."""
    a, b = meaningful(name), meaningful(title)
    if not a or not b:
        return 0, "missing-name-evidence"
    shared = len(a & b)
    if a.issubset(b):
        score = 80
        label = "title-all-name-tokens"
    elif shared >= 2 and shared / len(a) >= .6:
        score = 55
        label = "title-multiple-name-tokens"
    elif shared >= 1:
        score = 22
        label = "title-partial-name"
    else:
        return 0, "name-not-in-title"
    terms = set(tokens(title))
    if terms & ROCK_TERMS:
        score += 12
    if terms & NON_ROCK_HINTS:
        score -= 45
        label += "-non-rock-warning"
    return max(0, score), label


def safe_https(value: object) -> str | None:
    if isinstance(value, str) and value.startswith("https://") and len(value) < 2048:
        return value
    return None


def request_json(endpoint: str, params: dict, provider: str, *, timeout=10) -> dict:
    url = endpoint + ("&" if "?" in endpoint else "?") + urlencode(params)
    req = Request(url, headers={
        "User-Agent": UA, "Accept": "application/json",
    })
    global NEXT_REQUEST_AT
    with API_LOCK:
        pause = max(0.0, NEXT_REQUEST_AT - time.monotonic())
        if pause:
            time.sleep(pause)
        NEXT_REQUEST_AT = time.monotonic() + REQUEST_SPACING_SECONDS
        API_COUNTS[provider + "_requests"] += 1
    try:
        with urlopen(req, timeout=timeout) as response:
            if response.status != 200:
                raise ValueError("Non-200 " + provider)
            body = response.read(MAX_RESPONSE_BYTES + 1)
        if len(body) > MAX_RESPONSE_BYTES:
            raise ValueError("Oversize " + provider)
        result = json.loads(body)
        if not isinstance(result, dict):
            raise ValueError("Non-object " + provider)
        return result
    except (HTTPError, URLError, TimeoutError, OSError, ValueError):
        with API_LOCK:
            API_COUNTS[provider + "_failures"] += 1
        raise


def license_metadata(ext: dict) -> tuple[str, str, str]:
    def field(name: str) -> str:
        value = ext.get(name)
        return clean(value.get("value", "") if isinstance(value, dict) else "")
    return field("LicenseShortName"), field("LicenseUrl"), field("Artist")


def commons_image(item: dict, name: str, signal: str, qid: str | None = None) -> dict | None:
    page_title = item.get("title") or ""
    if not page_title.startswith("File:"):
        return None
    filename = page_title.removeprefix("File:")
    if not filename.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
        return None
    imageinfo = (item.get("imageinfo") or [None])[0]
    if not isinstance(imageinfo, dict):
        return None
    source = safe_https(imageinfo.get("descriptionurl"))
    if not source or "commons.wikimedia.org/wiki/File:" not in source:
        return None
    license_name, license_url, artist = license_metadata(imageinfo.get("extmetadata") or {})
    score, match = title_match(name, filename)
    if signal in ("wikidata-p18", "wikidata-p373-category"):
        score = max(score, 45)
        match = signal + "-unverified-identity"
    elif score < 30:
        # Text-search can match hidden descriptions even for irrelevant filenames.
        return None
    return {
        "provider": "commons", "providerId": filename,
        "title": filename, "sourceUrl": source,
        "thumbnailUrl": safe_https(imageinfo.get("thumburl")),
        "author": artist or clean(imageinfo.get("user")),
        "license": license_name or "not-specified",
        "licenseUrl": safe_https(license_url),
        "licenseDeclaredOnly": True,
        "signal": signal, "wikidataCandidateQid": qid,
        "titleMatch": match, "rank": score,
        "rightsVerified": False, "depictsCragVerified": False,
        "publicationAllowed": False,
    }


def commons_name_search(name: str) -> list[dict]:
    doc = request_json(COMMONS_API, {
        "action": "query", "format": "json", "formatversion": "2",
        "generator": "search", "gsrsearch": '"' + name[:90] + '"',
        "gsrnamespace": "6", "gsrlimit": "12",
        "prop": "imageinfo", "iiprop": "url|extmetadata|user",
        "iiurlwidth": "480", "iilimit": "1",
    }, "commons", timeout=13)
    return [p for p in doc.get("query", {}).get("pages", []) if isinstance(p, dict)]


def commons_file_lookup(filenames: list[str]) -> list[dict]:
    files = sorted({f.strip() for f in filenames if f and len(f) < 160})[:6]
    if not files:
        return []
    doc = request_json(COMMONS_API, {
        "action": "query", "format": "json", "formatversion": "2",
        "titles": "|".join("File:" + f for f in files),
        "prop": "imageinfo", "iiprop": "url|extmetadata|user",
        "iiurlwidth": "480", "iilimit": "1", "redirects": "1",
    }, "commons", timeout=13)
    return [p for p in doc.get("query", {}).get("pages", []) if isinstance(p, dict)]


def wikidata_candidates(name: str) -> tuple[list[str], str | None, str | None]:
    """Wikidata is a NAME SUGGESTION: no verified CimaBecco identity crosswalk."""
    doc = request_json(WIKIDATA_API, {
        "action": "wbsearchentities", "format": "json", "language": "it",
        "search": name[:90], "limit": "5", "type": "item",
    }, "wikidata", timeout=10)
    norm = tokens(name)
    matched = [x for x in doc.get("search", [])
               if isinstance(x, dict) and tokens(x.get("label")) == norm
               and re.fullmatch(r"Q\d+", str(x.get("id", "")))]
    if not matched:
        return [], None, None
    qid = matched[0]["id"]
    entity_doc = request_json(WIKIDATA_API, {
        "action": "wbgetentities", "format": "json", "ids": qid, "props": "claims",
    }, "wikidata", timeout=10)
    claims = (entity_doc.get("entities", {}).get(qid, {}) or {}).get("claims", {})
    def strings(prop: str, limit: int) -> list[str]:
        values = []
        for claim in claims.get(prop, [])[:limit]:
            item = claim.get("mainsnak", {}).get("datavalue", {}).get("value")
            if isinstance(item, str) and item.strip():
                values.append(item.strip())
        return values
    return strings("P18", 3), (strings("P373", 1) or [None])[0], qid


def commons_category_lookup(category: str) -> list[str]:
    doc = request_json(COMMONS_API, {
        "action": "query", "format": "json",
        "list": "categorymembers",
        "cmtitle": "Category:" + category.removeprefix("Category:"),
        "cmtype": "file", "cmlimit": "7",
    }, "commons", timeout=10)
    return [v.get("title", "")[5:] for v in doc.get("query", {}).get("categorymembers", [])
            if v.get("title", "").startswith("File:")]


def openverse_name_search(name: str, limit=6) -> list[dict]:
    # Only open licenses that permit commercial reuse. Search is G0 only.
    doc = request_json(OPENVERSE_API, {
        "q": name[:85] + " climbing rock",
        "page_size": str(min(limit + 4, 12)), "mature": "false",
        "license_type": "commercial",
    }, "openverse", timeout=8)
    out = []
    for item in doc.get("results", []):
        if not isinstance(item, dict):
            continue
        license_code = str(item.get("license", "")).lower()
        if license_code not in ALLOWED_OPENVERSE:
            continue
        title = clean(item.get("title"))
        score, match = title_match(name, title)
        if score < 30:  # no generic hiking, unrelated photos or random street images
            continue
        source = safe_https(item.get("foreign_landing_url"))
        thumb = safe_https(item.get("thumbnail"))
        if not source:
            continue
        out.append({
            "provider": "openverse", "providerId": str(item.get("id") or source),
            "title": title, "sourceUrl": source, "thumbnailUrl": thumb,
            "author": clean(item.get("creator")),
            "license": str(item.get("license") or "") + "-" + str(item.get("license_version") or ""),
            "licenseUrl": safe_https(item.get("license_url")),
            "originSource": clean(item.get("source")),
            "licenseDeclaredOnly": True,
            "signal": "openverse-name-search", "titleMatch": match, "rank": score,
            "rightsVerified": False, "depictsCragVerified": False,
            "publicationAllowed": False,
        })
        if len(out) >= limit:
            break
    return out


def valid_sites(catalog: dict) -> list[dict]:
    if (catalog.get("schema") != CURATED_SCHEMA or catalog.get("qualityGate") != "G1"
            or catalog.get("publicationEnabled") is not True):
        raise ValueError("Use the existing published climbing G1 manifest")
    sites = []
    for item in catalog.get("records", []):
        point = item.get("point") or {}
        if item.get("kind") == "site" and item.get("id", "").startswith("cragguide:") \
                and isinstance(item.get("name"), str) and any(x.isalpha() for x in item["name"]) \
                and isinstance(point.get("lat"), (float, int)) \
                and isinstance(point.get("lon"), (float, int)):
            sites.append({"siteId": item["id"], "name": item["name"],
                          "lat": point["lat"], "lon": point["lon"]})
    return sorted(sites, key=lambda x: x["siteId"])


def discover_site(site: dict, openverse_enabled: bool = True) -> dict:
    result, errors = [], []
    def add(items: list[dict]) -> None:
        result.extend(items)
    try:
        add([p for row in commons_name_search(site["name"])
             if (p := commons_image(row, site["name"], "commons-name-search"))])
    except (HTTPError, URLError, TimeoutError, OSError, ValueError) as e:
        errors.append("commons:" + type(e).__name__ +
                      (str(e.code) if isinstance(e, HTTPError) else ""))
    try:
        files, category, qid = wikidata_candidates(site["name"])
        from_category = False
        if category and len(category) < 140 and not files:
            try:
                files = commons_category_lookup(category)[:5]
                from_category = True
            except (HTTPError, URLError, TimeoutError, OSError, ValueError) as e:
                errors.append("commons-category:" + type(e).__name__ +
                              (str(e.code) if isinstance(e, HTTPError) else ""))
        if files:
            source = "wikidata-p373-category" if from_category else "wikidata-p18"
            # Category results do NOT mean every photograph is the actual crag.
            add([p for row in commons_file_lookup(files)
                 if (p := commons_image(row, site["name"], source, qid=qid))])
    except (HTTPError, URLError, TimeoutError, OSError, ValueError) as e:
        errors.append("wikidata:" + type(e).__name__ +
                      (str(e.code) if isinstance(e, HTTPError) else ""))
    if openverse_enabled:
        try:
            add(openverse_name_search(site["name"]))
        except (HTTPError, URLError, TimeoutError, OSError, ValueError) as e:
            errors.append("openverse:" + type(e).__name__ +
                          (str(e.code) if isinstance(e, HTTPError) else ""))
    # Deduplicate Commons photos discovered via both Wikidata and name search;
    # de-dupe Openverse records pointing to the same Commons file.
    unique = {}
    for c in result:
        original = c["sourceUrl"].split("?", 1)[0].lower()
        if "commons.wikimedia.org/wiki/file:" in original:
            key = "commons:" + original.split("file:", 1)[1]
        else:
            key = c["provider"] + ":" + c["providerId"].lower()
        prior = unique.get(key)
        if prior is None or c["rank"] > prior["rank"]:
            unique[key] = c
    return {"siteId": site["siteId"], "name": site["name"],
            "point": {"lat": site["lat"], "lon": site["lon"]},
            "candidates": sorted(unique.values(), key=lambda x: (-x["rank"], x["provider"], x["providerId"]))[:15],
            "requestErrors": errors, "approvalRequired": True}


def build_shard(catalog: dict, shard: int, shard_count: int = 2,
                *, workers: int = 4, openverse_budget: int = 70,
                limit_sites: int | None = None) -> dict:
    if shard_count != 2 or shard not in (0, 1):
        raise ValueError("Exactly two separate national cover batches")
    sites = valid_sites(catalog)
    scoped = [s for index, s in enumerate(sites) if index % shard_count == shard]
    if limit_sites is not None:
        scoped = scoped[:limit_sites]
    # Openverse's anonymous daily rate limit means query a bounded number
    # per runner. It is an OPTIONAL secondary source, not a precondition.
    openverse_ids = {s["siteId"] for s in scoped[:max(0, min(80, openverse_budget))]}
    with ThreadPoolExecutor(max_workers=max(1, min(4, workers))) as pool:
        future_map = {pool.submit(discover_site, s, s["siteId"] in openverse_ids): s for s in scoped}
        output = []
        for future in as_completed(future_map):
            site = future_map[future]
            try:
                output.append(future.result())
            except Exception as e:
                # The request is never silently treated as a full negative search.
                output.append({"siteId": site["siteId"], "name": site["name"],
                               "point": {"lat": site["lat"], "lon": site["lon"]},
                               "candidates": [], "requestErrors": ["unexpected:" + type(e).__name__],
                               "approvalRequired": True})
            if len(output) % 25 == 0:
                print("COVER_NATIONAL_G0_PROGRESS", shard, len(output), "/", len(scoped), flush=True)
    output.sort(key=lambda x: x["siteId"])
    counts = Counter(c["provider"] for s in output for c in s["candidates"])
    audit = {
        "allGeoreferencedSites": len(sites),
        "shard": shard, "shards": 2, "sitesScanned": len(output),
        "sitesWithAnyCandidate": sum(bool(x["candidates"]) for x in output),
        "sitesWithNoCandidates": sum(not x["candidates"] for x in output),
        "candidateAssociations": sum(len(x["candidates"]) for x in output),
        "byProvider": dict(counts),
        "sitesWithRequestErrors": sum(bool(x["requestErrors"]) for x in output),
        "openverseQueriesBudget": len(openverse_ids),
        "networkRequestCounters": dict(API_COUNTS),
    }
    return {
        "schema": SCHEMA, "qualityGate": "G0", "approvedForPublic": False,
        "publicationAllowed": False, "seoIndexable": False,
        "scope": "National cover discovery, not photo-topos",
        "audit": audit, "sites": output,
    }


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--curated", type=Path, default=Path("public/data/atlas/climbing-curated-public-v1.json"))
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--shard", type=int, required=True, choices=(0, 1))
    p.add_argument("--workers", type=int, default=1)
    p.add_argument("--request-spacing", type=float, default=1.0,
                   help="Minimum seconds between external requests within a runner")
    p.add_argument("--openverse-budget", type=int, default=70)
    p.add_argument("--limit-sites", type=int)
    args = p.parse_args()
    catalog = json.loads(args.curated.read_text(encoding="utf-8"))
    global REQUEST_SPACING_SECONDS
    if not 0.5 <= args.request_spacing <= 3.0:
        raise ValueError("Request spacing must be 0.5..3.0 seconds")
    REQUEST_SPACING_SECONDS = args.request_spacing
    report = build_shard(catalog, args.shard, workers=args.workers,
                         openverse_budget=args.openverse_budget, limit_sites=args.limit_sites)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("COVER_NATIONAL_G0_AUDIT", json.dumps(report["audit"], ensure_ascii=False), flush=True)
    if not report["audit"]["sitesScanned"]:
        raise RuntimeError("Empty crag batch: cannot audit anything")
    if report["audit"]["sitesWithRequestErrors"] == report["audit"]["sitesScanned"]:
        raise RuntimeError("Every site had network errors; archive remains review-only")


if __name__ == "__main__":
    main()
