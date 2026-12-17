#!/usr/bin/env python3
"""Read-only V9 relation reconciliation. Never publish or mutate the CMS.

Usage: python scripts/reconcile_atlas_relations_macro1.py
  --registry-zip PRIVATE-v9-registry.zip --upstream-zip PRIVATE-upstream.zip
  --out build/private/atlas-relations-macro1

The two ZIPs are the original, checksum-pinned private GitHub Actions
artifacts (16192143480 and 16172844902). Do not commit the outputs.
"""
from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import io
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import zipfile

REGISTRY_SHA = "72a0ae9895383a76737deb86c2eaff9d9220855195e3ddca1332fc244d5edcd7"
UPSTREAM_SHA = "5558ea97c23524981f89c0bb7ba43c4f98ad96433cebfec03955446893bafed0"


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def relation_decision(kind: str) -> str:
    return {
        "associated_waypoint": "source_association_context_only",
        "main_waypoint_source_candidate": "source_waypoint_identity_candidate",
        "born_in": "birthplace_identity_review",
        "identity_candidate": "identity_review",
        "associated_peak_candidate": "source_peak_candidate",
    }.get(kind, "ontology_candidate_only")


def reverse_decision(kind: str) -> str:
    return {
        "near": "geographic_context_only",
        "source_associated_waypoint": "source_waypoint_context_only",
        "same_identity": "target_identity_review",
        "associated_peak_candidate": "peak_association_review",
        "born_in": "birthplace_qid_candidate_hold",
    }.get(kind, "unknown_relation_review")


def crosswalk_decision(status: str) -> str:
    if status == "nearby_review":
        return "geographic_context_only"
    if status in {"id_coordinate_candidate", "qid_and_facts_compatible", "identity_verified"}:
        return "identity_evidence_review"
    if status.startswith("blocked"):
        return "blocked_conflict"
    return "identity_or_territory_review"


def event_decision(status: str, canonical: bool, group_status: str) -> str:
    if status == "blocked":
        return "blocked_historical_event"
    if canonical:
        return "existing_cms_draft_hold"
    if group_status == "review_possible_duplicate":
        return "archived_duplicate_cluster_review"
    return "archived_single_attestation_review"


