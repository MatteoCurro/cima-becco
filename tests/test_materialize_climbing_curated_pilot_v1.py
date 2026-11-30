"""Fail-closed tests for curated G1 manifest and nonpublic review payload."""
import copy
import unittest
from scripts.materialize_climbing_curated_pilot_v1 import materialize, SCHEMA

SITE = "cragguide:/crags/rocca-pendice"
SECTOR = SITE + "/dinamiche"
ROUTE = "cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8"

def fixture():
    rows = [
        {"id": SITE, "kind": "site", "name": "Rocca Pendice", "parentId": None,
         "point": {"lat":45.3383,"lon":11.6902,"method":"source_site_coordinates","role":"source_reported_position"},
         "sourceProvider":"cragguide","sourceUrl":"https://crag.guide/crags/rocca-pendice","sourceOnly":False},
        {"id":SECTOR,"kind":"sector","name":"Dinamiche","parentId":SITE,
         "point":{"lat":45.3383,"lon":11.6902,"method":"source_parent_site_reference",
                  "role":"site_reference_not_sector","coordinateSourceKey":SITE},
         "sourceProvider":"cragguide","sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche","sourceOnly":False},
        {"id":ROUTE,"kind":"route","name":"Dinosauri","parentId":SECTOR,
         "gradeReported":None,"gradeSystemReported":None,
         "sourceProvider":"cragguide","sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche","sourceOnly":False},
    ]
    return {"schema":"cimabecco.climbing-curated-source-reconciliation.staging.v1",
        "publicationEnabled":False,"approvalScope":"CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E",
        "sourceIndexSha256":"pilot:test","audit":{"approvedCandidateCount":3,
            "requiresPrivateReviewCount":79,"sameAsOsmAutomaticallyPromoted":0,
            "sourceRowsDestroyed":0,"adminReviewRowsPersisted":0,"publicPagesDeployed":0},
        "approvedCandidates":rows}

class TestCuratedPublication(unittest.TestCase):
    def test_legitimate_hierarchy_is_g1_only_and_noindex(self):
        f=fixture()
        before=copy.deepcopy(f)
        out=materialize(f)
        self.assertEqual(f,before)
        self.assertEqual(out["schema"],SCHEMA)
        self.assertTrue(out["publicationEnabled"])
        self.assertFalse(out["seoIndexable"])
        self.assertFalse(out["individualSeoPagesEnabled"])
        self.assertEqual(out["counts"],{"route":1,"sector":1,"site":1})
        self.assertEqual(out["heldForPrivateReviewCount"],79)
        self.assertIsNone(out["records"][-1]["gradeReported"])
        self.assertEqual(out["records"][1]["point"]["role"],"site_reference_not_sector")
        self.assertNotIn("approvedCandidates",out)
    def test_reject_any_private_data(self):
        f=fixture()
        f["approvedCandidates"][0]["reviewReasons"]=["not_approved"]
        with self.assertRaises(ValueError):
            materialize(f)
    def test_unverified_parent_fails_closed(self):
        f=fixture()
        f["approvedCandidates"][2]["parentId"]="not-a-real-sector"
        with self.assertRaises(ValueError):
            materialize(f)
    def test_reference_must_be_site_ancestor(self):
        f=fixture()
        f["approvedCandidates"][1]["point"]["lat"]=44.0
        with self.assertRaises(ValueError):
            materialize(f)
    def test_reject_unapproved_legacy_source(self):
        f=fixture()
        f["approvedCandidates"][0]["id"]="osm:way:123"
        with self.assertRaises(ValueError):
            materialize(f)
    def test_schema_and_counts_are_mandatory(self):
        f=fixture()
        f["publicationEnabled"]=True
        with self.assertRaises(ValueError):
            materialize(f)
        f=fixture()
        f["audit"]["approvedCandidateCount"]=12
        with self.assertRaises(ValueError):
            materialize(f)

if __name__=="__main__":
    unittest.main()
