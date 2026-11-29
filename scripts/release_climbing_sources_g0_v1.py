#!/usr/bin/env python3
"""Fail-closed, source-and-cell-isolated climbing G0 public census release.

A degraded OSM cell must not discard another independently complete OSM cell
or a valid OpenBeta batch. Failed cells contribute ZERO records, never partial
staging output; previous published source facts are always preserved.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from types import SimpleNamespace

if __package__:
    from . import import_climbing_coverage_g0_v1 as coverage
    from .publish_climbing_source_census_g0_v1 import build, read_release
else:
    import import_climbing_coverage_g0_v1 as coverage
    from publish_climbing_source_census_g0_v1 import build, read_release

ISO_UTC = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)\Z")


def write(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, sort_keys=True, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def source_args(provider, root, fixture_dir, ts, cells, pages, page_size):
    return SimpleNamespace(
        source=provider, cells=cells, max_cells=5,
        openbeta_pages=pages if provider == "openbeta" else 0,
        openbeta_start=0, page_size=page_size, fixture_dir=fixture_dir,
        previous=None, output=root / provider, retrieved_at=ts,
        require_complete=True,
    )


def check_source_batch(provider, root, minimum):
    report = json.loads((root / provider / "report.json").read_text(encoding="utf8"))
    normalized = json.loads((root / provider / "normalized.json").read_text(encoding="utf8"))
    if (report.get("sourceScope") != provider or report.get("sourceBatchFailures") != []
            or report.get("coverageCompleteForRequestedBatches") is not True
            or report.get("crossProviderMerges") != 0
            or report.get("publishedG1") != 0 or report.get("publishedG2") != 0
            or report.get("seoPagesCreated") != 0
            or not isinstance(normalized.get("records"), list)
            or len(normalized["records"]) != report.get("normalizedG0")
            or len(normalized["records"]) < minimum):
        raise ValueError(f"Untrusted, incomplete or insufficient {provider} batch")
    if provider == "osm" and not all(r.get("id", "").startswith("osm:") for r in normalized["records"]):
        raise ValueError("Provider identity mismatch: OSM")
    if provider == "openbeta" and not all(r.get("id", "").startswith("openbeta:") for r in normalized["records"]):
        raise ValueError("Provider identity mismatch: OpenBeta")
    return normalized["records"], report


def run_release(*, root, public_file, fixture_dir=None, checked_at=None,
                osm_cells="arco_sarca,val_di_mello", openbeta_pages=2, page_size=25,
                min_osm=5, min_openbeta=10):
    ts = checked_at or datetime.now(timezone.utc).isoformat()
    if not ISO_UTC.fullmatch(ts):
        raise ValueError("Invalid UTC timestamp")
    if not 1 <= openbeta_pages <= 4 or not 1 <= page_size <= 50:
        raise ValueError("Unsupported OpenBeta batch window")
    names = [s.strip() for s in osm_cells.split(",") if s.strip()]
    if not names or len(names) > 5 or len(names) != len(set(names)):
        raise ValueError("Bounded unique OSM cells required")
    if any(k not in coverage.CELLS for k in names):
        raise ValueError("Unknown OSM cell; no guesswork")
    previous = read_release(public_file)
    accepted, providers = [], []
    failures = []
    # OpenBeta pagination is one atomic provider window: a failed offset means
    # no OpenBeta rows from this run, never a misleading partial inventory.
    try:
        args = source_args("openbeta", root, fixture_dir, ts, osm_cells,
                           openbeta_pages, page_size)
        coverage.run(args)
        records, report = check_source_batch("openbeta", root, min_openbeta)
        accepted.extend(records)
        providers.append({
            "provider": "openbeta", "complete": True, "acceptedG0": len(records),
            "batchCount": report["sourceBatchesSucceeded"],
            "requestedOsmCells": [], "sourceRecordsSeen": report["sourceRecordsSeen"],
        })
    except (OSError, ValueError, RuntimeError, KeyError, TypeError) as err:
        failures.append({"provider": "openbeta", "complete": False,
                         "reason": str(err)[:360]})

    # Each small Overpass geographic cell has its own independent staging and
    # completeness gate. This is essential for scaling national coverage:
    # temporary failure at one Overpass cell cannot erase valid neighbouring
    # cells. OpenBeta stays separately atomic at its declared page window.
    osm_batches = []
    osm_seen = 0
    for name in names:
        cell_root = root / "osm-cells" / name
        try:
            args = source_args("osm", cell_root, fixture_dir, ts, name,
                               0, page_size)
            coverage.run(args)
            rows, report = check_source_batch("osm", cell_root, 1)
            osm_batches.append((name, rows))
            osm_seen += report["sourceRecordsSeen"].get("osm", 0)
        except (OSError, ValueError, RuntimeError, KeyError, TypeError) as err:
            failures.append({"provider": "osm", "scope": name, "complete": False,
                             "reason": str(err)[:360]})

    if osm_batches:
        # Reconcile only identical OSM source IDs; overlapping capture windows
        # cannot manufacture two physical sites or silently change a fact.
        osm_records, cell_review, deltas = coverage.reconcile({}, osm_batches)
        conflicts = [r for r in cell_review if r["reason"] == "cross_batch_conflict"]
        if conflicts:
            failures.append({"provider": "osm", "scope": "cross_cell_identity",
                             "complete": False,
                             "reason": f"{len(conflicts)} contradictory OSM source IDs; require review"})
        elif len(osm_records) < min_osm:
            failures.append({"provider": "osm", "scope": "minimum_coverage",
                             "complete": False,
                             "reason": f"Only {len(osm_records)} complete OSM records; minimum {min_osm}"})
        else:
            accepted.extend(osm_records)
            successful_names = [name for name, _ in osm_batches]
            providers.append({
                "provider": "osm", "complete": True,
                "acceptedG0": len(osm_records), "batchCount": len(osm_batches),
                "requestedOsmCells": successful_names,
                "totalRequestedOsmCells": names,
                "coverageCompleteForRequestedCells": len(successful_names) == len(names),
                "duplicateIdsBetweenBatches": deltas["duplicateIdsBetweenBatches"],
                "sourceRecordsSeen": {"osm": osm_seen},
            })
    audit = {
        "schemaVersion":1, "releaseChannel":"CLIMBING_SOURCE_CENSUS_MAP_G0_V1",
        "retrievedAt":ts, "providers":providers, "providerFailures":failures,
        "requestedProviders":["openbeta","osm"], "successfulProviders":len(providers),
        "partialProviderAvailability":len(providers) != 2 or bool(failures),
        "requestedOsmCells":names,
        "successfulOsmCells":[name for name, _ in osm_batches],
        "osmCoverageCompleteForRequestedCells":len(osm_batches) == len(names)
            and not any(f["provider"] == "osm" for f in failures),
        "notEntireItaly":True,
        "publishedG1":0,"publishedG2":0,"seoPagesCreated":0,
        "previousCount":len(previous["records"]) if previous else 0,
        "sourceOnly":True,
    }
    if not accepted:
        write(root / "release-audit.json", {**audit, "status":"blocked_no_complete_provider"})
        raise RuntimeError("No complete provider batch; public dataset preserved")
    release, pub_audit = build(accepted, previous, checked_at=ts)
    audit.update(pub_audit)
    audit["status"] = "ready_source_only_g0"
    write(root / "release-audit.json", audit)
    # The publication file is only written after *all* quality gates passed.
    # Rewrites of identical content remain byte-identical (no git commit).
    write(public_file, release)
    return release, audit


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output",type=Path,default=Path("public/data/atlas/climbing-source-census-g0-v1.json"))
    cli.add_argument("--workdir",type=Path,default=Path("build/climbing-publish-source-g0"))
    cli.add_argument("--fixture-dir",type=Path)
    cli.add_argument("--retrieved-at")
    cli.add_argument("--osm-cells",default="arco_sarca,val_di_mello")
    cli.add_argument("--openbeta-pages",type=int,default=2)
    cli.add_argument("--page-size",type=int,default=25)
    args = cli.parse_args()
    release, audit = run_release(
        root=args.workdir, public_file=args.output,
        fixture_dir=args.fixture_dir, checked_at=args.retrieved_at,
        osm_cells=args.osm_cells, openbeta_pages=args.openbeta_pages,
        page_size=args.page_size)
    print(json.dumps({
        "recordCount":release["recordCount"],
        "successfulProviders":audit["successfulProviders"],
        "failedProviders":[r["provider"] for r in audit["providerFailures"]],
        "publishedG1":0, "publishedG2":0, "seoPagesCreated":0,
    },ensure_ascii=False))


if __name__ == "__main__":
    main()