def run(registry_zip: Path, upstream_zip: Path, destination: Path) -> dict:
    if digest(registry_zip) != REGISTRY_SHA or digest(upstream_zip) != UPSTREAM_SHA:
        raise ValueError("Pinned V9 archive checksum mismatch: refusing classification")
    if any(part in {"public", "dist", ".github"} for part in destination.resolve().parts):
        raise ValueError("Private decisions must not be stored in public outputs")
    destination.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(registry_zip) as archive:
        historical = json.loads(archive.read("person-reference-registry.json"))
        reverse = json.loads(archive.read("atlas-reverse-candidates-v6.json"))
        historical_report = json.loads(archive.read("report.json"))
    if historical["publicationAllowed"] is not False or reverse["publicationAllowed"] is not False:
        raise ValueError("V9 no-publication gate not enforced")

    with tempfile.TemporaryDirectory(prefix="cb-graph-v9-") as tmp:
        source_db = Path(tmp) / "alpinismo-reconciled.sqlite"
        with zipfile.ZipFile(upstream_zip) as archive:
            with archive.open("alpinismo-reconciled.sqlite") as src, source_db.open("wb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
        db = sqlite3.connect("file:" + str(source_db) + "?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA query_only=ON")
        if list(db.execute("PRAGMA foreign_key_check")):
            raise ValueError("Source SQLite foreign-key violations")
        canonical_event_ids = {
            entry["entityId"]
            for values in reverse["targets"].values()
            for entry in values
            if entry["relation"].get("type") == "same_identity"
            and entry["relation"].get("status") == "exact_atlas_summit_qid_candidate"
        }
        if len(canonical_event_ids) != 60:
            raise ValueError("Canonical event crosswalk changed; review required")
        group_by_event = {
            row["event_id"]: (row["group_id"], row["status"])
            for row in db.execute(
                "select m.event_id, m.group_id, g.status from event_group_members_v2 m "
                "join event_groups_v2 g on g.id=m.group_id")
        }
        if len(group_by_event) != 2853:
            raise ValueError("Missing event group members")
        counts = {}
        manifest_path = destination / "candidate-decisions-v9-private.ndjson.gz"
        with manifest_path.open("wb") as raw, gzip.GzipFile(
            filename="", fileobj=raw, mode="wb", compresslevel=8, mtime=0
        ) as zipped, io.TextIOWrapper(zipped, encoding="utf-8") as output:
            def emit(family: str, item_id: str, decision: str, **extra):
                if not item_id or not decision:
                    raise ValueError("Unclassified candidate")
                counts[(family, decision)] = counts.get((family, decision), 0) + 1
                record = {"family": family, "id": item_id, "decision": decision, **extra}
                output.write(json.dumps(
                    record, ensure_ascii=False, sort_keys=True, separators=(",", ":")
                ) + "\n")

            for row in db.execute("select id,status from entities where kind='person' order by id"):
                decision = "qid_identity_in_cms_draft" if row["id"].startswith("person:Q") else "legacy_person_identity_hold"
                emit("person", row["id"], decision, source_status=row["status"])
            for row in db.execute("select id,status from entities where kind='route' order by id"):
                emit("alpine_route", row["id"], "historic_route_candidate_hold", source_status=row["status"])
            for row in db.execute("select id,event_type,date_start,subject_id,status,publication_allowed from events order by id"):
                if row["publication_allowed"] != 0:
                    raise ValueError("Unreviewed source event marked publishable")
                group_id, group_status = group_by_event[row["id"]]
                emit(
                    "historical_event", row["id"],
                    event_decision(row["status"], row["id"] in canonical_event_ids, group_status),
                    group=group_id, source_status=row["status"], event_type=row["event_type"],
                    subject_id=row["subject_id"], date=row["date_start"]
                )
            for row in db.execute("select id,type,status,from_id,to_id,source_id,evidence_id from relations order by id"):
                emit(
                    "source_relation", row["id"], relation_decision(row["type"]),
                    type=row["type"], source_status=row["status"], source=row["from_id"],
                    target=row["to_id"], source_id=row["source_id"], evidence_id=row["evidence_id"]
                )
            for row in db.execute("select id,entity_id,target_scheme,target_id,status from crosswalk order by id"):
                emit(
                    "source_crosswalk", row["id"], crosswalk_decision(row["status"]),
                    source=row["entity_id"], target=row["target_scheme"] + ":" + row["target_id"],
                    source_status=row["status"]
                )
            for row in db.execute("select person_id,event_id,evidence_id,role,status from person_event_links_v3 order by person_id,event_id,evidence_id,role"):
                decision = "person_event_evidence_review" if row["role"] in {
                    "participant_candidate", "explicit_actor_candidate"
                } else "person_event_identity_review"
                if row["status"] == "blocked":
                    decision = "blocked_participant"
                emit(
                    "person_event_link",
                    "|".join([row["person_id"], row["event_id"], row["evidence_id"], row["role"]]),
                    decision, person=row["person_id"], event=row["event_id"],
                    evidence_id=row["evidence_id"], source_status=row["status"]
                )
            for row in db.execute("select person_id,place_qid,atlas_municipality_id,status from birthplace_links_v2 order by person_id,place_qid"):
                decision = "exact_birthplace_qid_hold" if (
                    row["status"] == "exact_qid_P635_candidate" and row["atlas_municipality_id"]
                ) else "birthplace_place_identity_review"
                emit(
                    "birthplace", row["person_id"] + "|" + row["place_qid"], decision,
                    source_status=row["status"], atlas_target=row["atlas_municipality_id"]
                )
            for row in db.execute("select id,source_kind,source_id,target_person_id,status from reconciliation_all order by id"):
                emit(
                    "person_identity_resolution", row["id"], "identity_resolution_review",
                    source_kind=row["source_kind"], source=row["source_id"],
                    target=row["target_person_id"], source_status=row["status"]
                )
            for target, values in sorted(reverse["targets"].items()):
                for index, value in enumerate(values):
                    relation = value.get("relation", {})
                    kind = relation.get("type", "unknown")
                    emit(
                        "reverse_atlas_candidate",
                        target + "|" + value.get("entityId", "") + "|" + str(index),
                        reverse_decision(kind), source=value.get("entityId"),
                        target=target, type=kind, source_status=relation.get("status")
                    )
            for row in db.execute("select id,entity_id,atlas_id,relation_type,status from atlas_links_v3 order by id"):
                emit(
                    "atlas_source_link", row["id"], "canonical_identity_or_birthplace_review",
                    source=row["entity_id"], target=row["atlas_id"], type=row["relation_type"],
                    source_status=row["status"]
                )
            for row in db.execute("select id,entity_id,atlas_id,relation_type,status from snapshot_atlas_links order by id"):
                emit(
                    "atlas_snapshot_link", row["id"], "historical_identity_candidate_hold",
                    source=row["entity_id"], target=row["atlas_id"], type=row["relation_type"],
                    source_status=row["status"]
                )
            for row in db.execute("select person_id,event_id,evidence_id,role,status from snapshot_event_links order by person_id,event_id,evidence_id,role"):
                emit(
                    "historical_snapshot_participation",
                    "|".join([row["person_id"], row["event_id"], row["evidence_id"], row["role"]]),
                    "historical_participation_candidate_hold", source_status=row["status"]
                )
            for row in db.execute("select person_id,target_qid,status from named_after_v2 order by person_id,target_qid"):
                emit(
                    "named_after", row["person_id"] + "|" + row["target_qid"],
                    "named_after_historical_candidate_hold", source_status=row["status"]
                )

        table_names = [
            "entities", "events", "relations", "crosswalk", "person_event_links_v3",
            "birthplace_links_v2", "reconciliation_all", "atlas_links_v3",
            "snapshot_atlas_links", "snapshot_event_links", "named_after_v2",
            "evidence", "event_groups_v2"
        ]
        db_totals = {
            name: db.execute('select count(*) from "' + name + '"').fetchone()[0]
            for name in table_names
        }
        grouped = db.execute(
            "select count(*) from event_groups_v2 "
            "where status='review_possible_duplicate'"
        ).fetchone()[0]
        duplicate_members = db.execute(
            "select coalesce(sum(member_count),0) from event_groups_v2 "
            "where status='review_possible_duplicate'"
        ).fetchone()[0]
        db.close()

    expected = {
        "person": 485, "alpine_route": 3353, "historical_event": 2853,
        "source_relation": 12608, "source_crosswalk": 2222, "person_event_link": 1438,
        "birthplace": 182, "person_identity_resolution": 565, "reverse_atlas_candidate": 4557,
        "atlas_source_link": 91, "atlas_snapshot_link": 83,
        "historical_snapshot_participation": 30, "named_after": 116
    }
    actual = collections.Counter()
    for (family, _), count in counts.items():
        actual[family] += count
    if dict(actual) != expected:
        raise ValueError("Incomplete manifest coverage: " + repr(dict(actual)))
    if historical_report.get("registryEvents") != 2853 or len(historical.get("eventEvidence", [])) != 2863:
        raise ValueError("V9 registry count mismatch")
    if sum(counts.values()) != sum(expected.values()):
        raise ValueError("Not all candidates assigned a terminal triage state")

    summary = {
        "schema": "cimabecco.relations.macro1.v1",
        "mode": "read_only_full_candidate_triage",
        "published": False, "production_db_modified": False,
        "v9_registry_sha256": digest(registry_zip),
        "v9_upstream_sha256": digest(upstream_zip),
        "source_artifact_ids": [16192143480, 16172844902],
        "coverage": dict(sorted(actual.items())),
        "candidate_decisions": sum(counts.values()),
        "decisions_by_family": {
            family: {decision: count for (fam, decision), count in sorted(counts.items()) if fam == family}
            for family in sorted(actual)
        },
        "historical_event_groups": db_totals["event_groups_v2"],
        "possible_duplicate_groups": grouped,
        "events_in_possible_duplicate_groups": duplicate_members,
        "cms_draft_events_linked_to_canonical_summit": 60,
        "evidence_references_preserved": db_totals["evidence"],
        "source_table_rows": db_totals,
        "private_manifest_file": manifest_path.name,
        "private_manifest_sha256": digest(manifest_path),
    }
    (destination / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8"
    )
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registry-zip", type=Path, required=True)
    parser.add_argument("--upstream-zip", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    summary = run(args.registry_zip, args.upstream_zip, args.out)
    print(json.dumps({
        "status": "verified", "decisions": summary["candidate_decisions"],
        "coverage": summary["coverage"], "published": False
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
