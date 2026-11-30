"""Approved technical facts must never create identities or expose moderation."""
import copy
import unittest
from scripts.merge_approved_climbing_technical_fields_v1 import merge_approved

SITE="cragguide:/crags/rocca-pendice"
ROUTE="cragguide:route:128c758c-65d8-4e00-9d5f-f0a65627b111"
URL="https://crag.guide/crags/rocca-pendice/parete"

def row():
    return {"id":ROUTE,"kind":"route","name":"Simona","parentId":SITE,
            "sourceProvider":"cragguide","sourceUrl":URL,"sourceOnly":False,
            "gradeReported":"5a","gradeSystemReported":"French"}

def current():
    return {"schema":"cimabecco.climbing-curated-public.v1",
            "publicationEnabled":True,"qualityGate":"G1","seoIndexable":False,
            "counts":{"site":1,"route":1},"records":[row()]}

def stage():
    item=row()
    item.update({"lengthReportedM":20,"boltsCountReported":6,
        "factProvenance":{
            "lengthReportedM":{"sourceProvider":"cragguide","sourceUrl":URL,
               "sourceEntityId":ROUTE,"method":"source_route_meta_exact_uuid"},
            "boltsCountReported":{"sourceProvider":"cragguide","sourceUrl":URL,
               "sourceEntityId":ROUTE,"method":"source_route_meta_exact_uuid"}}})
    return {"schema":"cimabecco.climbing-curated-source-reconciliation.staging.v1",
            "approvalScope":"CANDIDATES_ONLY_NEEDS_FRONTEND_AND_ADMIN_E2E",
            "publicationEnabled":False,"seoIndexable":False,
            "approvedCandidates":[item],
            "audit":{"approvedCandidateCount":1,"sourceRowsDestroyed":0,
                     "sameAsOsmAutomaticallyPromoted":0}}

class TestApprovedTechnicalBackfill(unittest.TestCase):
    def test_approved_bolts_add_only_fact_and_provenance(self):
        old=current();before=copy.deepcopy(old)
        published,audit=merge_approved(old,stage())
        self.assertEqual(old,before)
        self.assertEqual(published["records"][0]["boltsCountReported"],6)
        self.assertEqual(published["records"][0]["lengthReportedM"],20)
        self.assertEqual(published["records"][0]["factProvenance"]["boltsCountReported"]["sourceEntityId"],ROUTE)
        self.assertEqual(audit["added:boltsCountReported"],1)
        self.assertEqual(audit["newCanonicalRecords"],0)
        self.assertEqual(audit["reviewRecordsPublished"],0)
        self.assertEqual(published["counts"],old["counts"])
    def test_existing_length_does_not_regress(self):
        old=current()
        old["records"][0]["lengthReportedM"]=20
        old["records"][0]["factProvenance"]={"lengthReportedM":stage()["approvedCandidates"][0]["factProvenance"]["lengthReportedM"]}
        published,audit=merge_approved(old,stage())
        self.assertEqual(audit["added:lengthReportedM"],0)
        self.assertEqual(audit["added:boltsCountReported"],1)
        self.assertEqual(published["records"][0]["lengthReportedM"],20)
    def test_unmatched_new_route_not_published(self):
        incoming=stage()
        incoming["approvedCandidates"][0]["id"]="cragguide:route:11111111-2222-3333-4444-555555555555"
        published,audit=merge_approved(current(),incoming)
        self.assertEqual(len(published["records"]),1)
        self.assertEqual(audit["unmatchedExistingIdentity"],1)
    def test_mismatched_parent_does_not_apply(self):
        incoming=stage()
        incoming["approvedCandidates"][0]["parentId"]="cragguide:/crags/another"
        published,audit=merge_approved(current(),incoming)
        self.assertNotIn("boltsCountReported",published["records"][0])
        self.assertEqual(audit["conflicts"],1)
    def test_injected_private_field_fails_closed(self):
        incoming=stage()
        incoming["approvedCandidates"][0]["reviewReasons"]=["missing parent"]
        with self.assertRaises(ValueError):
            merge_approved(current(),incoming)
    def test_bolt_count_not_boolean_nor_guess(self):
        for bad in [True,"yes","5-7",-1,201]:
            with self.subTest(bad=bad):
                incoming=stage()
                incoming["approvedCandidates"][0]["boltsCountReported"]=bad
                with self.assertRaises(ValueError):
                    merge_approved(current(),incoming)
    def test_unverified_source_provenance_fails(self):
        incoming=stage()
        incoming["approvedCandidates"][0]["factProvenance"]["boltsCountReported"]["sourceEntityId"]="fake"
        with self.assertRaises(ValueError):
            merge_approved(current(),incoming)
    def test_conflicting_known_bolt_count_preserved(self):
        old=current()
        old["records"][0]["boltsCountReported"]=7
        old["records"][0]["factProvenance"]={"boltsCountReported":stage()["approvedCandidates"][0]["factProvenance"]["boltsCountReported"]}
        published,audit=merge_approved(old,stage())
        self.assertEqual(published["records"][0]["boltsCountReported"],7)
        self.assertEqual(audit["conflicts"],1)

if __name__=="__main__":
    unittest.main()
