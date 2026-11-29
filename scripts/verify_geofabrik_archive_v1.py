#!/usr/bin/env python3
"""Reconstruct and verify a Geofabrik Italy PBF from immutable release parts.

No network dependencies: use with already downloaded GitHub Release assets.
"""
from __future__ import annotations

import argparse
from hashlib import sha256, md5
import json
from pathlib import Path

BUFFER_SIZE = 8 * 1024 * 1024


def reconstruct(manifest_path: Path, parts_dir: Path, destination: Path) -> dict:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema") != "cimabecco.geofabrik-pbf-archive.v1":
        raise ValueError("Unknown archive manifest schema")
    if manifest.get("dataset") != "italy":
        raise ValueError("Not an Italy source archive")
    parts = manifest.get("parts")
    if not isinstance(parts, list) or not parts:
        raise ValueError("No release parts in manifest")
    if destination.exists():
        raise FileExistsError("Refusing to overwrite existing PBF")
    destination.parent.mkdir(parents=True, exist_ok=True)
    total_sha, total_md5 = sha256(), md5(usedforsecurity=False)
    size = 0
    try:
        with destination.open("xb") as target:
            for index, item in enumerate(parts):
                name = item.get("file", "")
                if (name != f"italy-{manifest['snapshot']}.osm.pbf.part-{index:03d}"
                    or Path(name).name != name):
                    raise ValueError("Missing, unordered or unsafe release part")
                source = parts_dir / name
                if not source.is_file() or source.stat().st_size != item.get("sizeBytes"):
                    raise ValueError(f"Missing or wrong-sized release part: {name}")
                part_sha = sha256()
                with source.open("rb") as stream:
                    while data := stream.read(BUFFER_SIZE):
                        part_sha.update(data)
                        total_sha.update(data)
                        total_md5.update(data)
                        size += len(data)
                        target.write(data)
                if part_sha.hexdigest() != item.get("sha256"):
                    raise ValueError(f"SHA256 mismatch: {name}")
        if (size != manifest.get("sourceSizeBytes")
            or total_sha.hexdigest() != manifest.get("sha256")
            or total_md5.hexdigest() != manifest.get("md5")):
            raise ValueError("Reconstructed PBF checksum mismatch")
        return {"sizeBytes": size, "sha256": total_sha.hexdigest(),
                "snapshot": manifest["snapshot"], "parts": len(parts)}
    except BaseException:
        destination.unlink(missing_ok=True)
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--parts-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(reconstruct(args.manifest, args.parts_dir, args.out), indent=2))


if __name__ == "__main__":
    main()
