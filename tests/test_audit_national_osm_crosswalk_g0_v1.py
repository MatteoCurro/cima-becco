"""Offline exact-source-ID crosswalk tests; no OSM download required."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from audit_national_osm_crosswalk_g0_v1 import (
    audit, collect_exact_osm_references, parse_source_id,
)


class TestNationalCrosswalk(unittest.TestCase):
    def test_names_urls_and_ambiguous_keys_are_not_auto_merged(self):
        self.assertEqual(parse_source_id("way/123"), ("way", 123))
        self.assertEqual(parse_source_id("osm:way:123"), ("way", 123))
        self.assertEqual(parse_source_id("osm:relation/123"), ("relation", 123))
        self.assertEqual(parse_source_id(
            "https://www.openstreetmap.org/node/123"), ("node", 123))
        self.assertIsNone(parse_source_id("osm:way/123:span/0-6"))
        self.assertIsNone(parse_source_id("osm-hiking-123"))
        self.assertIsNone(parse_source_id("Rocca Pendice"))
        refs = collect_exact_osm_references({
            "records": [
                {"sourceId": "osm:way:123", "sourceUrl":
                 "https://www.openstreetmap.org/way/123",
                 "parentSourceId": "osm:relation:987"},
                {"osmType": "node", "osmId": "123"},
                {"sourceIds": {"osm": {"type": "relation", "id": 55}}},
                {"sameName": "Rocca Pendice"},
            ],
        })
        self.assertEqual(refs, {
            ("way", 123), ("relation", 987),
            ("node", 123), ("relation", 55),
        })

    def test_audit_is_readonly_and_missing_is_only_not_indexed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            db = root / "index.sqlite"
            connection = sqlite3.connect(db)
            connection.execute(
                "CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT)"
            )
            connection.execute(
                "CREATE TABLE objects (kind TEXT,osm_id INTEGER,categories_json TEXT,"
                "PRIMARY KEY (kind,osm_id))"
            )
            connection.executemany("INSERT INTO metadata VALUES (?,?)", [
                ("schema", json.dumps("cimabecco.osm-national-source-index.g0.v1")),
                ("sourcePbfSha256", json.dumps("1" * 64)),
            ])
            connection.executemany("INSERT INTO objects VALUES (?,?,?)", [
                ("way", 123, '["climbing_site_candidate"]'),
                ("relation", 987, '["hiking_route_relation"]'),
            ])
            connection.commit()
            connection.close()
            source_a = root / "a.json"
            source_a.write_text(json.dumps({"records": [
                {"sourceId": "osm:way:123"}, {"sourceId": "osm:node:123"},
                {"sourceId": "osm:relation:987"}
            ]}))
            source_b = root / "b.json"
            source_b.write_text(json.dumps({
                "records": [{"sourceId": "osm:way:123"}]}))
            out = root / "report.json"
            report = audit(db, [source_a, source_b], out)
            self.assertEqual(report["totals"]["uniqueOsmReferences"], 3)
            self.assertEqual(report["totals"]["matchedExactSourceKeys"], 2)
            self.assertEqual(report["totals"]["notIndexedByCurrentTagFilters"], 1)
            self.assertEqual(report["totals"]["sourceReferencesAcrossCatalogs"], 4)
            self.assertFalse(report["quality"]["canonicalEntityMergePerformed"])
            self.assertTrue(out.is_file())
            with self.assertRaises(FileExistsError):
                audit(db, [source_a, source_b], out)


if __name__ == "__main__":
    unittest.main()
