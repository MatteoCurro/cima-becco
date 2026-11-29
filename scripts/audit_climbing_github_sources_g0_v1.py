#!/usr/bin/env python3
"""Read-only G0 discovery of two public GitHub climbing inventories.

Never merges source identities, publishes facts, infers a parent from geography,
copies third-party descriptions/media, or certifies any route/sector/safety.
See docs/CLIMBING_GITHUB_REPOSITORIES_AUDIT_G0_V1.md.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import unicodedata
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OSM = ROOT / "public/data/atlas/climbing-openclimbing-all-inventory-source-g0-v1.json"
SOURCES = {
    "bertozzir": {
        "url": "https://raw.githubusercontent.com/bertozzir/falesie/main/falesie.json",
        "repo": "https://github.com/bertozzir/falesie",
        "format": "json",
    },
    "imaluris": {
        "url": "https://raw.githubusercontent.com/imaluris/FalesieInItalia-Server/main/.tmp/localDiskDb/falesia.db",
        "repo": "https://github.com/imaluris/FalesieInItalia-Server",
        "format": "jsonl",
    },
}
ROUTE_LISTS = {
    name: f"https://raw.githubusercontent.com/afeiffer/GM_GuidaFalesie/main/dati/{name}.json"
    for name in ("dolada", "erto", "frassene", "nasodibicio")
}


def norm(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def distance_m(a, b):
    rlat1, rlat2 = math.radians(a["lat"]), math.radians(b["lat"])
    dlat = rlat2 - rlat1
    dlon = math.radians(b["lon"] - a["lon"])
    z = math.sin(dlat / 2)**2 + math.cos(rlat1)*math.cos(rlat2)*math.sin(dlon / 2)**2
    return round(12742000 * math.asin(min(1, math.sqrt(z))), 1)


def read_limited(url, *, limit=200_000):
    if url not in {x["url"] for x in SOURCES.values()} | set(ROUTE_LISTS.values()):
        raise ValueError("Remote URL is not in the audited allowlist")
    with urlopen(Request(url, headers={"User-Agent": "CimaBecco-G0-source-audit/1.0"}),
                 timeout=20) as response:
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise ValueError("Source exceeds bounded download size")
    return raw


def parse_external(provider, raw):
    """Project only names/points/IDs; never descriptions, photos or personal data."""
    if provider not in SOURCES:
        raise ValueError("Unknown source")
    text = raw.decode("utf-8-sig")
    if provider == "bertozzir":
        records = json.loads(text)
        if not isinstance(records, list):
            raise ValueError("Expected Bertozzi list")
    else:
        records = []
        for line in text.splitlines():
            if not line.strip():
                continue
            row = json.loads(line)
            if isinstance(row, dict) and "$$indexCreated" not in row:
                records.append(row)
    accepted, ignored = [], Counter()
    seen = set()
    for n, row in enumerate(records, start=1):
        if not isinstance(row, dict):
            ignored["bad_record"] += 1
            continue
        if provider == "imaluris" and norm(row.get("tipo")) != "falesia":
            ignored["non_falesia_type"] += 1
            continue
        name = row.get("nome")
        lat = row.get("lat") if provider == "bertozzir" else row.get("latitudine")
        lon = row.get("lon") if provider == "bertozzir" else row.get("longitudine")
        if (not isinstance(name, str) or not name.strip()
                or type(lat) not in (int, float) or type(lon) not in (int, float)
                or not math.isfinite(lat) or not math.isfinite(lon)
                or not (35 <= lat <= 49 and 5 <= lon <= 20)):
            ignored["invalid_name_or_point"] += 1
            continue
        if provider == "imaluris" and type(row.get("id")) is int:
            external_id = f"imaluris:falesia:{row['id']}"
        else:
            # This source has NO stable object ID; the key is audit-only.
            key = f"{norm(name)}|{lat:.6f}|{lon:.6f}"
            external_id = f"bertozzir:row:{sha256(key.encode()).hexdigest()[:16]}"
        if external_id in seen:
            ignored["duplicate_source_id"] += 1
            continue
        seen.add(external_id)
        accepted.append({
            "sourceRecordId": external_id,
            "name": name.strip()[:140],
            "lat": lat, "lon": lon,
        })
    return accepted, dict(sorted(ignored.items()))


def validate_osm(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
        raise ValueError("Invalid OSM inventory")
    if payload.get("recordCount") != len(payload["records"]):
        raise ValueError("Incomplete OSM inventory")
    return [{
        "id": row["id"], "name": row["name"],
        "lat": row["lat"], "lon": row["lng"],
    } for row in payload["records"]
        if row.get("sourceKind") in ("crag", "area")
        and isinstance(row.get("name"), str)
        and type(row.get("lat")) in (int, float)
        and type(row.get("lng")) in (int, float)]


def review_candidates(external, osm):
    """Candidate search ONLY; exact name+distance is still not identity proof."""
    result = []
    for item in external:
        same_name, nearby = [], []
        for rec in osm:
            d = distance_m(item, rec)
            if norm(item["name"]) and norm(item["name"]) == norm(rec["name"]) and d <= 1000:
                same_name.append({"osmId": rec["id"], "distanceM": d,
                                  "evidence": "exact_normalized_name_and_proximity_only"})
            elif d <= 250:
                nearby.append({"osmId": rec["id"], "distanceM": d,
                               "evidence": "proximity_only_not_same_as"})
        same_name.sort(key=lambda x: (x["distanceM"], x["osmId"]))
        nearby.sort(key=lambda x: (x["distanceM"], x["osmId"]))
        result.append({
            "sourceRecordId": item["sourceRecordId"],
            "name": item["name"],
            "exactNameCandidates": same_name[:6],
            "nearbyCandidates": nearby[:6],
            "candidateOverflow": len(same_name) > 6 or len(nearby) > 6,
            "status": "review_only",
            "canonicalIdentityVerified": False,
            "parentRelationVerified": False,
        })
    return result


def audit(osm_payload, external_raw, route_list_raw=None, checked_at=None):
    osm = validate_osm(osm_payload)
    providers, suggested = {}, []
    failures = []
    for provider in SOURCES:
        raw = external_raw.get(provider)
        if raw is None:
            failures.append(provider + ":not_available")
            continue
        try:
            items, excluded = parse_external(provider, raw)
            candidates = review_candidates(items, osm)
            providers[provider] = {
                "repository": SOURCES[provider]["repo"],
                "rawSourceUrl": SOURCES[provider]["url"],
                "rawSha256": sha256(raw).hexdigest(),
                "totalValidClimbingPlaces": len(items),
                "excluded": excluded,
                "exactNameCandidateRecords": sum(bool(x["exactNameCandidates"]) for x in candidates),
                "nearbyCandidateRecords": sum(bool(x["nearbyCandidates"]) for x in candidates),
                "licenceStatus": "not_verified_for_data_reuse",
                "publicationAllowed": False,
            }
            suggested.extend({"provider": provider, **item} for item in candidates)
        except (ValueError, UnicodeError, json.JSONDecodeError) as exc:
            failures.append(f"{provider}:parse_or_schema_error:{type(exc).__name__}")
    route_lists = {}
    for name, raw in (route_list_raw or {}).items():
        if name not in ROUTE_LISTS:
            raise ValueError("Unregistered route list")
        try:
            rows = json.loads(raw.decode("utf-8-sig"))
            if not isinstance(rows, list) or not all(isinstance(x, dict) for x in rows):
                raise ValueError("Malformed route list")
            route_lists[name] = {
                "sourceUrl": ROUTE_LISTS[name],
                "rawSha256": sha256(raw).hexdigest(),
                "routeRows": len(rows),
                "withReportedGrade": sum(bool(x.get("grado")) for x in rows),
                "geometryProvided": False,
                "osmParentVerified": False,
                "publicationAllowed": False,
            }
        except (ValueError, UnicodeError, json.JSONDecodeError) as exc:
            failures.append(f"gm:{name}:parse_or_schema_error:{type(exc).__name__}")
    return {
        "channel": "CLIMBING_GITHUB_EXTERNAL_SOURCE_REVIEW_G0_V1",
        "generatedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "osmNamedCragAndAreaCount": len(osm),
        "sources": providers,
        "guideRouteLists": dict(sorted(route_lists.items())),
        "sourceErrors": failures,
        "reviewCandidateCount": len(suggested),
        "reviewCandidates": suggested,
        "sourceOnly": True,
        "qualityGate": "G0",
        "crossSourceMerges": 0,
        "verifiedSectorParents": 0,
        "publishedG1": 0, "publishedG2": 0, "seoPagesCreated": 0,
        "canonicalIdentityVerified": False,
        "publicationAllowed": False,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--inventory", type=Path, default=OSM)
    p.add_argument("--output", type=Path, default=ROOT / "build/climbing-github-external-g0/review.json")
    p.add_argument("--fetch-sources", action="store_true")
    p.add_argument("--bertozzir", type=Path)
    p.add_argument("--imaluris", type=Path)
    args = p.parse_args()
    inventory = json.loads(args.inventory.read_text(encoding="utf-8"))
    raw, guide, failures = {}, {}, []
    for name in SOURCES:
        local = getattr(args, name)
        try:
            if local is not None:
                raw[name] = local.read_bytes()
            elif args.fetch_sources:
                raw[name] = read_limited(SOURCES[name]["url"])
        except (OSError, ValueError) as exc:
            failures.append(f"{name}:download:{type(exc).__name__}")
    if args.fetch_sources:
        for name, url in ROUTE_LISTS.items():
            try:
                guide[name] = read_limited(url)
            except (OSError, ValueError) as exc:
                failures.append(f"gm:{name}:download:{type(exc).__name__}")
    report = audit(inventory, raw, guide)
    report["sourceErrors"].extend(failures)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False, sort_keys=True) + "\n",
                           encoding="utf-8")
    print(json.dumps({key: report[key] for key in
          ("osmNamedCragAndAreaCount", "reviewCandidateCount", "sourceErrors",
           "crossSourceMerges", "publishedG1", "publishedG2")}, sort_keys=True))
    if args.fetch_sources and not report["sources"] and not report["guideRouteLists"]:
        raise SystemExit("All whitelisted GitHub source downloads failed")


if __name__ == "__main__":
    main()
