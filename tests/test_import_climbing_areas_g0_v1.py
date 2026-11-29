"""Offline regression tests for Cima Becco climbing §13 G0 importer."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scripts.import_climbing_areas_g0_v1 import (
    coordinates, normalize_batch, normalize_openbeta, normalize_osm,
    osm_type, parse_bbox, query_osm, safe_int,
)

TS = "2026-11-29T04:30:00+00:00"
UUID = "116e6d64-d6cc-4761-9af3-97c67b0a0b6f"

def osm_record(kind, ref, label, climbing, *, lat=None, lon=None, center=None, members=None):
    obj = {"type": kind, "id": ref, "tags": {"name": label, "climbing": climbing}}
    if lat is not None:
        obj["lat"], obj["lon"] = lat, lon
    if center:
        obj["center"] = center
    if members is not None:
        obj["members"] = members
    return obj


def fixtures():
    osm = {"elements": [
        osm_record("node", 11, "Valle di prova", "area", lat=45.9, lon=10.9),
        osm_record("way", 22, "Falesia prova", "crag", center={"lat": 45.91, "lon": 10.91}),
        osm_record("relation", 33, "Distretto prova", "area",
                   center={"lat": 45.9, "lon": 10.9},
                   members=[{"type": "way", "ref": 22, "role": "crag"}]),
        osm_record("node", 44, "Via non area", "route", lat=45.92, lon=10.92),
        osm_record("node", 55, "Settore prova", "sector", lat=45.94, lon=10.94),
        osm_record("node", 66, "Ferrata prova", "via_ferrata", lat=45.95, lon=10.95),
    ]}
    ob = {"data": {"areas": [{
        "uuid": UUID, "area_name": "OpenBeta falesia",
        "pathTokens": ["Italy", "Trentino", "Arco"], "metadata": {"lat": 45.93, "lng": 10.94}
    }]}}
    return osm, ob


class ClassificationTests(unittest.TestCase):
    def test_distinguishes_area_crag_sector(self):
        self.assertEqual(osm_type({"climbing": "area"}), "climbing_area")
        self.assertEqual(osm_type({"climbing": "crag"}), "climbing_crag")
        self.assertEqual(osm_type({"climbing": "sector"}), "climbing_sector")

    def test_ferrata_and_indoor_are_excluded(self):
        for tags in ({"climbing": "via_ferrata"}, {"sport": "climbing", "indoor": "yes"},
                     {"climbing": "crag", "leisure": "sports_centre"},
                     {"sport": "climbing", "building": "yes"},
                     {"climbing": "crag", "route": "via_ferrata"}):
            self.assertEqual(osm_type(tags), "out_of_scope")

    def test_unclassified_sport_is_review_not_crag(self):
        self.assertEqual(osm_type({"sport": "climbing"}), "unclassified_climbing_site")

    def test_invalid_numeric_and_sentinels_not_zero(self):
        for value in (None, "-1", "unknown", "1,4", True, "100001"):
            self.assertIsNone(safe_int(value))
        self.assertEqual(safe_int("0"), 0)
        self.assertEqual(safe_int("54"), 54)

    def test_invalid_coordinates_do_not_become_origin(self):
        for a, b in ((None, 10), (45, None), (True, 10), (90, 10), (45, "bad")):
            self.assertIsNone(coordinates(a, b))

    def test_source_reported_count_keeps_provenance(self):
        obj = osm_record("node", 77, "Falesia 77", "crag", lat=45.9, lon=10.9)
        obj["tags"].update({"climbing:routes": "42", "climbing:rock": "limestone",
                            "climbing:grade:french": "6a-8c"})
        rec, error = normalize_osm(obj, TS)
        self.assertIsNone(error)
        self.assertEqual(rec["facts"]["routesCountReported"]["value"], 42)
        self.assertEqual(rec["facts"]["routesCountReported"]["unit"], "routes")
        self.assertEqual(rec["facts"]["sourceGradeTags"]["value"],
                         {"climbing:grade:french": "6a-8c"})
        self.assertEqual(rec["facts"]["rock"]["sourceId"], "osm:node:77")
        self.assertEqual(rec["facts"]["rock"]["licence"], "ODbL-1.0")

    def test_center_not_access(self):
        obj = osm_record("way", 22, "Parete", "crag", center={"lat": 45.91, "lon": 10.91})
        rec, _ = normalize_osm(obj, TS)
        self.assertEqual(rec["geo"]["pointMethod"], "osm_geometry_center_not_access")
        self.assertIsNone(rec["geo"]["area"])
        self.assertFalse(rec["quality"]["publishable"])
        self.assertIsNone(rec["slug"])

    def test_name_and_point_are_required(self):
        obj = osm_record("node", 12, "", "crag", lat=45.9, lon=10.9)
        self.assertEqual(normalize_osm(obj, TS)[1], "missing_name_or_location")

    def test_district_bbox_and_query_bounded(self):
        self.assertEqual(parse_bbox("45.87,10.82,45.99,11.03"), (45.87,10.82,45.99,11.03))
        for invalid in ("0,0,0,0", "35,5,49,20", "45,10,46", "46,12,45,13"):
            with self.assertRaises(ValueError):
                parse_bbox(invalid)
        query = query_osm((45.87,10.82,45.99,11.03))
        self.assertIn("climbing", query)
        self.assertIn("45.87,10.82,45.99,11.03", query)


class HierarchyTests(unittest.TestCase):
    def test_explicit_osm_membership_remains_unpublished(self):
        osm, ob = fixtures()
        records, review, report = normalize_batch(osm, ob, TS)
        by_id = {x["id"]: x for x in records}
        self.assertEqual(report["explicitRelationsPendingReview"], 1)
        self.assertEqual(by_id["osm:relation:33"]["relations"][0]["type"], "contains")
        self.assertEqual(by_id["osm:way:22"]["relations"][0]["type"], "part_of")
        self.assertFalse(by_id["osm:relation:33"]["relations"][0]["verifiedForPublication"])
        self.assertFalse(by_id["osm:way:22"]["quality"]["publishable"])
        self.assertEqual(report["publishedG2"], 0)

    def test_near_is_not_part_of(self):
        osm, ob = fixtures()
        records, _, _ = normalize_batch(osm, ob, TS)
        by_id = {x["id"]: x for x in records}
        self.assertEqual(by_id["osm:node:11"]["relations"], [])
        self.assertEqual(by_id["osm:node:55"]["relations"], [])
        self.assertEqual(by_id["openbeta:area:" + UUID]["relations"], [])

    def test_reject_unconfirmed_relation_roles(self):
        osm, _ = fixtures()
        osm["elements"][2]["members"][0]["role"] = ""
        records, _, report = normalize_batch(osm, None, TS)
        self.assertEqual(report["explicitRelationsPendingReview"], 0)
        self.assertFalse(any(x["relations"] for x in records))

    def test_duplicate_id_keeps_first_source_and_reviews_second(self):
        osm, _ = fixtures()
        osm["elements"].append(copy.deepcopy(osm["elements"][1]))
        records, review, _ = normalize_batch(osm, None, TS)
        self.assertEqual(sum(r["id"] == "osm:way:22" for r in records), 1)
        self.assertIn("duplicate_source_id", [x["reason"] for x in review])

    def test_openbeta_leaf_not_assumed_district(self):
        _, ob = fixtures()
        rec, reason = normalize_openbeta(ob["data"]["areas"][0], TS)
        self.assertIsNone(reason)
        self.assertEqual(rec["kind"], "climbing_area_unclassified")
        self.assertEqual(rec["sourceHierarchyTokens"], ["Italy", "Trentino", "Arco"])
        self.assertFalse(rec["quality"]["hierarchyVerified"])
        self.assertEqual(rec["source"]["licence"], "CC0-1.0")

    def test_different_sources_no_identity_merge(self):
        osm, ob = fixtures()
        ob["data"]["areas"][0]["area_name"] = "Falesia prova"
        ob["data"]["areas"][0]["metadata"] = {"lat": 45.91, "lng": 10.91}
        records, _, report = normalize_batch(osm, ob, TS)
        self.assertEqual(report["crossSourceMerges"], 0)
        self.assertEqual(len([x for x in records if x["name"] == "Falesia prova"]), 2)

    def test_unknown_site_is_in_review(self):
        osm, _ = fixtures()
        osm["elements"].append({"type": "node", "id": 91, "lat": 45.9, "lon": 10.9,
                                "tags": {"name": "Punto", "sport": "climbing"}})
        _, review, report = normalize_batch(osm, None, TS)
        self.assertEqual(report["reviewReasons"].get("unclassified_climbing_site"), 1)
        self.assertTrue(any(x["id"] == "node:91" for x in review))


class CliTests(unittest.TestCase):
    def test_staging_reproducible_and_not_published(self):
        osm, ob = fixtures()
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            osm_file, ob_file = td / "osm.json", td / "openbeta.json"
            osm["elements"][0]["user"] = "must-not-be-exported"
            osm["elements"][0]["uid"] = 12345
            osm_file.write_text(json.dumps(osm), encoding="utf8")
            ob_file.write_text(json.dumps(ob), encoding="utf8")
            dest = td / "staging"
            cmd = [sys.executable, str(root / "scripts/import_climbing_areas_g0_v1.py"),
                   "--fixture-osm", str(osm_file), "--fixture-openbeta", str(ob_file),
                   "--retrieved-at", TS, "--output", str(dest)]
            subprocess.run(cmd, cwd=root, check=True, capture_output=True, text=True)
            first = {f.name: f.read_bytes() for f in dest.glob("*.json")}
            subprocess.run(cmd, cwd=root, check=True, capture_output=True, text=True)
            second = {f.name: f.read_bytes() for f in dest.glob("*.json")}
            self.assertEqual(first, second)
            self.assertEqual(set(first), {"normalized.json", "review.json",
                                          "report.json", "source-manifest.json",
                                          "raw-osm-minimal.json", "raw-openbeta-areas.json"})
            raw = json.loads(first["raw-osm-minimal.json"])
            self.assertNotIn("user", raw["elements"][0])
            self.assertNotIn("uid", raw["elements"][0])
            report = json.loads(first["report.json"])
            self.assertEqual(report["seoPagesCreated"], 0)
            self.assertEqual(report["crossSourceMerges"], 0)
            self.assertEqual(report["publishedG2"], 0)

    def test_invalid_source_fails_closed(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as td:
            td = Path(td)
            bad = td / "bad.json"
            bad.write_text(json.dumps({"elements": "malformed"}), encoding="utf8")
            dest = td / "output"
            result = subprocess.run([sys.executable,
                str(root / "scripts/import_climbing_areas_g0_v1.py"),
                "--source", "osm", "--fixture-osm", str(bad), "--output", str(dest)],
                cwd=root, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(dest.exists())


if __name__ == "__main__":
    unittest.main()
