#!/usr/bin/env python3
"""Read-only post-deploy check for PAT ferrata tracks; does not test the map UI."""
import argparse
import hashlib
import json
from pathlib import Path
import time
from urllib.parse import urlparse
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

ROOT = "https://www.cimabecco.it"
NS = {"gpx": "http://www.topografix.com/GPX/1/1"}


def retrieve(path, limit):
    requested = f"{ROOT}{path}?release-check={time.time_ns()}"
    with urlopen(Request(requested, headers={"Cache-Control": "no-cache"}), timeout=20) as res:
        url = urlparse(res.geturl())
        if res.status != 200 or url.scheme != "https" or url.netloc != "www.cimabecco.it" or url.path != path:
            raise ValueError(f"{path}: risposta non canonica")
        data = res.read(limit + 1)
        if len(data) > limit:
            raise ValueError(f"{path}: risposta troppo grande")
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="ferrataPatMappedGpxV1.json dallo SHA rilasciato")
    parser.add_argument("slugs", nargs="+", help="solo le ferrate del lotto appena pubblicato")
    args = parser.parse_args()
    entries = json.loads(args.manifest.read_text(encoding="utf-8"))["entries"]
    for slug in args.slugs:
        exact = [entry for entry in entries if entry["slug"] == slug]
        if len(exact) != 1:
            raise ValueError(f"{slug}: identità mancante o ambigua")
        row, = exact
        page = f"/ferrate/{slug}/"
        html = retrieve(page, 4_000_000).decode("utf-8")
        if f'<link rel="canonical" href="{ROOT}{page}">' not in html:
            raise ValueError(f"{slug}: pagina non canonica")
        gpx = retrieve("/data/ferrata-gpx/pat-trentino-v1/" + row["filename"], 512_000)
        if hashlib.sha256(gpx).hexdigest() != row["sha256"]:
            raise ValueError(f"{slug}: impronta GPX diversa dal rilascio")
        doc = ET.fromstring(gpx)
        count = len(doc.findall("./gpx:trk/gpx:trkseg/gpx:trkpt", NS))
        if doc.tag != f"{{{NS['gpx']}}}gpx" or doc.get("version") != "1.1" or count != row["pointCount"]:
            raise ValueError(f"{slug}: GPX inatteso ({count} punti)")
        print(f"{slug}: pagina e file GPX verificati, {count} punti")


if __name__ == "__main__":
    main()
