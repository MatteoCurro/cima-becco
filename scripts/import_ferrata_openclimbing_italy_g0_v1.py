#!/usr/bin/env python3
"""Italy-wide ferrata G0 from the SAME OpenClimbing OSM SQLite already downloaded
by release-climbing-route-rich-g0-v1.yml. No second API request or scraper.

Bibbia §§12,30–31: source OSM identity != unique technical ferrata; relation,
tagged technical way and entry-marker node are distinct evidence types. Grade
and tour metrics are never converted; no safe routing / operational claims.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import sqlite3

from import_openclimbing_sqlite_routes_v1 import (
    REQUIRED, SQLITE_HEADER, STAMP, LICENCE, dump, safe_json, valid_coords,
)

CHANNEL = "FERRATA_OPENCLIMBING_ITALY_OSM_SOURCE_CENSUS_G0_V1"
SOURCE_URL = "https://openclimbing.org/api/climbing-tiles/export"
SOURCE_GRADE = re.compile(r"^via_ferrata_scale$")
HARD_LIMIT = 25000
MIN_REASONABLE_RECORDS = 20


def osm_key(row):
    typ, ident = row["osmType"], row["osmId"]
    if typ not in {"node", "way", "relation"} or type(ident) is not int or ident <= 0:
        raise ValueError("Invalid OSM ferrata source identity")
    return f"osm:{typ}:{ident}"


def source_fact(tags, key):
    value = tags.get(key)
    return value.strip()[:180] if isinstance(value, str) and value.strip() else None


def relation_members(row):
    values = safe_json(row["members"], list)
    result = []
    seen = set()
    for item in values:
        if not isinstance(item, dict):
            continue
        kind, ref = item.get("type"), item.get("ref")
        if kind not in {"node", "way", "relation"} or type(ref) is not int or ref < 1:
            continue
        sid = f"osm:{kind}:{ref}"
        if sid not in seen:
            seen.add(sid)
            result.append(sid)
    return result


def technical_line_evidence(row, tags):
    """Only exact OSM way line from source; never stitch nearby segments."""
    if row["osmType"] != "way" or not (
        tags.get("highway") == "via_ferrata"
        or source_fact(tags, "via_ferrata_scale")
        or tags.get("via_ferrata") in ("yes", "designated", "official", "true", "1")
    ):
        return {"sourceLinePresent": False, "sourceLineSha256": None,
                "sourceLineVertexCount": 0}
    line = safe_json(row["line"], list)
    if not (2 <= len(line) <= 20000):
        return {"sourceLinePresent": False, "sourceLineSha256": None,
                "sourceLineVertexCount": 0}
    if not all(isinstance(p, list) and len(p) >= 2
               and type(p[0]) in (float, int) and type(p[1]) in (float, int)
               and 5 <= p[0] <= 20 and 35 <= p[1] <= 49 for p in line):
        return {"sourceLinePresent": False, "sourceLineSha256": None,
                "sourceLineVertexCount": 0}
    digest = sha256(json.dumps([[p[0], p[1]] for p in line],
                               separators=(",", ":")).encode()).hexdigest()
    return {"sourceLinePresent": True, "sourceLineSha256": digest,
            "sourceLineVertexCount": len(line)}


def extraction(db, checked_at, minimum=MIN_REASONABLE_RECORDS):
    cols = {x[1] for x in db.execute("PRAGMA table_info(climbing_features)")}
    if not REQUIRED.issubset(cols) or not {"line", "members"}.issubset(cols):
        raise ValueError("OpenClimbing schema has changed")
    if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
        raise ValueError("Corrupt SQLite")
    db.row_factory = sqlite3.Row
    rows = db.execute(
        "SELECT * FROM climbing_features WHERE lower(countryCode)='it' "
        "AND type='ferrata' ORDER BY osmType,osmId"
    ).fetchall()
    if not minimum <= len(rows) <= HARD_LIMIT:
        raise ValueError("Implausible national ferrata source count: " + str(len(rows)))
    entries = []
    seen = set()
    relations = {}
    for row in rows:
        if not valid_coords(row):
            raise ValueError("Ferrata source coordinates invalid")
        sid = osm_key(row)
        if sid in seen:
            raise ValueError("Duplicate source identifier " + sid)
        seen.add(sid)
        tags = safe_json(row["tags"], dict)
        name = row["name"] or row["nameRaw"]
        name = name.strip()[:220] if isinstance(name, str) and name.strip() else None
        members = relation_members(row) if row["osmType"] == "relation" else []
        if row["osmType"] == "relation":
            relations[sid] = members
        typ = ("documented_relation_candidate" if row["osmType"] == "relation" else
               "physical_way_candidate" if row["osmType"] == "way" else
               "point_or_entry_marker_candidate")
        entry_tag = source_fact(tags, "via_ferrata")
        records = {
            "id": sid, "osmType": row["osmType"], "osmId": row["osmId"],
            "sourceCandidateType": typ, "nameOriginal": name,
            "sourceLocation": {
                "lat": row["lat"], "lng": row["lon"],
                "role": ("osm_node_observation_not_technical_entry" if row["osmType"] == "node"
                         else "osm_way_center_not_entry_or_exit" if row["osmType"] == "way"
                         else "osm_relation_center_not_entry_or_exit"),
            },
            "originalGradeValue": source_fact(tags, "via_ferrata_scale"),
            "originalGradeSystem": (
                "OSM:via_ferrata_scale" if source_fact(tags, "via_ferrata_scale") else None),
            "gradeSource": "OSM tag on this exact object, not inferred from relation",
            "sourceClassTags": {k: v for k in ("highway", "route", "sport", "via_ferrata",
                                               "via_ferrata_scale", "access", "foot")
                                if (v := source_fact(tags, k)) is not None},
            "pointMarkerTagOriginal": entry_tag if row["osmType"] == "node" else None,
            "sourceMemberIds": members,
            "sourceUrl": f"https://www.openstreetmap.org/{row['osmType']}/{row['osmId']}",
            "sourceProvider": "OpenStreetMap via OpenClimbing export",
            "sourceCatalogue": SOURCE_URL,
            "sourceLicence": LICENCE,
            "sourceCheckedAt": checked_at,
            **technical_line_evidence(row, tags),
            "sourceOnly": True, "qualityGate": "G0",
            "isPublished": False, "seoIndexable": False,
            "sameAsOfficialVerified": False, "technicalEntryExitVerified": False,
            "equipmentInspected": False, "operationalStatusVerified": False,
            "routingAllowed": False,
        }
        entries.append(records)
    member_parents = defaultdict(list)
    for relation_id, mids in relations.items():
        for mid in mids:
            if mid in seen and mid != relation_id:
                member_parents[mid].append(relation_id)
    for record in entries:
        relations_list = sorted(set(member_parents[record["id"]]))
        record["sourceParentRelationCandidates"] = relations_list
        record["possibleRelationMemberNotSeparateFerrata"] = bool(relations_list)
    counts = Counter(x["sourceCandidateType"] for x in entries)
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "sourceOnly": True, "qualityGate": "G0", "isPublished": False,
        "seoIndexable": False, "routingAllowed": False,
        "territory": "Italy, according to original OpenClimbing countryCode=it",
        "source": SOURCE_URL, "sourceLicence": LICENCE,
        "checkedAt": checked_at, "recordCount": len(entries),
        "counts": {**dict(sorted(counts.items())),
                   "named": sum(bool(x["nameOriginal"]) for x in entries),
                   "withOwnOriginalGrade": sum(bool(x["originalGradeValue"]) for x in entries),
                   "taggedPhysicalWayLinesAvailable": sum(x["sourceLinePresent"] for x in entries),
                   "potentialRelationMembers": sum(x["possibleRelationMemberNotSeparateFerrata"] for x in entries),
                   "officialFerratasVerified": 0, "newG1": 0, "newG2": 0},
        "records": entries,
        "warnings": [
            "Multiple OSM objects may describe ONE via ferrata; do not count as unique ferratas.",
            "The coordinates of OSM nodes are observations, not automatically technical entry points.",
            "Only OSM ways explicitly tagged as ferrata can have source-line evidence; "
            "all geometry remains source-only, no GPX is emitted.",
            "OSM grade 0-6 is an original source tag; do not convert to A-F without explicit method.",
            "Access, closure, equipment, continuity and current safety are not verified.",
        ],
    }


def validate_previous(current, previous):
    if previous is None:
        return
    if (previous.get("releaseChannel") != CHANNEL
            or previous.get("qualityGate") != "G0"
            or previous.get("seoIndexable") is not False):
        raise ValueError("Unexpected previous release contract")
    count = previous.get("recordCount")
    if type(count) is not int or count <= 0:
        raise ValueError("Invalid previous count")
    if current["recordCount"] < count * .8:
        raise ValueError("Upstream national source fell by more than 20%; do not overwrite")


def run(db_path, *, output, checked_at=None, previous=None, minimum=MIN_REASONABLE_RECORDS):
    checked_at = checked_at or datetime.now(timezone.utc).isoformat()
    if not STAMP.fullmatch(checked_at):
        raise ValueError("Expected UTC ISO timestamp")
    if db_path.open("rb").read(16) != SQLITE_HEADER:
        raise ValueError("Invalid SQLite signature")
    conn = sqlite3.connect(f"file:{db_path.resolve()}?mode=ro&immutable=1", uri=True)
    try:
        doc = extraction(conn, checked_at, minimum)
    finally:
        conn.close()
    old = json.loads(previous.read_text()) if previous and previous.is_file() else None
    validate_previous(doc, old)
    dump(output, doc)
    return doc


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sqlite", type=Path, required=True)
    p.add_argument("--out", type=Path,
                   default=Path("public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json"))
    p.add_argument("--previous", type=Path)
    p.add_argument("--checked-at")
    a = p.parse_args()
    doc = run(a.sqlite, output=a.out, previous=a.previous, checked_at=a.checked_at)
    print(json.dumps(doc["counts"], sort_keys=True))


if __name__ == "__main__":
    main()
