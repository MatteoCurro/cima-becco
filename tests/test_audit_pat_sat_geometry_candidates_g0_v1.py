"""G0 PAT↔SAT source crosswalk contracts; no publication or false topology."""
import copy
from hashlib import sha256
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from pyproj import Transformer
from audit_pat_sat_geometry_candidates_g0_v1 import (
    build_candidates, CHANNEL, _evidence, _segments, _projection,
)

PAT_ZIP = b"official PAT source ZIP test placeholder"
SAT_ZIP = b"official SAT source ZIP test placeholder"
A = [650000., 5150000.]
B = [650100., 5150000.]
C = [650200., 5150000.]
D = [660000., 5160000.]
E = [660100., 5160000.]
LATLON = Transformer.from_crs("EPSG:25832", "EPSG:4326", always_xy=True)


def pat_row(number, objectid, lines, ended=False):
    return {
        "sourceRecordId": f"pat-siat:objectid/{objectid}",
        "sourceIds": {"patObjectId": str(objectid),
                      "patClassId": "tur006_" + number if number else None,
                      "patNumero": number},
        "originalFields": {"numero": number or None},
        "originalTemporal": {"dataagg": "2026-06-04 00:00:00",
                             "datafine": "2026-06-04 16:03:16" if ended else None,
                             "hasDataFine": ended},
        "geo": {"crs": "EPSG:25832",
                "geometry": {"type": "MultiLineString",
                             "coordinates": lines}},
        "quality": {"gate": "G0", "routingAllowed": False},
    }


def sat_row(code, points):
    return {
        "sourceIds": {"satTrailNumberReported": code},
        "sourceRecordFingerprint": "c" * 64,
        "originalDifficulty": {"value": "EE"},
        "geo": {"geometry": {
            "type": "LineString",
            "coordinates": [list(LATLON.transform(*p)) for p in points],
        }},
    }


def fixture():
    rows = [
        pat_row("E613", "1", [[A, B]], ended=True),
        pat_row("E613", "2", [[A, B]]),
        pat_row("E613", "3", [[B, C]]),
        pat_row(None, "4", [[D, E]]),
    ]
    p = {"releaseChannel": "PAT_SIAT_ALPINE_PHYSICAL_GEOMETRY_G0_V1",
         "isPublished": False,
         "source": {"originalArchiveSha256": sha256(PAT_ZIP).hexdigest()},
         "records": rows}
    audit = {"releaseChannel": "PAT_SIAT_ALPINE_PHYSICAL_GEOMETRY_G0_V1",
             "isPublished": False,
             "source": {"datasetId": "pat:test",
                        "originalArchiveSha256": sha256(PAT_ZIP).hexdigest(),
                        "nativeCrs": "EPSG:25832"},
             "counts": {"sourceRows": len(rows)},
             "quality": {"SATCrosswalkVerified": False,
                         "publicationAllowed": False}}
    s = {"releaseChannel": "SAT_TRAILS_TYPED_SOURCE_G0_V1",
         "isPublished": False,
         "sourceArchiveSha256": sha256(SAT_ZIP).hexdigest(),
         "quality": {"osmCrosswalkVerified": False},
         "records": [sat_row("E613", [A, B, C])]}
    return p, audit, s


def run(p=None, audit=None, sat=None, patzip=PAT_ZIP, satzip=SAT_ZIP):
    x, y, z = fixture()
    return build_candidates(
        p if p is not None else x,
        audit if audit is not None else y,
        sat if sat is not None else z,
        original_pat_zip=patzip, original_sat_zip=satzip)


