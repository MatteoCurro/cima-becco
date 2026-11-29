#!/usr/bin/env python3
"""Archive a checksum-verified Geofabrik Italy PBF as release-sized chunks.

Offline packager. This never modifies the CimaBecco public atlas or importers.
© OpenStreetMap contributors; ODbL 1.0. Geofabrik is the extract provider.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re

SOURCE_URL = "https://download.geofabrik.de/europe/italy-latest.osm.pbf"
CHECKSUM_URL = SOURCE_URL + ".md5"
READ_BYTES = 8 * 1024 * 1024


def expected_md5(checksum_file: Path) -> str:
    text = checksum_file.read_text(encoding="utf-8").strip()
    match = re.fullmatch(r"([a-fA-F0-9]{32})(?:\s+\*?italy-latest\.osm\.pbf)?", text)
    if not match:
        raise ValueError("Unexpected Geofabrik checksum sidecar format")
    return match.group(1).lower()


def package(pbf: Path, checksum_file: Path, out: Path, snapshot: str,
            chunk_size_mib: int = 700) -> dict:
    if not re.fullmatch(r"[0-9]{8}", snapshot):
        raise ValueError("Snapshot must be YYYYMMDD")
    if chunk_size_mib < 1 or chunk_size_mib > 950:
        raise ValueError("Chunk size must be between 1 and 950 MiB")
    if not pbf.is_file() or not checksum_file.is_file():
        raise FileNotFoundError("PBF and MD5 sidecar are both required")
    if out.exists() and any(out.iterdir()):
        raise FileExistsError("Output directory must be empty (fail closed)")
    out.mkdir(parents=True, exist_ok=True)

    chunk_limit = chunk_size_mib * 1024 * 1024
    expected = expected_md5(checksum_file)
    full_sha = hashlib.sha256()
    full_md5 = hashlib.md5(usedforsecurity=False)
    parts = []
    total = 0
    with pbf.open("rb") as source:
        while True:
            first = source.read(min(READ_BYTES, chunk_limit))
            if not first:
                break
            number = len(parts)
            name = f"italy-{snapshot}.osm.pbf.part-{number:03d}"
            file_sha = hashlib.sha256()
            written = 0
            with (out / name).open("xb") as target:
                buffer = first
                while buffer:
                    target.write(buffer)
                    file_sha.update(buffer)
                    full_sha.update(buffer)
                    full_md5.update(buffer)
                    written += len(buffer)
                    total += len(buffer)
                    if written == chunk_limit:
                        break
                    buffer = source.read(min(READ_BYTES, chunk_limit - written))
            parts.append({
                "file": name, "sizeBytes": written,
                "sha256": file_sha.hexdigest(),
            })
    if not parts:
        raise ValueError("Empty PBF cannot be archived")
    if full_md5.hexdigest() != expected:
        raise ValueError("Geofabrik MD5 mismatch: do not publish this snapshot")
    report = {
        "schema": "cimabecco.geofabrik-pbf-archive.v1",
        "dataset": "italy",
        "sourceUrl": SOURCE_URL,
        "checksumUrl": CHECKSUM_URL,
        "license": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors; extract by Geofabrik",
        "snapshot": snapshot,
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sourceFile": "italy-latest.osm.pbf",
        "sourceSizeBytes": total,
        "md5": full_md5.hexdigest(),
        "sha256": full_sha.hexdigest(),
        "parts": parts,
        "publicationStatus": "raw_source_archive_not_atlas_publication",
    }
    (out / "manifest.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pbf", type=Path, required=True)
    parser.add_argument("--md5", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--snapshot", required=True, help="YYYYMMDD")
    parser.add_argument("--chunk-size-mib", type=int, default=700)
    args = parser.parse_args()
    manifest = package(args.pbf, args.md5, args.out, args.snapshot,
                       args.chunk_size_mib)
    print(json.dumps({
        "sourceSizeBytes": manifest["sourceSizeBytes"],
        "sourceSHA256": manifest["sha256"],
        "partCount": len(manifest["parts"]),
        "output": str(args.out),
    }, indent=2))


if __name__ == "__main__":
    main()
