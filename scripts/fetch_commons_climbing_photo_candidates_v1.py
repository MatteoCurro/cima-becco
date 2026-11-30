#!/usr/bin/env python3
"""Collect geotagged Commons FILE METADATA near 60 curated G1 climbing sites.

Strictly non-publishing and non-image-downloading. Commons geosearch results
are nearby geotags, NOT verified pictures of a crag or camera viewpoints.
The generated candidate JSON can be passed to pilot_climbing_photo_engine_v1
for review-only distance + heading screening.
Docs: https://commons.wikimedia.org/wiki/Commons:Search_by_location
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

INPUT_SCHEMA = "cimabecco.climbing-photo-engine-pilot-g0.v1"
OUTPUT_SCHEMA = "cimabecco.photo-candidates-source.v1"
API = "https://commons.wikimedia.org/w/api.php"
UA = "CimaBeccoPhotoPilot/1.0 (https://www.cimabecco.it; geotag metadata quality research)"
MAX_RESPONSE = 2_000_000


def parse_commons_pages(payload: object, *, limit: int = 8) -> list[dict]:
    if not isinstance(payload, dict):
        raise ValueError("Unexpected Wikimedia API response")
    pages = payload.get("query", {}).get("pages", {})
    if not isinstance(pages, dict):
        return []
    output = []
    for page in pages.values():
        if not isinstance(page, dict) or not str(page.get("title", "")).startswith("File:"):
            continue
        coords = page.get("coordinates")
        if not isinstance(coords, list) or not coords or not isinstance(coords[0], dict):
            continue
        coordinate = coords[0]
        try:
            lat, lon = float(coordinate["lat"]), float(coordinate["lon"])
        except (ValueError, TypeError, KeyError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        infos = page.get("imageinfo")
        if not isinstance(infos, list) or not infos or not isinstance(infos[0], dict):
            continue
        metadata = infos[0].get("extmetadata") or {}
        if not isinstance(metadata, dict):
            metadata = {}
        def field(key):
            value = metadata.get(key)
            return value.get("value") if isinstance(value, dict) else None
        source_page = infos[0].get("descriptionurl")
        if not isinstance(source_page, str) or not source_page.startswith(
                "https://commons.wikimedia.org/wiki/File:"):
            continue
        title = page["title"][5:]
        output.append({
            "provider": "commons",
            "raw": {
                "commonsFile": title,
                # A Wikimedia geotag is not always a camera GPS position.
                "camera": {"lat": lat, "lon": lon},
                "coordinateRole": "unspecified_geotag",
                "headingDeg": None,
                "sourcePageUrl": source_page,
                "license": field("LicenseShortName"),
                "licenseUrl": field("LicenseUrl"),
                "originalArtistMetadata": field("Artist"),
                "uploader": infos[0].get("user"),
                "rightsVerified": False,
                "assetKind": "source-metadata-only",
            },
        })
        if len(output) >= limit:
            break
    return output


def request_json(url: str) -> dict:
    req = Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urlopen(req, timeout=20) as response:
        if response.status != 200:
            raise ValueError("Wikimedia API returned non-200")
        raw = response.read(MAX_RESPONSE + 1)
    if len(raw) > MAX_RESPONSE:
        raise ValueError("Wikimedia API response too large")
    return json.loads(raw)


def query_site(lat: float, lon: float, radius: int = 1200, limit: int = 8) -> list[dict]:
    if not 100 <= radius <= 5000 or not 1 <= limit <= 15:
        raise ValueError("Pilot search bounds exceeded")
    params = {
        "action": "query", "format": "json", "formatversion": 1,
        "generator": "geosearch", "ggsprimary": "all", "ggsnamespace": 6,
        "ggsradius": radius, "ggscoord": f"{lat:.6f}|{lon:.6f}",
        "ggslimit": limit, "prop": "coordinates|imageinfo",
        "iiprop": "url|extmetadata|timestamp|user", "iilimit": 1,
    }
    return parse_commons_pages(request_json(API + "?" + urlencode(params)),limit=limit)


def collect(pilot: dict, *, max_sites: int = 60, radius: int = 1200,
            limit: int = 8, pace_seconds: float = 0.4) -> dict:
    if pilot.get("schema") != INPUT_SCHEMA or pilot.get("approvedForPublic") is not False:
        raise ValueError("Input must be non-public 60-site G0 pilot")
    if not 1 <= max_sites <= 60:
        raise ValueError("Max 60 pilot sites")
    by_file = {}
    errors = []
    for site in pilot.get("sites", [])[:max_sites]:
        point = site.get("point", {})
        try:
            photos = query_site(float(point["lat"]), float(point["lon"]),radius,limit)
            for photo in photos:
                by_file.setdefault(photo["raw"]["commonsFile"],photo)
        except (HTTPError,URLError,TimeoutError,ValueError,KeyError,OSError) as error:
            errors.append({"siteId":site.get("siteId"),"code":type(error).__name__})
        if pace_seconds>0:
            time.sleep(pace_seconds)
    # Provider output is G0; every source requires a manual rights, visual
    # and landmark relation check regardless of metadata or distance.
    return {
        "schema": OUTPUT_SCHEMA,
        "qualityGate":"G0", "approvedForPublic":False,
        "source":"Wikimedia Commons geosearch + imageinfo (metadata only)",
        "siteQueries":min(len(pilot.get("sites",[])),max_sites),
        "candidatePhotoCount":len(by_file), "errors":errors,
        "photos":list(by_file.values()),
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pilot",type=Path,default=Path("build/climbing-photo/pilot-60.json"))
    p.add_argument("--output",type=Path,default=Path("build/climbing-photo/commons-candidates-g0.json"))
    p.add_argument("--max-sites",type=int,default=60)
    p.add_argument("--radius",type=int,default=1200)
    p.add_argument("--limit",type=int,default=8)
    args=p.parse_args()
    pilot=json.loads(args.pilot.read_text(encoding="utf-8"))
    result=collect(pilot,max_sites=args.max_sites,radius=args.radius,limit=args.limit)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:result[k] for k in ("siteQueries","candidatePhotoCount")},sort_keys=True))
    if result["siteQueries"] and len(result["errors"])>=result["siteQueries"]:
        raise ValueError("All Wikimedia Commons requests failed: no usable pilot")


if __name__=="__main__":
    main()
