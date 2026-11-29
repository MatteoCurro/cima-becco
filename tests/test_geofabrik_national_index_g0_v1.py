"""Offline source-index contract tests (no network, no public Atlas writes)."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from index_geofabrik_italy_g0_v1 import classify, build_index
from verify_geofabrik_archive_v1 import reconstruct


class IndexContractTests(unittest.TestCase):
    def test_distinct_entity_types_and_no_claims(self):
        self.assertEqual(classify("relation", {"route": "via_ferrata"}),
                         ["ferrata_route_relation"])
        self.assertEqual(classify("way", {"highway": "via_ferrata"}),
                         ["ferrata_physical_candidate", "trail_physical_candidate"])
        self.assertEqual(classify("way", {"climbing": "route"}),
                         ["climbing_route_candidate"])
        self.assertEqual(classify("node", {"sport": "climbing"}),
                         ["climbing_site_unclassified"])
        self.assertEqual(classify("way", {"natural": "cliff"}),
                         ["cliff_not_necessarily_climbing"])
        self.assertEqual(classify("way", {"highway": "footway"}),
                         ["trail_physical_candidate"])
        self.assertEqual(classify("relation", {"route": "hiking"}),
                         ["hiking_route_relation"])
        self.assertEqual(classify("way", {"name": "Via normale"}), [])

    def test_archive_reassemble_and_missing_part_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            src = b"snapshot" * 300
            chunk = 800
            parts = []
            for i, start in enumerate(range(0, len(src), chunk)):
                payload = src[start:start + chunk]
                fname = f"italy-20261129.osm.pbf.part-{i:03d}"
                (root / fname).write_bytes(payload)
                parts.append({
                    "file": fname, "sizeBytes": len(payload),
                    "sha256": hashlib.sha256(payload).hexdigest(),
                })
            manifest = {
                "schema": "cimabecco.geofabrik-pbf-archive.v1",
                "dataset": "italy", "snapshot": "20261129",
                "parts": parts, "sourceSizeBytes": len(src),
                "sha256": hashlib.sha256(src).hexdigest(),
                "md5": hashlib.md5(src).hexdigest(),
            }
            (root / "manifest.json").write_text(json.dumps(manifest))
            rebuilt = root / "reconstructed.osm.pbf"
            result = reconstruct(root / "manifest.json", root, rebuilt)
            self.assertEqual(result["parts"], len(parts))
            self.assertEqual(rebuilt.read_bytes(), src)
            rebuilt.unlink()
            (root / parts[1]["file"]).write_bytes(b"corrupted")
            with self.assertRaisesRegex(ValueError, "wrong-sized"):
                reconstruct(root / "manifest.json", root, rebuilt)
            self.assertFalse(rebuilt.exists())

    @unittest.skipUnless(__import__("importlib").util.find_spec("osmium"),
                         "pyosmium is required for integration")
    def test_real_xml_index_source_roles_and_geometry(self):
        source_xml = """<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6" generator="cimabecco-test">
 <node id="1" lat="46.1001" lon="11.1001" version="1"/>
 <node id="2" lat="46.1002" lon="11.1002" version="1"/>
 <node id="3" lat="46.1003" lon="11.1003" version="1"/>
 <node id="4" lat="46.1004" lon="11.1004" version="1">
   <tag k="sport" v="climbing"/><tag k="name" v="Falesia Test"/>
 </node>
 <way id="100" version="1">
  <nd ref="1"/><nd ref="2"/><nd ref="3"/>
  <tag k="highway" v="via_ferrata"/><tag k="name" v="Ferrata Test"/>
 </way>
 <way id="101" version="1">
  <nd ref="2"/><nd ref="3"/>
  <tag k="highway" v="path"/><tag k="name" v="Sentiero 10"/>
 </way>
 <way id="102" version="1">
  <nd ref="1"/><nd ref="3"/>
  <tag k="climbing" v="route"/><tag k="name" v="Via Test"/>
 </way>
 <relation id="900" version="1">
  <member type="way" ref="100" role="forward"/>
  <member type="way" ref="101" role=""/>
  <tag k="type" v="route"/><tag k="route" v="via_ferrata"/>
  <tag k="name" v="Ferrata Test"/>
 </relation>
 <relation id="901" version="1">
  <member type="way" ref="101" role=""/>
  <tag k="type" v="route"/><tag k="route" v="hiking"/>
 </relation>
</osm>"""
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            src = root / "fixture.osm"
            src.write_text(source_xml)
            db = root / "national.sqlite"
            report_file = root / "report.json"
            report = build_index(src, db, report_file, "1" * 64, "20261129")
            self.assertEqual(report["objectCount"], 6)
            self.assertEqual(report["relationMemberCount"], 3)
            self.assertFalse(report["publishable"])
            self.assertEqual(report["counts"]["category.climbing_route_candidate"], 1)
            self.assertEqual(report["counts"]["category.ferrata_route_relation"], 1)
            with sqlite3.connect(db) as connection:
                row = connection.execute(
                    "SELECT geometry_zlib,osm_node_ids_zlib,geometry_complete "
                    "FROM objects WHERE kind='way' AND osm_id=100"
                ).fetchone()
                self.assertEqual(row[2], 1)
                self.assertEqual(json.loads(zlib.decompress(row[1])), [1,2,3])
                self.assertEqual(len(json.loads(zlib.decompress(row[0]))), 3)
                self.assertEqual(connection.execute(
                    "SELECT count(*) FROM object_rtree").fetchone()[0], 4)
                self.assertEqual(connection.execute(
                    "SELECT role FROM relation_members WHERE relation_osm_id=900 "
                    "ORDER BY ordinal").fetchall(), [("forward",), ("",)])


if __name__ == "__main__":
    unittest.main()
