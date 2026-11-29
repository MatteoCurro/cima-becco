"""Strict Wikidata identification: independent class, name and coordinates."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scripts.import_climbing_areas_g0_v1 import normalize_batch
from scripts.verify_climbing_area_wikidata_g1_v1 import (
    MAX_DISTANCE_M, check_entity, extract_earth_coords, haversine_m,
    normalized_name, qid_for_source, verify
)

TS = "2026-11-29T05:30:00+00:00"
QID = "Q123456789"
CLASS = "Q1640361"


def raw(qid=QID, eid=202, name="Area fittizia", lat=45.90, lon=10.90):
    tags = {"name": name, "climbing": "area"}
    if qid is not None:
        tags["wikidata"] = qid
    return {"elements": [{
        "type": "node", "id": eid, "lat": lat, "lon": lon, "tags": tags
    }]}


def data(payload=None):
    return normalize_batch(payload or raw(), None, TS)[0][0]


def statement(item, key):
    return {"mainsnak": {"datavalue": {"value": {key: item}}}}


def wd(qid=QID, label="Area fittizia", klass=CLASS, lat=45.9001, lon=10.9001):
    return {"entities": {qid: {
        "id": qid,
        "labels": {"it": {"language": "it", "value": label}},
        "claims": {
            "P31": [statement(klass, "id")],
            "P625": [{"mainsnak": {"datavalue": {"value": {
                "latitude": lat, "longitude": lon,
                "globe": "http://www.wikidata.org/entity/Q2"
            }}}}],
        }
    }}}


class IndependentWikidataTests(unittest.TestCase):
    def test_valid_critical_identity_evidence_g1_not_seo(self):
        rec = data()
        out, reason = check_entity(rec, QID, wd(), TS)
        self.assertIsNone(reason)
        self.assertEqual(out["quality"]["gate"], "G0")
        self.assertTrue(out["quality"]["g1IdentityEvidenceReady"])
        self.assertTrue(out["quality"]["crossSourceIdentityVerified"])
        self.assertFalse(out["quality"]["publishable"])
        self.assertFalse(out["quality"]["seoIndexable"])
        self.assertIsNone(out["slug"])
        self.assertEqual(out["sourceIds"]["wikidata"], QID)
        self.assertLess(out["identityEvidence"]["osmLocatorDistanceM"], MAX_DISTANCE_M)
        self.assertEqual(rec["quality"]["gate"], "G0")

    def test_same_name_and_coordinates_without_qid_is_not_g1(self):
        record = data(raw(qid=None))
        value, reason = qid_for_source(record, [raw(qid=None)])
        self.assertIsNone(value)
        self.assertEqual(reason, "missing_or_ambiguous_wikidata_id")
        verified, review, _ = verify([record], [raw(qid=None)], lambda _: wd(), TS)
        self.assertEqual(verified, [])
        self.assertTrue(review)

    def test_wikidata_type_must_be_explicit_climbing_area(self):
        result, reason = check_entity(data(), QID, wd(klass="Q5"), TS)
        self.assertIsNone(result)
        self.assertEqual(reason, "wikidata_not_explicit_climbing_area")

    def test_name_must_match_a_label_or_alias(self):
        result, reason = check_entity(data(), QID, wd(label="Un'altra falesia"), TS)
        self.assertIsNone(result)
        self.assertEqual(reason, "name_not_confirmed_by_wikidata")

    def test_accented_and_case_insensitive_names(self):
        payload = raw(name="Àrea Val D'èl")
        record = data(payload)
        entity = wd(label="area VAL d'el")
        result, reason = check_entity(record, QID, entity, TS)
        self.assertIsNone(reason)
        self.assertIsNotNone(result)

    def test_mismatch_point_blocks_g1(self):
        result, reason = check_entity(data(), QID, wd(lat=45.91, lon=10.91), TS)
        self.assertIsNone(result)
        self.assertEqual(reason, "independent_coordinates_conflict")

    def test_missing_wikidata_coordinates_blocks_g1(self):
        entity = wd()
        del entity["entities"][QID]["claims"]["P625"]
        result, reason = check_entity(data(), QID, entity, TS)
        self.assertIsNone(result)
        self.assertEqual(reason, "wikidata_coordinate_missing_or_ambiguous")

    def test_non_earth_coordinates_do_not_count(self):
        entity = wd()
        value = entity["entities"][QID]["claims"]["P625"][0]["mainsnak"]["datavalue"]["value"]
        value["globe"] = "http://www.wikidata.org/entity/Q111"
        self.assertEqual(extract_earth_coords(entity["entities"][QID]), [])

    def test_wrong_qid_or_entity_identity_blocked(self):
        ent = wd()
        ent["entities"][QID]["id"] = "Q42"
        result, reason = check_entity(data(), QID, ent, TS)
        self.assertIsNone(result)
        self.assertEqual(reason, "wikidata_entity_mismatch")

    def test_raw_source_different_type_blocks(self):
        original = raw()
        other = copy.deepcopy(original)
        other["elements"][0]["tags"]["climbing"] = "crag"
        qid, reason = qid_for_source(data(original), [other])
        self.assertIsNone(qid)
        self.assertEqual(reason, "raw_source_type_or_name_mismatch")

    def test_duplicate_qid_claimants_block_both(self):
        a = raw(eid=100)
        b = raw(eid=101)
        records = normalize_batch({"elements": a["elements"] + b["elements"]}, None, TS)[0]
        out, rev, rep = verify(records, [a, b], lambda _: wd(), TS)
        self.assertEqual(out, [])
        self.assertEqual(rep["g1IdentityEvidenceReady"], 0)
        self.assertEqual(rep["wikidataEntitiesChecked"], 0)
        self.assertIn("qid_claimed_by_multiple_osm_areas", [x["reason"] for x in rev])

    def test_qid_conflict_between_cells_blocks(self):
        a = raw()
        b = raw(qid="Q123456788")
        _, reason = qid_for_source(data(a), [a, b])
        self.assertEqual(reason, "conflicting_source_tags_between_cells")

    def test_external_fetch_failure_remains_review_not_identity(self):
        def broken(_):
            raise OSError("temporary source problem")
        valid, review, rep = verify([data()], [raw()], broken, TS)
        self.assertEqual(valid, [])
        self.assertEqual(rep["reviewCount"], 1)
        self.assertEqual(review[0]["reason"], "wikidata_fetch_failed")

    def test_limit_defers_extra_qid(self):
        a = raw(eid=100)
        b = raw(qid="Q123456788", eid=101)
        combined = normalize_batch({"elements": a["elements"] + b["elements"]}, None, TS)[0]
        valid, review, rep = verify(combined, [a, b], lambda q: wd(qid=q), TS, limit=1)
        self.assertEqual(rep["wikidataEntitiesChecked"], 1)
        self.assertEqual(len(valid), 1)
        self.assertIn("verification_cap_deferred", [x["reason"] for x in review])

    def test_cli_offline_fixture_and_replay(self):
        root = Path(__file__).resolve().parents[1]
        script = root / "scripts/verify_climbing_area_wikidata_g1_v1.py"
        with tempfile.TemporaryDirectory() as temp:
            d = Path(temp)
            rawdir = d / "raw"
            fixtures = d / "wd"
            rawdir.mkdir()
            fixtures.mkdir()
            g0 = {"schemaVersion": 1, "records": [data()]}
            (d / "normalized.json").write_text(json.dumps(g0))
            (rawdir / "raw-arco_sarca.json").write_text(json.dumps(raw()))
            (fixtures / (QID + ".json")).write_text(json.dumps(wd()))
            out = d / "staging"
            cmd = [sys.executable, str(script), "--normalized", str(d / "normalized.json"),
                   "--raw-dir", str(rawdir), "--wikidata-fixtures", str(fixtures),
                   "--retrieved-at", TS, "--output", str(out)]
            a = subprocess.run(cmd, cwd=root, capture_output=True, text=True)
            self.assertEqual(a.returncode, 0, a.stderr)
            previous = {f.name: f.read_bytes() for f in out.iterdir()}
            b = subprocess.run(cmd, cwd=root, capture_output=True, text=True)
            self.assertEqual(b.returncode, 0, b.stderr)
            self.assertEqual(previous, {f.name: f.read_bytes() for f in out.iterdir()})
            self.assertEqual(set(previous),
                             {"g1-identity-evidence.json", "review.json", "report.json"})
            report = json.loads(previous["report.json"])
            self.assertEqual(report["g1IdentityEvidenceReady"], 1)
            self.assertEqual(report["publishedG1"], 0)
            self.assertEqual(report["seoPagesCreated"], 0)


if __name__ == "__main__":
    unittest.main()
