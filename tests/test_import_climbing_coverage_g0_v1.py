"""Offline tests for incremental multi-cell climbing coverage."""
from __future__ import annotations

import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from scripts.import_climbing_coverage_g0_v1 import (
    CELLS, content_signature, load_previous, reconcile, run
)
from scripts.import_climbing_areas_g0_v1 import normalize_batch

STAMP = "2026-11-29T05:00:00+00:00"
OB_UUID_1 = "20c8024a-5214-4764-8a17-377d21573fb9"
OB_UUID_2 = "c9df37b6-51c8-4ef9-9a94-2c5a1a0aa1e2"

def osm(name="Placche del Test", eid=100, lat=45.93, lon=10.94):
    return {"elements": [{"type": "node", "id": eid, "lat": lat, "lon": lon,
                          "user": "do not export", "uid": 1289,
                          "tags": {"name": name, "climbing": "crag",
                                   "climbing:rock": "limestone"}}]}

def openbeta(name="Placche del Test", uuid=OB_UUID_1):
    return {"data": {"areas": [{"uuid": uuid, "area_name": name,
                               "pathTokens": ["Italy", "test"],
                               "metadata": {"lat": 45.93, "lng": 10.94}}]}}

def normalized(payload=None, ob=None):
    return normalize_batch(payload, ob, STAMP)[0]


class CoverageIdentityTests(unittest.TestCase):
    def test_cells_are_valid_pilot_bboxes(self):
        from scripts.import_climbing_areas_g0_v1 import parse_bbox
        for bbox in CELLS.values():
            self.assertEqual(bbox, parse_bbox(",".join(map(str, bbox))))
        self.assertEqual(len(CELLS), len(set(CELLS)))

    def test_repeated_osm_id_across_cells_is_only_one(self):
        record = normalized(osm())[0]
        records, review, delta = reconcile({}, [("arco_sarca", [record]),
                                                ("val_di_mello", [copy.deepcopy(record)])])
        self.assertEqual(len(records), 1)
        self.assertEqual(delta["uniqueIdsThisBatch"], 1)
        self.assertEqual(delta["duplicateIdsBetweenBatches"], 1)
        self.assertEqual(review, [])

    def test_cross_provider_same_name_and_point_not_merged(self):
        left = normalized(osm())[0]
        right = normalized(ob=openbeta())[0]
        records, review, delta = reconcile({}, [("osm", [left]), ("openbeta", [right])])
        self.assertEqual(len(records), 2)
        self.assertEqual(delta["uniqueIdsThisBatch"], 2)
        self.assertEqual(review[0]["reason"], "slug_collision")
        self.assertTrue(review[0]["requiresDisambiguation"])
        self.assertNotEqual(records[0]["id"], records[1]["id"])

    def test_changed_value_remains_old_with_review(self):
        original = normalized(osm())[0]
        changed = copy.deepcopy(original)
        changed["facts"]["rock"]["value"] = "granite"
        results, review, delta = reconcile({original["id"]: original},
                                            [("arco_sarca", [changed])])
        self.assertEqual(results[0]["facts"]["rock"]["value"], "limestone")
        self.assertEqual(delta["changedHeldForReview"], 1)
        self.assertEqual(review[0]["reason"], "changed_existing_source_facts")

    def test_different_versions_same_id_in_cell_collision_review(self):
        original = normalized(osm())[0]
        changed = copy.deepcopy(original)
        changed["name"] = "Other"
        records, review, delta = reconcile({}, [("first", [original]), ("second", [changed])])
        self.assertEqual(records[0]["name"], original["name"])
        self.assertEqual(delta["duplicateIdsBetweenBatches"], 1)
        self.assertTrue(any(x["reason"] == "cross_batch_conflict" for x in review))

    def test_timestamp_change_is_not_content_change(self):
        original = normalized(osm())[0]
        changed = copy.deepcopy(original)
        changed["source"]["retrievedAt"] = "2026-11-30T05:00:00+00:00"
        changed["facts"]["rock"]["retrievedAt"] = "2026-11-30T05:00:00+00:00"
        self.assertEqual(content_signature(original), content_signature(changed))
        result, review, delta = reconcile({original["id"]: original}, [("cell", [changed])])
        self.assertEqual(delta["unchanged"], 1)
        self.assertEqual(review, [])
        self.assertEqual(result[0], original)

    def test_no_mass_deletion_of_missing_previous(self):
        old = normalized(osm())[0]
        new = normalized(osm(name="Una nuova", eid=101))[0]
        results, _, delta = reconcile({old["id"]: old}, [("new_cell", [new])])
        self.assertEqual(len(results), 2)
        self.assertEqual(delta["notObservedThisBatchPreserved"], 1)

    def test_reject_unsafe_and_duplicate_previous(self):
        old = normalized(osm())[0]
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "snapshot.json"
            file.write_text(json.dumps({"schemaVersion": 1, "records": [old, old]}))
            with self.assertRaises(ValueError):
                load_previous(file)
            changed = copy.deepcopy(old)
            changed["quality"]["gate"] = "G2"
            file.write_text(json.dumps({"schemaVersion": 1, "records": [changed]}))
            with self.assertRaises(ValueError):
                load_previous(file)

    def test_report_scope_does_not_claim_national_coverage(self):
        rec = normalized(osm())[0]
        self.assertEqual(rec["quality"]["gate"], "G0")
        self.assertIsNone(rec["slug"])
        self.assertFalse(rec["quality"]["seoIndexable"])
        self.assertIsNone(rec["geo"]["area"])


class CoverageCliTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(__file__).resolve().parents[1]
        self.script = self.root / "scripts/import_climbing_coverage_g0_v1.py"

    def run_cli(self, *argv):
        return subprocess.run([sys.executable, str(self.script), *map(str, argv)],
                              capture_output=True, cwd=self.root, text=True)

    def test_offline_replay_and_raw_minimized(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            fixtures = home / "fixtures"
            fixtures.mkdir()
            (fixtures / "osm_arco_sarca.json").write_text(json.dumps(osm()))
            (fixtures / "osm_val_di_mello.json").write_text(json.dumps(osm()))
            (fixtures / "ob_00000.json").write_text(json.dumps(openbeta()))
            (fixtures / "ob_00025.json").write_text(json.dumps(openbeta("Another area", OB_UUID_2)))
            target = home / "build"
            cmd = ("--fixture-dir", fixtures, "--cells", "arco_sarca,val_di_mello",
                   "--max-cells", "2", "--source", "both", "--openbeta-pages", "2",
                   "--page-size", "1", "--retrieved-at", STAMP, "--output", target)
            # Page size 1, so offset second page should be 1.
            (fixtures / "ob_00001.json").write_text(
                (fixtures / "ob_00025.json").read_text())
            a = self.run_cli(*cmd)
            self.assertEqual(a.returncode, 0, a.stderr)
            before = {p.name: p.read_bytes() for p in target.glob("*.json")}
            b = self.run_cli(*cmd)
            self.assertEqual(b.returncode, 0, b.stderr)
            after = {p.name: p.read_bytes() for p in target.glob("*.json")}
            self.assertEqual(before, after)
            self.assertEqual(json.loads(before["report.json"])["crossProviderMerges"], 0)
            report = json.loads(before["report.json"])
            self.assertEqual(report["normalizedG0"], 3)
            self.assertEqual(report["uniqueIdsThisBatch"], 3)
            self.assertEqual(report["publishedG2"], 0)
            self.assertEqual(report["seoPagesCreated"], 0)
            self.assertEqual(report["sourceBatchesSucceeded"], 4)
            raw = json.loads(before["raw-arco_sarca.json"])
            self.assertNotIn("uid", raw["elements"][0])
            self.assertNotIn("user", raw["elements"][0])

    def test_one_bad_cell_keeps_partial_audit_not_complete(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            fixtures = home / "fixtures"
            fixtures.mkdir()
            (fixtures / "osm_arco_sarca.json").write_text(json.dumps(osm()))
            target = home / "build"
            cmd = ("--fixture-dir", fixtures, "--cells", "arco_sarca,val_di_mello",
                   "--max-cells", "2", "--source", "osm", "--output", target,
                   "--retrieved-at", STAMP)
            result = self.run_cli(*cmd, "--require-complete")
            self.assertNotEqual(result.returncode, 0)
            report = json.loads((target / "report.json").read_text())
            self.assertFalse(report["coverageCompleteForRequestedBatches"])
            self.assertEqual(len(report["sourceBatchFailures"]), 1)
            self.assertEqual(report["normalizedG0"], 1)

    def test_all_sources_fail_and_no_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            fixtures = root / "fixtures"
            fixtures.mkdir()
            bad = root / "output"
            result = self.run_cli("--source", "osm", "--cells", "arco_sarca",
                                  "--fixture-dir", fixtures, "--output", bad)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(bad.exists())

    def test_bounds_and_source_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for opts in (
                ("--max-cells", "1", "--cells", "arco_sarca,val_di_mello"),
                ("--cells", "unknown"),
                ("--cells", "arco_sarca,arco_sarca"),
                ("--openbeta-pages", "99"),
                ("--page-size", "0"),
                ("--openbeta-start", "-1"),
            ):
                out = root / "out"
                result = self.run_cli(*opts, "--source", "osm",
                                      "--fixture-dir", root, "--output", out)
                self.assertNotEqual(result.returncode, 0, opts)
                self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
