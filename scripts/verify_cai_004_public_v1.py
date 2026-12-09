#!/usr/bin/env python3
"""Read-only acceptance check for the exact CAI 004 pack; no deployment or writes."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.cimabecco.it"
SAMPLES = ("osm-hiking-11053105", "osm-hiking-15885822",
           "osm-hiking-19626473", "osm-hiking-18642708")


class PageMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonicals = []
        self.noindex = False

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "link" and "canonical" in info.get("rel", "").split():
            self.canonicals.append(info.get("href"))
        if tag == "meta" and info.get("name", "").lower() == "robots":
            self.noindex |= "noindex" in info.get("content", "").lower()


def require(value, message):
    if not value:
        raise ValueError(message)


def pack(repo):
    preview = json.loads((repo / "docs/data/CAI_BULK_004_PREVIEW_MANIFEST.json").read_bytes())
    match = [row for row in preview["batches"] if row["id"] == "004"]
    require(len(match) == 1 and match[0]["count"] == 400, "Expected exactly one batch of 400")
    result = {}
    for part in match[0]["parts"]:
        require(re.fullmatch(r"new-routes-bulk-004-part-[0-9]{2}\.json\.gz", part["file"]),
                "Invalid pack filename")
        data = (repo / "data/osm2cai" / part["file"]).read_bytes()
        require(hashlib.sha256(data).hexdigest() == part["sha256"], "Pack SHA mismatch: " + part["file"])
        rows = json.loads(gzip.decompress(data))
        require(len(rows) == part["count"], "Pack shard count mismatch")
        for row in rows:
            slug = row["slug"]
            require(re.fullmatch(r"osm-hiking-[1-9]\d*", slug) and slug not in result, "Invalid or duplicate slug")
            require(isinstance(row.get("coordinates"), list) and len(row["coordinates"]) >= 10, "Invalid pack geometry")
            result[slug] = row["coordinates"]
    require(len(result) == 400 and set(SAMPLES) <= result.keys(), "Pack identity mismatch")
    return result


def read_public(path, dist=None):
    if dist is not None:
        p = dist / (path[1:] + ("index.html" if path.endswith("/") else ""))
        return (200, p.read_bytes()) if p.is_file() else (404, b"")
    req = Request(SITE + path, headers={"User-Agent": "CimaBecco-release-check/1.0", "Cache-Control": "no-cache"})
    try:
        with urlopen(req, timeout=20) as res:
            require(res.geturl() == SITE + path, "Unexpected redirect: " + path)
            data = res.read(20_000_001)
            require(len(data) <= 20_000_000, "Response too large: " + path)
            return res.status, data
    except HTTPError as e:
        if e.code == 404:
            return 404, b""
        raise


def verify(expected, read, should_be_present, preserve=()):
    def body(path):
        status, data = read(path)
        require(status == 200, f"HTTP {status}: {path}")
        return data

    manifest = json.loads(body("/data/routes-manifest.json"))
    lookup = manifest["lookup"]
    require(len(lookup) == manifest["routeCount"], "Manifest routeCount/lookup mismatch")
    known = set(expected)
    index = json.loads(body("/data/cai-new-trails-v1.json"))
    index_hits = [row["slug"] for row in index if row["slug"] in known]
    found_index = set(index_hits)
    require(len(index_hits) == len(found_index), "Duplicate slug in CAI titles index")
    found_lookup = known.intersection(lookup)
    locs = (item.text for item in ET.fromstring(body("/sitemap.xml")).iterfind(".//{*}url/{*}loc"))
    found_sitemap = {loc[len(SITE + "/route/"):-1] for loc in locs if loc
                     and loc.startswith(SITE + "/route/") and loc.endswith("/")} & known
    preserve_missing = sorted(set(preserve) - lookup.keys())
    target = known if should_be_present else set()
    require(not preserve_missing, "Previously public routes removed: " + ", ".join(preserve_missing[:10]))

    def check_membership(label, observed):
        missing = sorted(target - observed)
        unwanted = sorted(observed - target)
        require(not missing and not unwanted,
                f"{label}: found {len(observed)}/400, missing {missing[:8]}, unexpected {unwanted[:8]}")

    check_membership("manifest", found_lookup)
    check_membership("CAI titles index", found_index)
    check_membership("sitemap", found_sitemap)

    exact = {}
    files = set()
    if should_be_present:
        needed = {lookup[slug] for slug in known}
        for tile in manifest["tiles"]:
            if tile["id"] not in needed:
                continue
            files.update("/data/" + name for name in tile["files"]
                         if re.fullmatch(r"routes-tiles/" + re.escape(tile["id"]) + r"_9\d{2}\.json", name)
                         and re.fullmatch(r"it_\d+_\d+", tile["id"]))
        require(bool(files), "No matching CAI route tiles")

        def tile_rows(path):
            tile_id = path.rsplit("/", 1)[1].rsplit("_", 1)[0]
            return tile_id, json.loads(body(path))["routes"]

        with ThreadPoolExecutor(max_workers=4) as pool:
            for tile_id, rows in pool.map(tile_rows, sorted(files)):
                for row in rows:
                    slug = row["slug"]
                    if slug not in known:
                        continue
                    require(slug not in exact, "Duplicate route geometry: " + slug)
                    require(lookup[slug] == tile_id, "Route lookup points to a different tile: " + slug)
                    require(row.get("coordinates") == expected[slug], "Different geometry: " + slug)
                    require(row.get("activity") == "hike" and row.get("caiDifficulty") in ("T", "E", "EE"),
                            "Missing CAI classification: " + slug)
                    exact[slug] = True
        check_membership("tile geometries", set(exact))

    def check_page(slug):
        path = "/route/" + slug + "/"
        status, data = read(path)
        require(status == (200 if should_be_present else 404), f"Unexpected HTTP {status}: {path}")
        if should_be_present:
            m = PageMeta()
            m.feed(data.decode())
            require(m.canonicals == [SITE + path] and not m.noindex, "Not a canonical indexable page: " + path)
        return status

    with ThreadPoolExecutor(max_workers=4) as pool:
        status = list(pool.map(check_page, SAMPLES))
    return dict(expected="present" if should_be_present else "absent", totalPublicRoutes=len(lookup),
                catalog=len(found_lookup), titles=len(found_index), sitemap=len(found_sitemap),
                exactGeometries=len(exact), fetchedTiles=len(files), existingRoutesPreserved=len(set(preserve)),
                samplePages=dict(zip(SAMPLES, status)),
                scope="Catalog data, sitemap and four URLs; not visual rendering, GPX download or trail opening")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--expect", choices=("present", "absent"), required=True)
    p.add_argument("--dist", type=Path, help="Read a generated preview locally instead of the public domain")
    p.add_argument("--preserve-manifest", type=Path, help="Optional before-release manifest to protect prior IDs")
    args = p.parse_args()
    prior = json.loads(args.preserve_manifest.read_bytes())["lookup"] if args.preserve_manifest else ()
    print(json.dumps(verify(pack(ROOT), lambda path: read_public(path, args.dist),
                            args.expect == "present", prior), indent=2))
