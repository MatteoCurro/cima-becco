"""Nationwide ferrata importer contract: one SQLite, exact OSM IDs, no route inventions."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_ferrata_openclimbing_italy_g0_v1 as a


def fixture(path):
    db=sqlite3.connect(path)
    db.executescript("""
      CREATE TABLE climbing_features(
        type TEXT, osmType TEXT, osmId INTEGER, lat REAL, lon REAL,
        nameRaw TEXT, name TEXT, gradeTxt TEXT, parentId INTEGER,
        members TEXT, tags TEXT, countryCode TEXT, lengthMin REAL,
        lengthMax REAL, routeCount INTEGER, line TEXT);
    """)
    rows=[
      ("ferrata","relation",1201,46.52,11.72,"Via ferrata Example",None,None,None,
       '[{"type":"way","ref":1202},{"type":"way","ref":1203}]',
       '{"route":"via_ferrata","via_ferrata_scale":"3"}',"IT",None,None,None,None),
      ("ferrata","way",1202,46.52,11.72,"Via ferrata Example",None,None,None,
       None,'{"highway":"via_ferrata","via_ferrata_scale":"2"}',"IT",None,None,None,
       '[[11.72,46.52],[11.721,46.521]]'),
      ("ferrata","way",1203,46.53,11.73,None,None,None,None,None,
       '{"highway":"path"}',"IT",None,None,None,'[[11.73,46.53],[11.731,46.531]]'),
      ("ferrata","node",1204,46.51,11.71,"Example entry",None,None,None,None,
       '{"sport":"via_ferrata","via_ferrata":"start"}',"IT",None,None,None,None),
      ("ferrata","way",1205,46.55,11.75,"Detached cable",None,None,None,None,
       '{"highway":"via_ferrata"}',"IT",None,None,None,
       '[[11.75,46.55],[11.751,46.551]]'),
      ("ferrata","node",1206,50.01,11.01,"Outside country row",None,None,None,None,
       '{"sport":"via_ferrata"}',"DE",None,None,None,None),
    ]
    db.executemany("INSERT INTO climbing_features VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",rows)
    db.commit()
    db.close()


class FerrataSourceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db=Path(self.tmp.name)/"source.sqlite"
        fixture(self.db)
        self.output=Path(self.tmp.name)/"source.json"

    def get(self):
        return a.run(self.db,output=self.output,checked_at="2026-11-29T12:00:00Z",minimum=2)

    def test_all_it_objects_source_without_fake_unique_ferratas(self):
        d=self.get()
        self.assertEqual(d["recordCount"],5)
        self.assertEqual(d["counts"]["documented_relation_candidate"],1)
        self.assertEqual(d["counts"]["physical_way_candidate"],3)
        self.assertEqual(d["counts"]["point_or_entry_marker_candidate"],1)
        self.assertEqual(d["counts"]["taggedPhysicalWayLinesAvailable"],2)
        self.assertEqual(d["counts"]["potentialRelationMembers"],2)
        self.assertEqual(d["counts"]["withOwnOriginalGrade"],2)
        self.assertEqual(d["counts"]["newG2"],0)
        self.assertFalse(d["seoIndexable"])

    def test_way_members_cannot_implicitly_become_extra_ferratas(self):
        records={x["id"]:x for x in self.get()["records"]}
        relation=records["osm:relation:1201"]
        self.assertEqual(relation["sourceMemberIds"],["osm:way:1202","osm:way:1203"])
        for sid in ("osm:way:1202","osm:way:1203"):
            way=records[sid]
            self.assertTrue(way["possibleRelationMemberNotSeparateFerrata"])
            self.assertEqual(way["sourceParentRelationCandidates"],[relation["id"]])
        self.assertFalse(records["osm:way:1203"]["sourceLinePresent"])
        self.assertFalse(records["osm:node:1204"]["sourceLinePresent"])
        self.assertFalse(records["osm:node:1204"]["technicalEntryExitVerified"])
        self.assertEqual(records["osm:node:1204"]["pointMarkerTagOriginal"],"start")
        self.assertEqual(records["osm:way:1202"]["originalGradeValue"],"2")
        self.assertEqual(records["osm:relation:1201"]["originalGradeValue"],"3")

    def test_no_photo_gpx_or_complete_geometry_is_published(self):
        result=self.get()
        for row in result["records"]:
            self.assertFalse(row["sameAsOfficialVerified"])
            self.assertFalse(row["equipmentInspected"])
            self.assertFalse(row["operationalStatusVerified"])
            self.assertFalse(row["routingAllowed"])
            self.assertNotIn("geometry",row)
            self.assertNotIn("coordinates",row)
            self.assertNotIn("photos",row)
            self.assertNotIn("GPX",row)
        self.assertNotIn("records",result["counts"])

    def test_reject_out_of_range_or_repeated_osm_identity(self):
        with sqlite3.connect(self.db) as conn:
            conn.execute("UPDATE climbing_features SET lat=51 WHERE osmId=1205")
            conn.commit()
        with self.assertRaisesRegex(ValueError,"coordinates invalid"):
            self.get()
        with sqlite3.connect(self.db) as conn:
            conn.execute("UPDATE climbing_features SET lat=46.55 WHERE osmId=1205")
            conn.execute("UPDATE climbing_features SET osmId=1202 WHERE osmId=1203")
            conn.commit()
        with self.assertRaisesRegex(ValueError,"Duplicate source identifier"):
            self.get()

    def test_regression_gate(self):
        current=self.get()
        previous=dict(current,recordCount=100)
        with self.assertRaisesRegex(ValueError,"more than 20%"):
            a.validate_previous(current,previous)

    def test_deterministic_snapshot_and_hash(self):
        a1=self.get()
        b1=self.output.read_bytes()
        a2=self.get()
        b2=self.output.read_bytes()
        self.assertEqual(a1,a2)
        self.assertEqual(b1,b2)


if __name__=="__main__":
    unittest.main()
