"""G0 climbing coverage audit: no inference or destructive reconciliation."""
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.audit_climbing_osm_index_g0_v1 import audit, checked_inventory


def source(sid, kind, name=None, parents=None, tags=None):
    return {
        "id": sid, "sourceKind": kind, "qualityGate": "G0",
        "name": name, "uniqueCragParentSourceIds": parents or [],
        "uniqueParentSourceIds": parents or [],
        "originalSourceTags": tags or {},
    }


class CoverageTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        p = Path(self.temporary.name) / "index.sqlite"
        self.db = sqlite3.connect(p)
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE metadata (key TEXT, value TEXT);
            CREATE TABLE objects (
                kind TEXT, osm_id INTEGER, categories_json TEXT, tags_json TEXT,
                PRIMARY KEY (kind,osm_id));
            CREATE TABLE relation_members (
                relation_osm_id INTEGER, member_kind TEXT,
                member_osm_id INTEGER);
            CREATE INDEX member_target ON relation_members(member_kind,member_osm_id);
        """)
        self.db.executemany("INSERT INTO metadata VALUES (?,?)", [
            ("schema", json.dumps("cimabecco.osm-national-source-index.g0.v1")),
            ("sourcePbfSha256", json.dumps("a"*64)),
        ])
        self.db.executemany("INSERT INTO objects VALUES (?,?,?,?)", [
            ("relation", 10, json.dumps(["climbing_site_candidate"]),
             json.dumps({"type":"site", "climbing":"crag", "name":"Parete A"})),
            ("relation", 20, json.dumps(["climbing_site_candidate"]),
             json.dumps({"type":"site", "climbing":"crag", "name":"Parete B"})),
            ("node", 102, json.dumps(["climbing_route_candidate"]),
             json.dumps({"climbing":"route"})),
        ])
        self.db.executemany("INSERT INTO relation_members VALUES (?,?,?)", [
            (10, "n", 101), (10, "n", 102),
        ])
        self.db.commit()
        self.payload = {
            "releaseChannel": "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
            "recordCount": 4,
            "records": [
                source("osm:relation:10", "crag", "Parete A"),
                source("osm:node:101", "route", "Via A",
                       tags={"climbing":"route_bottom"}),
                source("osm:node:102", "route", "Via B",
                       parents=["osm:relation:10"]),
                source("osm:node:103", "route", "Via orfana",
                       tags={"climbing":"route_bottom"}),
            ],
        }

    def test_missing_source_keys_are_not_deleted_or_renamed(self):
        original = json.dumps(self.payload,sort_keys=True)
        report = audit(self.db, self.payload)
        self.assertEqual(report["sourceInventoryTotal"],4)
        self.assertEqual(report["indexExactSourceMatches"],2)
        self.assertEqual(report["notPresentInIndexedObjects"],2)
        self.assertEqual(report["routeClimbingTagFromSourceOnNotIndexedObjects"],
                         {"route_bottom":2})
        self.assertEqual(report["routesNewExplicitParentCandidates"],1)
        self.assertEqual(report["routesAmbiguousAdditionalParentCandidates"],0)
        self.assertEqual(report["explicitParentCandidatesForReview"][0]["routeId"],
                         "osm:node:101")
        self.assertEqual(report["quality"]["canonicalParentsAdded"],0)
        self.assertFalse(report["quality"]["seoIndexable"])
        self.assertEqual(json.dumps(self.payload,sort_keys=True),original)

    def test_two_declared_parents_remain_ambiguous(self):
        self.db.execute("INSERT INTO relation_members VALUES (20,'n',101)")
        report = audit(self.db, self.payload)
        self.assertEqual(report["routesAmbiguousAdditionalParentCandidates"],1)
        self.assertEqual(report["routesNewExplicitParentCandidates"],0)
        self.assertEqual(report["quality"]["crossSourceMerges"],0)

    def test_bad_inventory_fails_closed(self):
        with self.assertRaises(ValueError):
            checked_inventory({"recordCount":0,"records":[]})
        bad = json.loads(json.dumps(self.payload))
        bad["records"].append(bad["records"][0])
        bad["recordCount"] += 1
        with self.assertRaises(ValueError):
            checked_inventory(bad)

    def test_different_schema_rejected(self):
        self.db.execute("UPDATE metadata SET value='\"other\"' WHERE key='schema'")
        with self.assertRaises(ValueError):
            audit(self.db,self.payload)


if __name__ == "__main__":
    unittest.main()
