"""Tests for source-only parking and exhaustive national observed-key semantics."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from index_osm_parking_italy_g0_v1 import classify_access, safe_capacity, nearest, build
from export_osm_parking_shards_g0_v1 import export, cell
from build_osm_tag_dictionary_g0_v1 import generate, doc_links


OSM = """<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6" generator="cimabecco-test">
 <node id="1" lat="46.10010" lon="11.10010" version="1">
  <tag k="amenity" v="parking"/><tag k="name" v="Trailhead candidate"/>
 </node>
 <node id="2" lat="46.10012" lon="11.10012" version="1">
  <tag k="amenity" v="parking"/><tag k="access" v="private"/>
 </node>
 <node id="3" lat="46.10013" lon="11.10013" version="1">
  <tag k="amenity" v="parking_entrance"/>
 </node>
 <node id="4" lat="46.10050" lon="11.10050" version="1"/>
 <node id="5" lat="46.10050" lon="11.10100" version="1"/>
 <node id="6" lat="46.10100" lon="11.10100" version="1"/>
 <node id="7" lat="46.10100" lon="11.10050" version="1"/>
 <way id="10" version="1">
  <nd ref="4"/><nd ref="5"/><nd ref="6"/><nd ref="7"/><nd ref="4"/>
  <tag k="amenity" v="parking"/><tag k="access" v="yes"/>
  <tag k="capacity" v="14"/><tag k="fee" v="no"/>
 </way>
 <relation id="100" version="1">
  <member type="way" ref="10" role="outer"/>
  <tag k="type" v="multipolygon"/><tag k="amenity" v="parking"/>
 </relation>
</osm>"""


class ParkingTests(unittest.TestCase):
    def test_access_and_unknown_source_distinctions(self):
        self.assertEqual(classify_access({}), "unknown")
        self.assertEqual(classify_access({"access": "yes"}), "reported_public")
        self.assertEqual(classify_access({"access": "permissive"}), "permissive")
        self.assertEqual(classify_access({"access": "customers"}), "restricted")
        self.assertEqual(classify_access({"motor_vehicle": "no"}), "restricted")
        self.assertEqual(classify_access({"access": "mystery_tag"}), "review")
        self.assertIsNone(safe_capacity("-1"))
        self.assertIsNone(safe_capacity("0"))
        self.assertEqual(safe_capacity("14"), 14)

    def test_grid_follows_half_degree_bounds(self):
        self.assertEqual(cell(46.1,11.1), cell(46.24,11.24))
        self.assertNotEqual(cell(46.24,11.24), cell(46.26,11.26))

    @unittest.skipUnless(__import__("importlib").util.find_spec("osmium")
                         and __import__("importlib").util.find_spec("shapely"),
                         "osmium and shapely are required for OSM integration")
    def test_parking_real_osm_geometry_and_export(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = root / "fixture.osm"
            source.write_text(OSM)
            db = root / "parking.sqlite"
            report = build(source, db, root/"report.json", "20261129", "a"*64)
            self.assertEqual(report["parkingSourceObjects"], 4)
            self.assertEqual(report["candidatePoints"], 2)
            self.assertEqual(report["entranceSourceObjects"], 1)
            with sqlite3.connect(db) as conn:
                parked = nearest(conn, 46.1001, 11.1001, 4, 3)
                self.assertEqual({r["sourceId"] for r in parked},
                                 {"osm:node:1", "osm:way:10"})
                self.assertEqual(parked[0]["accessClass"], "unknown")
                self.assertTrue(all(p["distanceStraightLineM"] >= 0 for p in parked))
                self.assertEqual(conn.execute(
                    "SELECT COUNT(*) FROM parking WHERE kind='relation' AND lat IS NULL"
                ).fetchone()[0],1)
            projection = export(db, root/"shards", max_shard_bytes=400)
            self.assertEqual(projection["totalCandidatePoints"], 2)
            self.assertGreater(projection["shardCount"], projection["cellCount"])
            self.assertFalse(projection["seoIndexable"])
            listed = []
            for entry in projection["cells"]:
                listed.extend(json.loads((root/"shards"/entry["file"]).read_text())["items"])
            self.assertEqual(len(listed),2)
            self.assertTrue(all(p["pointMethod"].endswith("not_entrance") for p in listed))
            self.assertFalse(any(p["id"] == "osm:node:2" for p in listed))


class TagDictionaryTests(unittest.TestCase):
    def test_references_and_no_semantic_hallucinations(self):
        self.assertEqual(doc_links("parking:both")["osmWiki"],
                         "https://wiki.openstreetmap.org/wiki/Key:parking:both")
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            db = root/"index.sqlite"
            con = sqlite3.connect(db)
            con.execute("CREATE TABLE metadata (key TEXT,value TEXT)")
            con.executemany("INSERT INTO metadata VALUES (?,?)", [
                ("schema",json.dumps("cimabecco.osm-national-source-index.g0.v1")),
                ("sourceSnapshot",json.dumps("20261129")),
                ("sourcePbfSha256",json.dumps("a"*64)),
            ])
            con.execute("CREATE TABLE objects (kind TEXT,tags_json TEXT)")
            con.executemany("INSERT INTO objects VALUES (?,?)", [
                ("way", json.dumps({"amenity":"parking", "access":"private",
                                     "uncommon:tag": "mystery"})),
                ("node", json.dumps({"amenity":"parking_entrance",
                                     "name":"Source entrance"})),
            ])
            con.commit()
            con.close()
            result = generate(db, root/"tags.json", root/"report.json")
            content = json.loads((root/"tags.json").read_text())
            by_key = {x["key"]:x for x in content["keys"]}
            self.assertEqual(content["distinctObservedKeys"],4)
            self.assertEqual(by_key["amenity"]["frequency"],2)
            self.assertEqual(by_key["amenity"]["objectsByKind"],
                             {"node":1,"way":1})
            self.assertEqual(by_key["uncommon:tag"]["semanticStatus"],"unreviewed")
            self.assertIsNone(by_key["uncommon:tag"]["meaning"])
            self.assertEqual(by_key["access"]["observedValues"][0]["value"],"private")
            self.assertEqual(result["indexedSourceObjects"],2)
            self.assertEqual(result["tagInstances"],5)


if __name__ == "__main__":
    unittest.main()
