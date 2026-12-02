"""Offline regressions: no third-party material is promoted into Cima Becco."""
import json
import unittest

from scripts.audit_climbing_github_sources_g0_v1 import (
    audit, distance_m, parse_external, read_limited, review_candidates, validate_osm,
)


class GitHubClimbingAuditTests(unittest.TestCase):
    def setUp(self):
        self.osm = {
            "recordCount": 4,
            "records": [
                {"id": "osm:node:10", "sourceKind": "crag",
                 "name": "Parete Est", "lat": 45.338, "lng": 11.683},
                {"id": "osm:node:11", "sourceKind": "crag",
                 "name": "Parete Est", "lat": 45.339, "lng": 11.683},
                {"id": "osm:node:12", "sourceKind": "area",
                 "name": "Rocca Pendice", "lat": 45.338, "lng": 11.682},
                {"id": "osm:node:13", "sourceKind": "route",
                 "name": "Via non classificata", "lat": 45.338, "lng": 11.683},
            ],
        }
        self.bert = json.dumps([
            {"nome": "Parete Est", "lat": 45.33802, "lon": 11.68301,
             "descrizione": "DO NOT COPY", "mipiace": "5"},
            {"nome": "Rocca Pendice", "lat": 45.338, "lon": 11.682},
            {"nome": "Non collegata", "lat": 46.51, "lon": 12.4},
        ]).encode()
        self.imaluris = (
            b'{"$$indexCreated":{"fieldName":"id"}}\n'
            b'{"id":3,"nome":"Parete Est","latitudine":45.33804,'
            b'"longitudine":11.68302,"tipo":"Falesia","descrizione":"DO NOT COPY"}\n'
            b'{"id":4,"nome":"Palestra Indoor","latitudine":45.33,'
            b'"longitudine":11.68,"tipo":"Palestra"}\n'
        )

    def test_parse_both_sources_retains_only_whitelisted_fields(self):
        a, ignored = parse_external("bertozzir", self.bert)
        self.assertEqual(len(a), 3)
        self.assertEqual(ignored, {})
        self.assertNotIn("descrizione", str(a))
        b, ignored = parse_external("imaluris", self.imaluris)
        self.assertEqual(len(b), 1)
        self.assertEqual(ignored["non_falesia_type"], 1)
        self.assertEqual(b[0]["sourceRecordId"], "imaluris:falesia:3")

    def test_exact_name_nearby_is_not_verified_identity(self):
        osm = validate_osm(self.osm)
        rows, _ = parse_external("bertozzir", self.bert)
        matches = review_candidates(rows, osm)
        self.assertEqual(len(matches[0]["exactNameCandidates"]), 2)
        self.assertEqual(matches[0]["status"], "review_only")
        self.assertFalse(matches[0]["canonicalIdentityVerified"])
        self.assertFalse(matches[0]["parentRelationVerified"])
        self.assertFalse(matches[2]["exactNameCandidates"])
        self.assertTrue(all(v["osmId"] != "osm:node:13"
                            for item in matches for v in
                            item["exactNameCandidates"] + item["nearbyCandidates"]))

    def test_complete_report_has_no_cross_source_merges_or_seo(self):
        report = audit(self.osm, {"bertozzir": self.bert, "imaluris": self.imaluris},
                       {"erto": b'[{"nome":"Via senza grado"}, {"nome":"Via 2","grado":"6a"}]'},
                       checked_at="2026-11-29T00:00:00Z")
        self.assertEqual(report["reviewCandidateCount"], 4)
        self.assertEqual(report["sources"]["bertozzir"]["totalValidClimbingPlaces"], 3)
        self.assertEqual(report["sources"]["imaluris"]["totalValidClimbingPlaces"], 1)
        self.assertEqual(report["guideRouteLists"]["erto"]["routeRows"], 2)
        self.assertEqual(report["guideRouteLists"]["erto"]["withReportedGrade"], 1)
        self.assertEqual(report["crossSourceMerges"], 0)
        self.assertEqual(report["verifiedSectorParents"], 0)
        self.assertEqual(report["publishedG1"], 0)
        self.assertEqual(report["publishedG2"], 0)
        self.assertEqual(report["seoPagesCreated"], 0)
        self.assertFalse(report["publicationAllowed"])
        self.assertNotIn("DO NOT COPY", json.dumps(report))

    def test_malformed_json_or_incomplete_osm_is_not_promoted(self):
        with self.assertRaises(ValueError):
            parse_external("bertozzir", b'{"invalid":"dataset"}')
        with self.assertRaises(ValueError):
            validate_osm({"recordCount": 8, "records": []})
        with self.assertRaises(ValueError):
            read_limited("https://evil.example/falesie.json")

    def test_distance_is_in_metres(self):
        self.assertEqual(distance_m({"lat": 45.0, "lon": 11.0},
                                    {"lat": 45.0, "lon": 11.0}), 0)


if __name__ == "__main__":
    unittest.main()
