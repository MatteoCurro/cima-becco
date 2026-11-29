#!/usr/bin/env python3
"""Inventory existing OSM ferrata relation candidates WITHOUT rereading Overpass.

Inputs are the already published route tile shards, never taken as trustworthy
physical ways or verified ferrata itineraries. Writes isolated G0 staging only.
"""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

from import_via_ferrata_g0_v1 import (
    NAME_HINT, _historical_index, _historic_review, _safety, _safe_output,
    _source_fact, SAT_SNAPSHOT,
)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public/data"
DEFAULT_OUT = ROOT / "build/via-ferrata-g0/legacy-relation-candidates-g0-v1.json"
TILE_ID = re.compile(r"^it_[0-9]+_[0-9]+$")
TILE = re.compile(r"^routes-tiles/(it_[0-9]+_[0-9]+)_[0-9]{3}\.json$")
RELATION = re.compile(r"^osm-(?:ferrata|hiking)-([1-9][0-9]*)$")
CHANNEL = "OSM_VIA_FERRATA_LEGACY_RELATION_DISCOVERY_G0_V1"


def classify(route, sat_index=None):
    """Treat a stitched legacy route strictly as a SOURCE RELATION REFERENCE."""
    if not isinstance(route, dict):
        raise ValueError("Route row is not an object")
    slug = route.get("slug")
    match = RELATION.fullmatch(slug or "")
    if match is None:
        raise ValueError("Unknown route slug format: " + str(slug))
    relation_id = int(match.group(1))
    expected_url = f"https://www.openstreetmap.org/relation/{relation_id}"
    if route.get("sourceUrl") != expected_url:
        raise ValueError("Source identity and URL disagree")
    explicit = route.get("activity") == "ferrata"
    hint = bool(NAME_HINT.search(route.get("name") or ""))
    if not explicit and not hint:
        return None
    # The legacy importer marks activity=ferrata from route=via_ferrata,
    # route=ferrata OR via_ferrata=yes. The original condition is not
    # recoverable from the tile; retain honest provenance.
    evidence = "legacy_importer_ferrata_activity" if explicit else "name_only"
    timestamp = route.get("sourceUpdatedAt")
    degree = route.get("viaFerrataScale")
    if not isinstance(degree, str) or not degree.strip():
        degree = None
    return {
        "id": f"osm:relation/{relation_id}",
        "kind": "ferrata_itinerary_candidate",
        "sourceIds": {"osmRelation": f"relation/{relation_id}"},
        "sourceUrl": expected_url,
        "legacyRouteSlug": slug,
        "nameFromSource": route.get("name") if isinstance(route.get("name"), str) else None,
        "evidence": evidence, "qualityGate": "G0",
        "technicalScaleOriginal": _source_fact(
            degree, "relation", relation_id, "via_ferrata_scale", timestamp, None),
        "caiDifficultyOriginalUnverified": route.get("caiDifficulty"),
        "sourceUpdatedAt": timestamp,
        "legacyGeometryNotUsedForConnectivity": True,
        "physicalWayIDsResolved": [],
        "itineraryGeometry": None, "technicalEntranceVerified": None,
        "technicalExitVerified": None, "approachVerified": None,
        "descentVerified": None, "summitAccessVerified": [],
        "nearbyRefugesVerified": [],
        "historicalSatCodeCandidates": _historic_review({
            "ref": route.get("trailRef") if isinstance(route.get("trailRef"), str) else ""
        }, sat_index or {}),
        "quality": _safety(),
    }


def census(manifest, data_dir=DATA, sat_index=None):
    if manifest.get("version") != 1 or not isinstance(manifest.get("tiles"), list):
        raise ValueError("Unsupported routes manifest")
    tiles = manifest["tiles"]
    if not tiles:
        raise ValueError("No legacy source route tiles")
    seen, files, candidates = {}, [], []
    counts = Counter()
    for tile in tiles:
        ident = tile.get("id")
        paths = tile.get("files")
        if (not isinstance(ident, str) or not TILE_ID.fullmatch(ident)
                or not isinstance(paths, list) or not paths
                or len(paths) != len(set(paths))):
            raise ValueError("Bad tile paths or identity")
        tile_count = 0
        for relative in paths:
            match = TILE.fullmatch(relative or "")
            if not match or match.group(1) != ident:
                raise ValueError("Path traversal/cross-tile shard denied")
            raw = (data_dir / relative).read_bytes()
            source = json.loads(raw)
            routes = source.get("routes")
            if not isinstance(routes, list):
                raise ValueError("Malformed source shard")
            files.append({"path": relative, "sha256": sha256(raw).hexdigest(),
                          "routeRows": len(routes)})
            tile_count += len(routes)
            for route in routes:
                record = classify(route, sat_index)
                slug = route["slug"]
                if slug in seen:
                    raise ValueError("Duplicate OSM route identity")
                seen[slug] = ident
                counts["inputRouteRows"] += 1
                if record:
                    record["legacyTileSourcePath"] = relative
                    candidates.append(record)
                    counts[record["evidence"]] += 1
        if tile_count != tile.get("count"):
            raise ValueError("Source tile count drift")
    if manifest.get("routeCount") != len(seen):
        raise ValueError("Source route count drift")
    if not isinstance(manifest.get("lookup"), dict) or manifest["lookup"] != seen:
        raise ValueError("Source lookup and tiles disagree")
    candidates.sort(key=lambda r: r["id"])
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "source": "OpenStreetMap via existing Cima Becco legacy OSM shards",
        "licence": "ODbL 1.0", "qualityGate": "G0",
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False,
        "physicalNetworkSourceNotPresentInLegacyTiles": True,
        "counts": {**dict(sorted(counts.items())),
                   "candidateRelations": len(candidates),
                   "verifiedOfficialFerratas": 0,
                   "newCanonicalEntities": 0},
        "sourceManifestVersion": manifest["version"],
        "sourceManifestGeneratedAt": manifest.get("generatedAt"),
        "sourceShards": files,
        "records": candidates,
    }


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-dir", type=Path, default=DATA)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--without-sat-history", action="store_true")
    args = p.parse_args(argv)
    data_dir = args.data_dir.resolve()
    manifest = json.loads((data_dir / "routes-manifest.json").read_text(encoding="utf-8"))
    sat = _historical_index(None if args.without_sat_history else SAT_SNAPSHOT)
    result = census(manifest, data_dir, sat)
    target = _safe_output(args.out)
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    target.write_text(payload, encoding="utf-8")
    print(json.dumps({"counts": result["counts"], "out": str(target)},
                     ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
