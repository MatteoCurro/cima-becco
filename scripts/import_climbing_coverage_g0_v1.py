#!/usr/bin/env python3
"""Bounded, incremental G0 geographic coverage of climbing districts/crags (§13).

Multiple OSM cells + paginated OpenBeta leaf areas. All output remains in build/
(ignored by Git), is G0 and never writes to public/data or SEO.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re

if __package__:
    from .import_climbing_areas_g0_v1 import (
        LICENCES, fetch_osm, fetch_openbeta, minimal_openbeta_snapshot,
        minimal_osm_snapshot, normalize_batch, parse_bbox
    )
else:
    from import_climbing_areas_g0_v1 import (
        LICENCES, fetch_osm, fetch_openbeta, minimal_openbeta_snapshot,
        minimal_osm_snapshot, normalize_batch, parse_bbox
    )

# Independent small cells; these are acquisition windows, not administrative
# boundaries, verified itineraries or claims about all rock faces in the region.
CELLS = {
    "arco_sarca": (45.87, 10.82, 45.99, 11.03),
    "val_di_mello": (46.19, 9.54, 46.28, 9.72),
    "cadore": (46.40, 12.10, 46.51, 12.32),
    "gran_paradiso": (45.46, 7.19, 45.58, 7.41),
    "brenta": (46.12, 10.83, 46.23, 11.03),
}
DEFAULT = ("arco_sarca", "val_di_mello", "cadore", "gran_paradiso")
STAMP = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)\Z")


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")


def digest(data):
    return sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def content_signature(record):
    """A new retrieval timestamp is not a changed fact."""
    facts = {k: v.get("value") for k, v in record.get("facts", {}).items()}
    return digest({"id": record["id"], "kind": record["kind"],
                   "name": record["name"], "geo": record["geo"],
                   "sourceIds": record["sourceIds"], "facts": facts,
                   "sourceHierarchyTokens": record.get("sourceHierarchyTokens"),
                   "relations": [{k: v for k, v in rel.items()
                                  if k in ("type", "targetId", "sourceId", "method")}
                                 for rel in record.get("relations", [])]})


def load_previous(path):
    if path is None:
        return {}
    payload = json.loads(path.read_text(encoding="utf8"))
    if payload.get("schemaVersion") != 1 or not isinstance(payload.get("records"), list):
        raise ValueError("Previous snapshot must be schemaVersion 1 and contain records array")
    previous = {}
    for r in payload["records"]:
        if (not isinstance(r, dict) or not isinstance(r.get("id"), str)
                or r["id"] in previous or r.get("quality", {}).get("gate") != "G0"
                or r.get("quality", {}).get("publishable") is not False):
            raise ValueError("Previous G0 snapshot has duplicate IDs or unsafe records")
        previous[r["id"]] = r
    return previous


def reconcile(existing, batches):
    """No cross-provider merges or silent identity changes; retain earlier source records."""
    kept = dict(existing)
    seen_now = {}
    review = []
    per_source = Counter()
    new = updated = unchanged = 0
    for scope, records in batches:
        for record in records:
            sid = record["id"]
            per_source[record["source"]["provider"]] += 1
            if sid in seen_now:
                prev_scope, previous = seen_now[sid]
                if content_signature(previous) != content_signature(record):
                    review.append({"id": sid, "reason": "cross_batch_conflict",
                                   "firstScope": prev_scope, "secondScope": scope,
                                   "firstSignature": content_signature(previous),
                                   "secondSignature": content_signature(record)})
                continue
            seen_now[sid] = (scope, record)
            if sid not in kept:
                kept[sid] = record
                new += 1
            elif content_signature(kept[sid]) != content_signature(record):
                review.append({"id": sid, "reason": "changed_existing_source_facts",
                               "scope": scope, "previousSignature": content_signature(kept[sid]),
                               "newSignature": content_signature(record)})
                updated += 1
                # Deliberate fail-closed: retain original facts, require review.
            else:
                unchanged += 1

    # A shared name does not make two distinct source IDs equivalent.
    by_slug = {}
    for rec in kept.values():
        slug = rec.get("slugCandidate")
        if slug:
            by_slug.setdefault(slug, []).append(rec["id"])
    for slug, ids in sorted(by_slug.items()):
        if len(ids) > 1:
            review.append({"reason": "slug_collision", "slugCandidate": slug,
                           "sourceIds": sorted(ids), "requiresDisambiguation": True})
    review.sort(key=lambda r: (r["reason"], str(r.get("id") or r.get("slugCandidate"))))
    return (sorted(kept.values(), key=lambda r: r["id"]), review,
            {"new": new, "changedHeldForReview": updated, "unchanged": unchanged,
             "notObservedThisBatchPreserved": len(set(existing) - set(seen_now)),
             "duplicateIdsBetweenBatches": sum(per_source.values()) - len(seen_now),
             "sourceRecordsSeen": dict(sorted(per_source.items())),
             "uniqueIdsThisBatch": len(seen_now)})


def run(args):
    ids = [name.strip() for name in args.cells.split(",") if name.strip()]
    if len(ids) != len(set(ids)) or any(name not in CELLS for name in ids):
        raise ValueError("Unknown or repeated geographic cell")
    if len(ids) > args.max_cells or not 1 <= args.max_cells <= 5:
        raise ValueError("Cell cap 1..5 exceeded")
    if not 0 <= args.openbeta_pages <= 4 or not 1 <= args.page_size <= 50:
        raise ValueError("OpenBeta cap: 0..4 pages, 1..50 per page")
    if args.source in ("osm", "both") and not ids:
        raise ValueError("Select at least one OSM cell")
    ts = args.retrieved_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(ts):
        raise ValueError("Timestamp must be ISO UTC")
    existing = load_previous(args.previous)
    batches, source_review, provenance, raw = [], [], [], {}
    failures = []
    queried = 0

    if args.source in ("osm", "both"):
        for name in ids:
            bbox = parse_bbox(",".join(map(str, CELLS[name])))
            try:
                fixture = args.fixture_dir / ("osm_" + name + ".json") if args.fixture_dir else None
                if fixture is not None:
                    payload = json.loads(fixture.read_text(encoding="utf8"))
                    meta = {"endpoint": str(fixture), "status": "offline_fixture"}
                else:
                    payload, meta = fetch_osm(bbox)
                if not isinstance(payload.get("elements"), list):
                    raise ValueError("Invalid Overpass elements")
                records, review, report = normalize_batch(payload, None, ts)
                raw[name] = minimal_osm_snapshot(payload)
                batches.append((name, records))
                queried += 1
                source_review.extend([{**item, "scope": name} for item in review])
                provenance.append({**meta, "scope": name, "provider": "osm",
                                   "licence": LICENCES["osm"], "bbox": list(bbox),
                                   "inputElements": report["osmInput"],
                                   "acceptedG0": len(records), "sourceSha256": digest(payload)})
            except (OSError, RuntimeError, ValueError, KeyError, TypeError, json.JSONDecodeError) as err:
                failures.append({"scope": name, "provider": "osm",
                                 "reason": type(err).__name__, "details": str(err)[:300]})

    if args.source in ("openbeta", "both"):
        for page in range(args.openbeta_pages):
            offset = args.openbeta_start + page * args.page_size
            name = f"openbeta_offset_{offset:05d}"
            try:
                fixture = args.fixture_dir / ("ob_" + str(offset).zfill(5) + ".json") if args.fixture_dir else None
                if fixture is not None:
                    payload = json.loads(fixture.read_text(encoding="utf8"))
                    meta = {"endpoint": str(fixture), "status": "offline_fixture"}
                else:
                    payload, meta = fetch_openbeta(args.page_size, offset)
                if not isinstance((payload.get("data") or {}).get("areas"), list):
                    raise ValueError("Invalid OpenBeta GraphQL areas")
                records, review, report = normalize_batch(None, payload, ts)
                raw[name] = minimal_openbeta_snapshot(payload)
                batches.append((name, records))
                queried += 1
                source_review.extend([{**item, "scope": name} for item in review])
                provenance.append({**meta, "scope": name, "provider": "openbeta",
                                   "licence": LICENCES["openbeta"],
                                   "offset": offset, "pageSize": args.page_size,
                                   "inputElements": report["openbetaInput"],
                                   "acceptedG0": len(records), "sourceSha256": digest(payload)})
                # End-of-list evidence applies only to current filter & page.
                if report["openbetaInput"] < args.page_size:
                    break
            except (OSError, RuntimeError, ValueError, KeyError, TypeError, json.JSONDecodeError) as err:
                failures.append({"scope": name, "provider": "openbeta",
                                 "reason": type(err).__name__, "details": str(err)[:300]})
                break  # Never skip a failed offset to make false coverage claims.

    if not batches:
        raise RuntimeError("No valid source batches; fail-closed, no public updates")
    records, review, deltas = reconcile(existing, batches)
    review.extend(source_review)
    review.sort(key=lambda r: (r["reason"], str(r.get("id") or r.get("slugCandidate") or "")))
    if not records:
        raise RuntimeError("No identified G0 source records")
    kinds = dict(sorted(Counter(r["kind"] for r in records).items()))
    report = {
        "schemaVersion": 1, "retrievedAt": ts, "sourceScope": args.source,
        "requestedOsmCells": ids if args.source in ("osm", "both") else [],
        "sourceBatchesSucceeded": queried, "sourceBatchFailures": failures,
        "coverageCompleteForRequestedBatches": not failures,
        "notNationalCoverage": True, "normalizedG0": len(records),
        "kinds": kinds, "reviewCount": len(review),
        "reviewReasons": dict(sorted(Counter(r["reason"] for r in review).items())),
        "crossProviderMerges": 0, "publishedG1": 0, "publishedG2": 0,
        "seoPagesCreated": 0, "factsNotSilentlyOverwritten": True,
        **deltas,
    }
    args.output.mkdir(parents=True, exist_ok=True)
    dump(args.output / "normalized.json", {"schemaVersion": 1, "records": records})
    dump(args.output / "review.json", {"schemaVersion": 1, "entries": review})
    dump(args.output / "report.json", report)
    dump(args.output / "source-manifest.json", {
        "schemaVersion": 1, "retrievedAt": ts, "sources": provenance,
        "failures": failures, "outputStatus": "G0_staging_not_public",
        "sourceRecordsSha256": digest([content_signature(r) for r in records])})
    # Each source archive minimized and scoped; no personal mapper identifiers.
    for name, snap in raw.items():
        dump(args.output / ("raw-" + name + ".json"), snap)
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))
    if failures and args.require_complete:
        raise RuntimeError("One or more source batches failed; no promotion, see audit")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--source", choices=("osm", "openbeta", "both"), default="both")
    cli.add_argument("--cells", default=",".join(DEFAULT))
    cli.add_argument("--max-cells", type=int, default=4)
    cli.add_argument("--openbeta-pages", type=int, default=2)
    cli.add_argument("--openbeta-start", type=int, default=0)
    cli.add_argument("--page-size", type=int, default=25)
    cli.add_argument("--fixture-dir", type=Path)
    cli.add_argument("--previous", type=Path)
    cli.add_argument("--output", type=Path, default=Path("build/climbing-coverage-g0-v1"))
    cli.add_argument("--retrieved-at")
    cli.add_argument("--require-complete", action="store_true")
    args = cli.parse_args()
    if args.openbeta_start < 0:
        cli.error("--openbeta-start must be nonnegative")
    try:
        run(args)
    except (RuntimeError, ValueError, OSError) as err:
        cli.exit(1, str(err) + "\n")


if __name__ == "__main__":
    main()
