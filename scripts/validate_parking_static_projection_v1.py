#!/usr/bin/env python3
"""Fail-closed gate before copying source-only national parking JSON shards to Pages.

Read-only validation; NEVER reclassifies a parking lot as a verified access.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import re

MANIFEST_SCHEMA = "cimabecco.osm-parking-public-projection.g0.v1"
CELL_NAME = re.compile(r"^lat[+-][0-9]{3,}_lon[+-][0-9]{3,}\.part-[0-9]{3}\.json$")
SOURCE_ID = re.compile(r"^osm:(node|way):[1-9][0-9]*$")
ACCEPTED_METHOD = {
    "mapped_node_not_entrance", "polygon_interior_not_entrance"
}
ACCEPTED_ACCESS = {"reported_public", "permissive", "unknown"}


def validate(directory: Path, parking_report: Path) -> dict:
    if not directory.is_dir() or not parking_report.is_file():
        raise ValueError("Missing national G0 parking data")
    manifest = json.loads((directory/"manifest.json").read_text())
    source = json.loads(parking_report.read_text())
    if manifest.get("schema") != MANIFEST_SCHEMA or manifest.get("qualityGate") != "G0" or not manifest.get("sourceOnly"):
        raise ValueError("Wrong source-only parking projection contract")
    if (source.get("schema") != "cimabecco.osm-parking-source.g0.v1" or
        manifest.get("sourcePbfSha256") != source.get("sourcePbfSha256") or
        manifest.get("sourceSnapshot") != source.get("sourceSnapshot")):
        raise ValueError("Source snapshot does not match parking manifest")
    pages = manifest.get("cells")
    if not isinstance(pages,list) or not pages:
        raise ValueError("No parking shards")
    expected_files = {"manifest.json"}
    all_ids = set()
    counts = Counter()
    for entry in pages:
        fname = entry.get("file")
        if (not isinstance(fname,str) or not CELL_NAME.fullmatch(fname)
            or not fname.startswith(str(entry.get("cell"))+".part-")):
            raise ValueError("Invalid shard filename")
        if fname in expected_files:
            raise ValueError("Duplicate shard filename")
        expected_files.add(fname)
        path = directory/fname
        if (not path.is_file() or path.stat().st_size>1_500_000 or
            path.stat().st_size<5 or path.stat().st_size!=entry.get("sizeBytes")):
            raise ValueError("Missing/oversized parking shard: "+fname)
        doc = json.loads(path.read_text(encoding="utf-8"))
        if doc.get("schema") != MANIFEST_SCHEMA or not isinstance(doc.get("items"),list):
            raise ValueError("Unexpected parking cell schema")
        if len(doc["items"]) != entry.get("count"):
            raise ValueError("Parking cell count mismatch")
        for item in doc["items"]:
            ident = item.get("id")
            if not isinstance(ident,str) or not SOURCE_ID.fullmatch(ident):
                raise ValueError("Unexpected source ID")
            if ident in all_ids:
                raise ValueError("Duplicate OSM source ID across cells")
            all_ids.add(ident)
            if item.get("accessClass") not in ACCEPTED_ACCESS:
                raise ValueError("Restricted parking in public data: "+ident)
            if item.get("pointMethod") not in ACCEPTED_METHOD:
                raise ValueError("Unverified map point: "+ident)
            if (not isinstance(item.get("lat"),(int,float)) or
                not isinstance(item.get("lng"),(int,float)) or
                not 35<=item["lat"]<=48 or not 6<=item["lng"]<=19):
                raise ValueError("Out-of-Italy parking candidate")
            counts[item["accessClass"]] += 1
    files={p.name for p in directory.iterdir() if p.is_file()}
    if (files != expected_files or len(pages) != len(expected_files)-1 or
        len({x["cell"] for x in pages}) != manifest.get("cellCount") or
        len(pages) != manifest.get("shardCount")):
        raise ValueError("Missing/extra parking shard files")
    if (len(all_ids) != manifest.get("totalCandidatePoints") or
        len(all_ids) != source.get("candidatePoints") or
        manifest.get("verifiedParkingToTrailheadLinks") != 0):
        raise ValueError("National parking coverage mismatch or false verified access")
    return {
        "sourceSnapshot": source["sourceSnapshot"],
        "sourcePbfSha256": source["sourcePbfSha256"],
        "totalSourceG0ParkingCandidates": len(all_ids),
        "cellCount": manifest["cellCount"],
        "shardCount": len(pages),
        "accessTypes": dict(sorted(counts.items())),
        "publishedAsVerifiedAccess": False,
        "seoIndexable": False,
    }


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory",type=Path,required=True)
    parser.add_argument("--parking-report",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    args=parser.parse_args()
    if args.report.exists():
        raise FileExistsError("Report exists")
    report=validate(args.directory,args.parking_report)
    args.report.parent.mkdir(parents=True,exist_ok=True)
    args.report.write_text(json.dumps(report,indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
