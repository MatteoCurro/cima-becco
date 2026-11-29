"""Offline regression gate for ferrata G0 importer and its source topology."""
from copy import deepcopy
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from import_via_ferrata_g0_v1 import (
    BBOX, _historical_index, _historic_review, _safe_output, normalize,
    query_for_bbox, validate_source, write_outputs,
)

AT = "2026-11-29T05:00:00+00:00"


def way(ident, ids, coordinates, tags):
    return {
        "type": "way", "id": ident, "version": 3,
        "timestamp": "2026-11-28T10:00:00Z",
        "nodes": ids, "geometry": [
            {"lat": p[1], "lon": p[0]} for p in coordinates],
        "tags": tags,
    }


def relation(ident, route, ids, name):
    return {
        "type": "relation", "id": ident, "version": 2,
        "timestamp": "2026-11-28T11:00:00Z",
        "tags": {"type": "route", "route": route, "name": name},
        "members": [
            {"type": "way", "ref": i, "role": ""} for i in ids],
    }


def source():
    return {"elements": [
        way(10, [101, 102], [[11.700, 46.400], [11.701, 46.400]], {
            "highway": "via_ferrata", "name": "Ferrata Inventata",
            "via_ferrata_scale": "B", "reg_ref": "E999",
        }),
        way(11, [102, 103], [[11.701, 46.400], [11.702, 46.401]], {
            "highway": "path", "sac_scale": "demanding_mountain_hiking",
        }),
        way(12, [301, 302], [[11.701, 46.400], [11.704, 46.400]], {
            "highway": "path", "name": "Klettersteig da verificare",
        }),
        way(13, [401, 402], [[11.705, 46.400], [11.706, 46.400]], {
            "highway": "path", "name": "Sentiero attrezzato",
            "sac_scale": "alpine_hiking",
        }),
        way(14, [501, 502], [[11.706, 46.400], [11.707, 46.400]], {
            "highway": "primary", "name": "Ferrata sbagliata",
            "via_ferrata": "yes",
        }),
        relation(100, "via_ferrata", [10, 11, 999], "Ferrata Inventata"),
        relation(101, "hiking", [12], "Ferrata da verificare"),
        relation(102, "hiking", [13], "Sentiero attrezzato"),
    ]}


