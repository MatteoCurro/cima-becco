#!/usr/bin/env python3
"""Stage named PAT CC0 mapped alignments as GPX. Never update public assets or routes."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "data/snapshots/ferrata-trentino-cc0-gpx-v1/registry.json"
MAP_ROLE = "provincial_named_ferrata_alignment"
RADIUS = 6_371_000


def distance(a, b):
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = (math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2)
         * math.sin((lon2 - lon1) / 2) ** 2)
    return 2 * RADIUS * math.asin(math.sqrt(min(1, max(0, h))))


def stage(registry, doc):
    if (registry["license"] != "CC0-1.0" or registry["accuracyM"] != 50
            or registry["crs"] != "EPSG:25832" or doc.get("type") != "FeatureCollection"):
        raise ValueError("Unexpected PAT licence, CRS, accuracy or GDAL feature collection")
    by_class = {}
    for feature in doc["features"]:
        prop = feature["properties"]
        if prop["datafine"] not in (None, ""):
            raise ValueError("Archived PAT source feature")
        key = prop["classid"]
        if key in by_class:
            raise ValueError("Ambiguous active provincial identifier " + key)
        by_class[key] = feature
    if set(by_class) != {x["classId"] for x in registry["records"]}:
        raise ValueError("Unregistered or missing feature")
    result, report = {}, []
    for row in registry["records"]:
        key, slug = row["classId"], row["targetSlugOrCandidate"]
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError("Invalid reviewed target")
        f = by_class[key]
        props, geo = f["properties"], f["geometry"]
        expected = {"objectid": row["objectId"], "numero": row["number"], "denominaz": row["sourceName"],
                    "difficolta": row["grade"], "loc_inizio": row["sourceStartLabel"],
                    "loc_fine": row["sourceEndLabel"], "dataagg": registry["revision"] + " 00:00:00"}
        if (any(props.get(k) != v for k, v in expected.items()) or not row["grade"].startswith("EEA")
                or geo.get("type") != "LineString"):
            raise ValueError("Identity, source revision, classification or single line changed: " + key)
        coordinates = geo.get("coordinates")
        if not isinstance(coordinates, list) or not 2 <= len(coordinates) <= 5_000:
            raise ValueError("Unexpected provincial line size " + key)
        if any(not isinstance(p, list) or len(p) != 2 or not (10.4 < p[0] < 12 and 45.5 < p[1] < 46.7)
               for p in coordinates):
            raise ValueError("CRS, dimensions or bounds not as expected " + key)
        pts = [(float(f"{lon:.7f}"), float(f"{lat:.7f}")) for lon, lat in coordinates]
        steps = [distance(a, b) for a, b in zip(pts, pts[1:])]
        length, largest = sum(steps), max(steps)
        if not 100 <= length <= 10_000 or largest > 100:
            raise ValueError("Unusable mapped continuity: " + key)
        ref = row.get("sourceReference")
        offset = None
        if ref:
            if ref["role"] != "official_route_reference_not_ferrata_entry":
                raise ValueError("A tour point does not prove a cable entry")
            offset = round(min(distance(p, (ref["lng"], ref["lat"])) for p in pts))
            if offset > 1_500:
                raise ValueError("Mapped line and documented tour location conflict")
        text = f'{row["sourceName"]} · PAT {row["number"]}'
        summary = (f'Allineamento cartografico provinciale, fonte {registry["source"]}, revisione '
                   f'{registry["revision"]}, CC0 1.0, accuratezza dichiarata 50 m. '
                   'Conversione del tracciato vettoriale, non registrazione GPS. '
                   'Non prova apertura, sicurezza, continuità sul terreno o lunghezza dei cavi; '
                   'non include avvicinamento/rientro separati né indicazioni di percorrenza.')
        coords_xml = "\n".join(f'      <trkpt lat="{lat:.7f}" lon="{lon:.7f}"/>' for lon, lat in pts)
        gpx = (f'<?xml version="1.0" encoding="UTF-8"?>\n'
               '<gpx version="1.1" creator="Cima Becco · conversione PAT" xmlns="http://www.topografix.com/GPX/1/1">\n'
               f'  <metadata><name>{escape(text)}</name><desc>{escape(summary)}</desc>'
               f'<link href="{escape(registry["sourceMetadataUrl"], {chr(34): "&quot;"})}"><text>Fonte e licenza</text></link></metadata>\n'
               f'  <trk><name>{escape(text)}</name><type>{MAP_ROLE}</type><trkseg>\n{coords_xml}\n'
               '    </trkseg></trk>\n</gpx>\n')
        leaf = f'{slug}-{row["number"].lower()}.gpx'
        if leaf in result:
            raise ValueError("Duplicate output identity")
        result[leaf] = gpx
        report.append({"asset": leaf, "targetId": row["targetId"], "registryCode": row["number"],
                       "pointCount": len(pts), "segmentCount": 1, "mapped2dM": round(length),
                       "largestVertexStepM": round(largest), "tourPointToNearestVertexM": offset,
                       "geometryRole": MAP_ROLE, "sourceAccuracyM": 50,
                       "isGpsRecording": False, "isPublished": False, "routingAllowed": False,
                       "thirdPartyApproachOrReturnInferred": False,
                       "sourceDateIsNotCurrentOpenStatus": True,
                       "gpxSha256": hashlib.sha256(gpx.encode("utf-8")).hexdigest()})
    return result, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path, help="Local exact official PAT ZIP")
    parser.add_argument("--out", type=Path, help="Optional review folder outside public or dist; omitted = dry run")
    args = parser.parse_args()
    reg = json.loads(REGISTRY.read_text(encoding="utf-8"))
    digest = hashlib.sha256()
    if args.archive.stat().st_size != reg["archiveBytes"]:
        raise ValueError("New archive size; review new official revision explicitly")
    with args.archive.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    if digest.hexdigest() != reg["archiveSha256"]:
        raise ValueError("New archive hash; review new official revision explicitly")
    ids = [row["classId"] for row in reg["records"]]
    if not all(re.fullmatch(r"tur006_[A-Z0-9]+", x) for x in ids):
        raise ValueError("Invalid PAT class identifier")
    where = "datafine IS NULL AND classid IN (" + ",".join(repr(x) for x in ids) + ")"
    features = subprocess.run(
        ["ogr2ogr", "-f", "GeoJSON", "/vsistdout/", f"/vsizip/{args.archive.resolve()}",
         "-s_srs", reg["crs"], "-t_srs", "EPSG:4326", "-lco", "COORDINATE_PRECISION=7",
         "-where", where, "-select", "objectid,classid,numero,denominaz,difficolta,loc_inizio,loc_fine,dataagg,datafine"],
        check=True, stdout=subprocess.PIPE, timeout=60,
    )
    files, report = stage(reg, json.loads(features.stdout))
    if args.out:
        out = args.out.resolve()
        if any(p == out or p in out.parents for p in (ROOT / "public", ROOT / "dist")):
            raise ValueError("Review-only outputs cannot be written into public or dist")
        out.mkdir(parents=True, exist_ok=True)
        for name, gpx in files.items():
            (out / name).write_bytes(gpx.encode("utf-8"))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