class PATSatGeometrySourceG0(unittest.TestCase):
    def test_source_code_and_bidirectional_coverage_remain_only_candidates(self):
        result = run()
        self.assertEqual(result["releaseChannel"], CHANNEL)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["quality"]["SATCrosswalkVerified"])
        self.assertFalse(result["quality"]["routingAllowed"])
        self.assertFalse(result["quality"]["currentSA_SAA_VFVerified"])
        self.assertFalse(result["quality"]["dataFineInterpretedAsClosure"])
        self.assertEqual(result["counts"]["patUnnumberedRowsHeld"], 1)
        self.assertEqual(result["counts"]["verifiedCanonicalCrosswalks"], 0)
        group = result["candidateGroups"][0]
        self.assertEqual(group["satCode"], "E613")
        self.assertEqual(group["status"], "strong_geometry_candidate_review")
        self.assertEqual(group["counts"]["patWithDataFine"], 1)
        self.assertEqual(group["counts"]["patWithoutDataFine"], 2)
        self.assertEqual(group["patObjectIds"], ["1", "2", "3"])
        self.assertEqual(group["satVerticesToNonEndedPatUnion"]["within40mFraction"], 1)
        self.assertFalse(group["quality"]["canonicalIdentityVerified"])
        self.assertTrue(group["patRows"][0]["noDataFineNotProofOfCurrentStatus"])
        self.assertFalse(group["quality"]["sourceNoDataFineMeansOpen"])

    def test_short_fragment_not_confused_with_complete_route(self):
        pat, audit, sat = fixture()
        pat["records"] = [pat["records"][1]] # one short piece A→B
        audit["counts"]["sourceRows"] = 1
        result = run(pat, audit, sat)
        group = result["candidateGroups"][0]
        self.assertEqual(group["status"], "partial_or_mixed_geometry_review")
        self.assertLess(group["satVerticesToNonEndedPatUnion"]["within40mFraction"], .90)
        self.assertTrue(group["patRows"][0]["geometryCompatibleForReview"])

    def test_historical_only_never_claims_current(self):
        pat, audit, sat = fixture()
        pat["records"] = [pat["records"][0]]
        audit["counts"]["sourceRows"] = 1
        group = run(pat, audit, sat)["candidateGroups"][0]
        self.assertEqual(group["status"], "only_source_rows_with_datafine_review")
        self.assertIsNone(group["satVerticesToNonEndedPatUnion"])

    def test_duplicate_sat_number_hard_hold_even_if_geometry_matches(self):
        pat, audit, sat = fixture()
        sat["records"].append(copy.deepcopy(sat["records"][0]))
        group = run(pat, audit, sat)["candidateGroups"][0]
        self.assertEqual(group["status"], "duplicate_sat_code_hold")
        self.assertNotIn("patRows", group)
        self.assertFalse(group["quality"]["crosswalkVerified"])

    def test_wrong_code_never_matched_on_nearby_geometry(self):
        pat, audit, sat = fixture()
        sat["records"][0]["sourceIds"]["satTrailNumberReported"] = "E614"
        result = run(pat, audit, sat)
        self.assertEqual(result["candidateGroups"][0]["status"], "no_sat_code_hold")
        self.assertEqual(result["counts"]["verifiedCanonicalCrosswalks"], 0)

    def test_geometry_disagreement_reflects_source_conflict(self):
        pat, audit, sat = fixture()
        sat["records"] = [sat_row("E613", [D, E])]
        group = run(pat, audit, sat)["candidateGroups"][0]
        self.assertEqual(group["status"], "geometry_conflict_review")
        self.assertFalse(any(x["geometryCompatibleForReview"] for x in group["patRows"]))

    def test_sha_and_crs_guard_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "PAT original ZIP SHA256"):
            run(patzip=b"tampered")
        with self.assertRaisesRegex(ValueError, "SAT original ZIP SHA256"):
            run(satzip=b"tampered")
        pat, audit, sat = fixture()
        pat["records"][0]["geo"]["crs"] = "EPSG:4326"
        with self.assertRaisesRegex(ValueError, "identity/CRS"):
            run(pat, audit, sat)

    def test_source_row_duplicate_object_id_rejected(self):
        pat, audit, sat = fixture()
        pat["records"][1]["sourceRecordId"] = pat["records"][0]["sourceRecordId"]
        with self.assertRaisesRegex(ValueError, "duplicated"):
            run(pat, audit, sat)

    def test_missing_sat_geometry_and_unrecognized_code_are_held(self):
        pat, audit, sat = fixture()
        sat["records"][0]["geo"] = None
        self.assertEqual(run(pat, audit, sat)["candidateGroups"][0]["status"],
                         "sat_missing_geometry_hold")
        pat, audit, sat = fixture()
        pat["records"][0]["sourceIds"]["patNumero"] = "613"
        pat["records"][0]["originalFields"]["numero"] = "613"
        result = run(pat, audit, sat)
        self.assertEqual(result["counts"]["patUnrecognizedFullCodeHeld"], 1)
        self.assertIn("613", result["heldPATNumberingSystems"]["originalNumberExamples"])
        self.assertTrue(result["heldPATNumberingSystems"]["mustNotInferSATIdentity"])

    def test_native_crs_and_sampled_distance(self):
        x, y = _projection().transform(*LATLON.transform(*A))
        self.assertAlmostEqual(x, A[0], delta=.02)
        self.assertAlmostEqual(y, A[1], delta=.02)
        met = _evidence([[tuple(A), tuple(B)]], _segments([[tuple(A),tuple(B)]]))
        self.assertEqual(met["p90DistanceM"], 0)
        self.assertEqual(met["within40mFraction"], 1)


if __name__ == "__main__":
    unittest.main()
