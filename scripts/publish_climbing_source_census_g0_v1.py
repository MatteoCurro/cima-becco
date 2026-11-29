#!/usr/bin/env python3
"""Publish a safe source-only climbing catalogue for the shared atlas map (§13).

This is a G0 map/list release, NOT a canonical crag entity or SEO page.
Only verified provider IDs + valid locator and name, no inferred routes/access.
Preserves previous valid records when sources are partially unavailable.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re

CHANNEL = "CLIMBING_SOURCE_CENSUS_MAP_G0_V1"
ALLOWED_KINDS = {
    "climbing_area": "area",
    "climbing_crag": "crag",
    "climbing_sector": "sector",
    "climbing_area_unclassified": "unclassified",
}
MAX_RECORDS = 15000


def canonical_json(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def stable_hash(obj):
    return sha256(canonical_json(obj).encode("utf-8")).hexdigest()


def source_identity(r):
    sid = r.get("id")
    s = r.get("source") or {}
    if not isinstance(sid, str):
        return None
    if sid.startswith("osm:"):
        match = re.fullmatch(r"osm:(node|way|relation):([1-9]\d{0,14})", sid)
        if not match or s.get("provider") != "osm":
            return None
        url = f"https://www.openstreetmap.org/{match[1]}/{match[2]}"
        return ("osm", url, "ODbL-1.0") if s.get("url") == url else None
    if sid.startswith("openbeta:area:"):
        uuid = sid.removeprefix("openbeta:area:")
        if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f-]{18,50}", uuid):
            return None
        url = f"https://openbeta.io/areas/{uuid}"
        if s.get("provider") != "openbeta" or s.get("url", "").lower() != url:
            return None
        return "openbeta", url, "CC0-1.0"
    return None


def normalize(r):
    if not isinstance(r, dict) or r.get("kind") not in ALLOWED_KINDS:
        return None, "outside_source_only_scope"
    if r.get("editorialStatus") != "raw" or r.get("quality", {}).get("gate") != "G0":
        return None, "quality_not_g0"
    if r.get("quality", {}).get("publishable") is not False or r.get("quality", {}).get("seoIndexable") is not False:
        return None, "unexpected_publication_flags"
    if r.get("slug") is not None or r.get("media") or r.get("alerts") or r.get("restrictions"):
        return None, "requires_editorial_review"
    provider = source_identity(r)
    if provider is None:
        return None, "invalid_provider_identity"
    name = r.get("name")
    if not isinstance(name, str) or not 2 <= len(name.strip()) <= 160:
        return None, "invalid_name"
    point = r.get("geo", {}).get("point")
    if not isinstance(point, dict):
        return None, "invalid_geography"
    lat, lon = point.get("lat"), point.get("lon")
    if any(isinstance(v, bool) or not isinstance(v, (float, int)) for v in (lat, lon)):
        return None, "invalid_geography"
    if not (35 <= lat <= 49 and 5 <= lon <= 20):
        return None, "out_of_alpine_scope"
    geo_method = r.get("geo", {}).get("pointMethod")
    if geo_method not in {"osm_node", "osm_geometry_center_not_access", "openbeta_area_metadata"}:
        return None, "unverified_locator_method"
    facts = r.get("facts") or {}
    def reported_value(key, typ):
        item = facts.get(key)
        if not isinstance(item, dict) or item.get("method") != "reported":
            return None
        value = item.get("value")
        if typ is int:
            return value if type(value) is int and 0 <= value <= 100000 else None
        return value[:250] if isinstance(value, str) else None

    kind = ALLOWED_KINDS[r["kind"]]
    identity_provider, source_url, licence = provider
    source_r = r.get("source") or {}
    if source_r.get("licence") != licence:
        return None, "licence_mismatch"
    result = {
        "id": r["id"], "kind": kind, "name": name.strip(),
        "lat": lat, "lng": lon,
        "sourceProvider": identity_provider, "sourceUrl": source_url,
        "sourceLicence": licence, "sourceCheckedAt": source_r.get("retrievedAt"),
        "pointMethod": geo_method,
        "rockReported": reported_value("rock", str),
        "exposureReported": reported_value("exposure", str),
        "routesCountReported": reported_value("routesCountReported", int),
        "qualityGate": "G0", "sourceOnly": True,
        "previewOnly": True, "individualPageAllowed": False,
        "seoIndexable": False, "accessVerified": False,
        "hierarchyVerified": False, "geometryVerified": False,
    }
    return result, None


def read_release(path):
    if not path or not path.is_file():
        return None
    payload = json.loads(path.read_text(encoding="utf8"))
    if (payload.get("releaseChannel") != CHANNEL
            or payload.get("sourceOnlyCatalogue") is not True
            or payload.get("seoIndexable") is not False
            or not isinstance(payload.get("records"), list)):
        raise ValueError("Previous release invalid or unsafe")
    existing = {}
    for r in payload["records"]:
        if not isinstance(r, dict) or not isinstance(r.get("id"), str) or r["id"] in existing:
            raise ValueError("Previous release duplicate/invalid IDs")
        if (r.get("qualityGate") != "G0" or r.get("individualPageAllowed") is not False
                or r.get("seoIndexable") is not False):
            raise ValueError("Previous release contains non-G0 records")
        existing[r["id"]] = r
    return payload


def merge_records(new_records, previous=None):
    existing = {r["id"]: r for r in (previous or {}).get("records", [])}
    out = dict(existing)
    review = []
    added = unchanged = changed = 0
    for r in new_records:
        old = existing.get(r["id"])
        if old is None:
            out[r["id"]] = r
            added += 1
            continue
        comparable = {k: v for k, v in r.items() if k != "sourceCheckedAt"}
        prior = {k: v for k, v in old.items() if k != "sourceCheckedAt"}
        if comparable != prior:
            changed += 1
            review.append({"id": r["id"], "reason": "changed_source_record_requires_review"})
        else:
            unchanged += 1
    return sorted(out.values(), key=lambda x: x["id"]), review, {
        "new": added, "unchanged": unchanged, "changedHeldForReview": changed,
        "previousRecordsPreserved": len(existing),
        "notObservedRetained": len(existing) - unchanged - changed,
    }


def build(source_records, previous=None, checked_at=None, *, reject_rate_limit=0.4):
    by_id, rejects = {}, []
    if not isinstance(source_records, list) or not source_records:
        raise ValueError("Empty source records; previous release retained")
    if len(source_records) > MAX_RECORDS:
        raise ValueError("Unexpected source record volume")
    for raw in source_records:
        clean, reason = normalize(raw)
        if clean is None:
            rejects.append({"id": raw.get("id") if isinstance(raw, dict) else None, "reason": reason})
            continue
        if clean["id"] in by_id:
            if by_id[clean["id"]] != clean:
                raise ValueError("Inconsistent duplicate source identity")
            continue
        by_id[clean["id"]] = clean
    if not by_id or len(rejects) / len(source_records) > reject_rate_limit:
        raise ValueError("G0 source identity or quality checks failed")
    sorted_records = [by_id[k] for k in sorted(by_id)]
    accepted, held, counts = merge_records(sorted_records, previous)
    # A current source failure does not evict past audited records.
    if len(accepted) > MAX_RECORDS:
        raise ValueError("Excessive cumulative catalog size")
    # Stable JSON on idempotent replay; current retrieval time is not a change.
    changed = (counts["new"] > 0 or previous is None)
    generated = (checked_at or datetime.now(timezone.utc).isoformat()) if changed else previous["generatedAt"]
    release = {
        "schemaVersion": 1, "releaseChannel": CHANNEL, "generatedAt": generated,
        "sourceOnlyCatalogue": True, "mapVisible": True, "seoIndexable": False,
        "individualPagesAllowed": False, "isPublishedG1": False,
        "isPublishedG2": False, "canonicalAtlasEntitiesAdded": 0,
        "recordCount": len(accepted),
        "records": accepted,
    }
    # Do not serialize fresh audit timestamps into immutable published JSON.
    audit = {"input": len(source_records), "acceptedCurrent": len(by_id),
             "rejected": len(rejects), "rejectReasons": sorted(set(x["reason"] for x in rejects)),
             "review": held, "pubG1": 0, "pubG2": 0,
             "sourceOnly": True, **counts}
    return release, audit


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--input", action="append", type=Path, required=True)
    cli.add_argument("--previous", type=Path)
    cli.add_argument("--output", type=Path, default=Path("public/data/atlas/climbing-source-census-g0-v1.json"))
    cli.add_argument("--audit-output", type=Path, default=Path("build/climbing-census-release-audit.json"))
    cli.add_argument("--checked-at")
    args = cli.parse_args()
    previous = read_release(args.previous)
    records = []
    for path in args.input:
        source = json.loads(path.read_text(encoding="utf-8"))
        if source.get("schemaVersion") != 1 or not isinstance(source.get("records"), list):
            cli.error(f"Unrecognized normalized source snapshot: {path}")
        records.extend(source["records"])
    release, audit = build(records, previous, args.checked_at)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.audit_output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(release, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
                           encoding="utf-8")
    args.audit_output.write_text(json.dumps(audit, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
                                 encoding="utf-8")
    print(json.dumps({"records": release["recordCount"], **audit}, ensure_ascii=False))


if __name__ == "__main__":
    main()