class FerrataG0Tests(unittest.TestCase):
    def test_query_is_bounded_and_never_fetches_distant_relation_geometry(self):
        q = query_for_bbox()
        self.assertIn('way["highway"="via_ferrata"]', q)
        self.assertIn('way["via_ferrata_scale"]', q)
        self.assertIn('relation["type"="route"]', q)
        self.assertEqual(q.count("out meta geom;"), 1)
        self.assertEqual(q.count("out meta;"), 1)
        self.assertLess(q.index("out meta geom;"), q.index('relation["type"="route"]'))
        self.assertNotIn("way(r", q)
        self.assertNotIn("bicycle", q)
        with self.assertRaises(ValueError):
            query_for_bbox((46, 11, 47, 12))

    def test_distinct_evidence_and_original_scale_without_grade_conversion(self):
        record = normalize(source(), captured_at=AT)
        self.assertEqual(record["qualityGate"], "G0")
        self.assertFalse(record["isPublished"])
        self.assertFalse(record["seoIndexable"])
        self.assertFalse(record["routeCatalogueModified"])
        self.assertEqual(record["counts"]["physicalFerrataCandidateSegments"], 3)
        segments = {x["sourceIds"]["osmWay"]: x for x in record["segments"]}
        self.assertEqual(set(segments), {"way/10", "way/11", "way/12"})
        self.assertEqual(segments["way/10"]["evidence"], "explicit_osm_way")
        self.assertEqual(segments["way/11"]["evidence"], "ferrata_relation_member_only")
        self.assertEqual(segments["way/12"]["evidence"], "name_only")
        self.assertEqual(segments["way/10"]["technicalScaleOriginal"]["value"], "B")
        self.assertEqual(segments["way/10"]["technicalScaleOriginal"]["method"], "reported")
        self.assertEqual(segments["way/10"]["technicalScaleOriginal"]["licence"], "ODbL 1.0")
        self.assertIsNone(segments["way/11"]["technicalScaleOriginal"])
        self.assertIsNone(segments["way/12"]["caiDifficulty"])
        for item in record["segments"]:
            self.assertEqual(item["qualityGate"], "G0")
            self.assertFalse(item["quality"]["equipmentInspected"])
            self.assertFalse(item["quality"]["accessVerified"])
            self.assertFalse(item["quality"]["routingAllowed"])
            self.assertEqual(len(item["osmNodeIds"]), len(item["geometry"]["coordinates"]))
        # CAI EEA or a merely equipped route is not a ferrata.
        self.assertNotIn("way/13", segments)
        # Non-walking road class is never silently promoted to a path.
        self.assertNotIn("way/14", segments)

    def test_missing_relation_members_and_distinct_osm_node_ids(self):
        record = normalize(source(), captured_at=AT)
        routes = {x["id"]: x for x in record["itineraryRelations"]}
        self.assertEqual(set(routes), {"osm:relation/100", "osm:relation/101"})
        self.assertEqual(routes["osm:relation/100"]["unresolvedMemberWayIds"], [999])
        self.assertFalse(routes["osm:relation/100"]["topologyContinuousOnlyInObservedOSMWays"])
        self.assertIsNone(routes["osm:relation/100"]["itineraryGeometry"])
        self.assertEqual(routes["osm:relation/101"]["evidence"], "name_only")
        # Way 12 starts at identical coordinates to node 102, but different ID 301.
        segments = {x["sourceIds"]["osmWay"]: x for x in record["segments"]}
        self.assertEqual(segments["way/12"]["osmNodeIds"][0], 301)
        self.assertEqual(segments["way/11"]["osmNodeIds"][0], 102)
        self.assertEqual(segments["way/12"]["geometry"]["coordinates"][0],
                         segments["way/11"]["geometry"]["coordinates"][0])

    def test_historical_sat_vf_is_not_current_or_identity_proof(self):
        historic = {
            "E999": [{
                "satTrailNumber": "E999", "categoryAsOf": "2025-11-30",
                "historicalOfficialCategory": "VF",
                "historicalDifficultyAsPrinted": "EEA-D",
                "sourceRow": 999,
            }]
        }
        item = normalize(source(), captured_at=AT, sat_index=historic)["segments"][0]
        link = item["historicalSatCodeCandidates"][0]
        self.assertEqual(link["historicalOfficialCategory"], "VF")
        self.assertEqual(link["historicalDifficultyOriginal"], "EEA-D")
        self.assertFalse(link["identityVerified"])
        self.assertFalse(link["currentCategoryVerified"])
        self.assertEqual(link["matchMethod"], "unverified_exact_textual_code")
        dup = _historic_review({"ref": "E999"}, {"E999": historic["E999"] * 2})
        self.assertEqual(len(dup), 2)
        self.assertEqual(dup[0]["reviewReason"], "duplicate_historical_code")

    def test_reject_partial_or_duplicated_osm_source(self):
        for bad in [
            {"elements": []},
            {"elements": [source()["elements"][0]] * 5001},
            {"elements": source()["elements"], "remark": "runtime error"},
            {"elements": [source()["elements"][0]] * 2},
            {"elements": [{"type": "node", "id": 7}]},
        ]:
            with self.assertRaises(ValueError):
                validate_source(bad)
        with self.assertRaises(ValueError):
            normalize({"elements": [way(8, [1, 2],
                [[11.7, 46.4], [11.7, 46.4]], {"highway": "path"})]})

    def test_replay_identical_bytes_and_immutable_original(self):
        data = source()
        normalized = normalize(data, captured_at=AT)
        with tempfile.TemporaryDirectory() as tmp:
            p1 = write_outputs(Path(tmp), data, normalized, record_original=True)
            before = p1.read_bytes()
            checksum = normalized["sourceSnapshotSha256"]
            raw = Path(tmp) / "raw" / f"{checksum}.json"
            self.assertTrue(raw.is_file())
            p2 = write_outputs(Path(tmp), data, normalized, record_original=True)
            self.assertEqual(p2.read_bytes(), before)
            raw.write_text("tampered", encoding="utf-8")
            with self.assertRaises(ValueError):
                write_outputs(Path(tmp), data, normalized, record_original=True)

    def test_fail_closed_on_public_output(self):
        with self.assertRaises(ValueError):
            _safe_output(ROOT / "public/data/atlas/ferrata")
        with self.assertRaises(ValueError):
            _safe_output(ROOT / "data/snapshots/ferrata")

    def test_cli_replay_offline_preserves_no_publication(self):
        with tempfile.TemporaryDirectory() as tmp:
            sample = Path(tmp) / "source.json"
            sample.write_text(json.dumps(source()), encoding="utf-8")
            out = Path(tmp) / "staging"
            cmd = [
                sys.executable, str(ROOT / "scripts/import_via_ferrata_g0_v1.py"),
                "--source", str(sample), "--out-dir", str(out),
                "--captured-at", AT, "--without-sat-history",
            ]
            one = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(one.returncode, 0, one.stderr)
            first = (out / "via-ferrata-candidates-g0-v1.json").read_bytes()
            two = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(two.returncode, 0, two.stderr)
            self.assertEqual(first, (out / "via-ferrata-candidates-g0-v1.json").read_bytes())
            info = json.loads(first)
            self.assertEqual(info["capturedAtUtc"], AT)
            self.assertFalse(info["isPublished"])
            self.assertIsNone(info["itineraryRelations"][0]["itineraryGeometry"])


    def test_zero_is_real_osm_grade_and_unknown_is_not_a_grade(self):
        zero = way(50, [901, 902],
                   [[11.7, 46.40], [11.701, 46.401]],
                   {"highway": "path", "via_ferrata_scale": "0"})
        out = normalize({"elements": [zero]}, captured_at=AT)
        self.assertEqual(out["segments"][0]["evidence"], "explicit_osm_way")
        self.assertEqual(out["segments"][0]["technicalScaleOriginal"]["value"], "0")
        unknown = way(51, [903, 904],
                      [[11.7, 46.40], [11.701, 46.401]],
                      {"highway": "via_ferrata", "via_ferrata_scale": "unknown"})
        out = normalize({"elements": [unknown]}, captured_at=AT)
        self.assertEqual(out["segments"][0]["evidence"], "explicit_osm_way")
        self.assertIsNone(out["segments"][0]["technicalScaleOriginal"])


if __name__ == "__main__":
    unittest.main()
