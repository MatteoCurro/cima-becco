"""Test national CAI batch merge and zero-promotions with exact current IDs."""
import copy
import unittest
from scripts.merge_cai_current_verified_batches_v1 import merge

AT="2026-11-29T06:40:00+00:00"

def directory():
    return {"schemaVersion":"CAI_PUBLIC_DIRECTORY_CANDIDATES_V1",
            "checkedAt":AT,"reportedResultCount":2,"hasUnloadedPages":False,
            "publishable":False,"entities":[
            {"name":"Agordo","sourceIds":{"cai":{"tipo":"sezione","codice":"9220001"}}},
            {"name":"Padova","sourceIds":{"cai":{"tipo":"sezione","codice":"9220008"}}}]}

def accepted(key,name):
    code=key.split(":")[-1]
    return {"id":"org:"+key,"organizationId":"org:"+key,
            "name":name.upper(),"source":{"sourceId":key},
            "sourceIds":{"cai":{"tipo":"sezione","codice":code}},
            "identityEvidence":{"crosscheck":"same_CAI_code+same_subtype+exact_name",
                                "verifiedAgainstCurrentKeyedApiAt":AT},
            "quality":{"gate":"G0","publishable":False}}

def shard(key,org=None):
    report={"schemaVersion":"CAI_CURRENT_DIRECTORY_CROSSCHECK_V1",
            "sourceCheckedAt":AT,"currentDirectoryReportedResultCount":2,
            "publishAllowed":False,"sourceCount":1,
            "parsedCount":bool(org),"review":[
                {"sourceKey":key,
                 "state":"G0_identity_verified" if org else "unverified_review"}]}
    return ({"organizations":[org] if org else []},report)

class NationalMergeTests(unittest.TestCase):
    def test_all_attempted_but_not_all_verified_fails_publication_only(self):
        result,report=merge(directory(),[
            shard("cai:sezione:9220001",accepted("cai:sezione:9220001","Agordo")),
            shard("cai:sezione:9220008")])
        self.assertEqual(report["attemptedCodes"],2)
        self.assertEqual(report["verifiedCurrentG0"],1)
        self.assertEqual(report["sourceReview"],1)
        self.assertTrue(report["allDirectoryCodesAttempted"])
        self.assertFalse(report["completeCurrentG0"])
        self.assertEqual(len(result["organizations"]),1)
        self.assertEqual(report["g2Published"],0)
        self.assertFalse(report["publishAllowed"])

    def test_all_current_keyed_ids_verified_still_g0(self):
        _,report=merge(directory(),[
            shard("cai:sezione:9220001",accepted("cai:sezione:9220001","Agordo")),
            shard("cai:sezione:9220008",accepted("cai:sezione:9220008","Padova"))])
        self.assertEqual(report["verifiedCurrentG0"],2)
        self.assertTrue(report["completeCurrentG0"])
        self.assertEqual(report["g1Published"],0)
        self.assertEqual(report["g2Published"],0)

    def test_missing_or_duplicate_attempts_are_explicit(self):
        a=shard("cai:sezione:9220001",accepted("cai:sezione:9220001","Agordo"))
        _, report=merge(directory(),[a])
        self.assertEqual(report["notYetAttempted"],1)
        self.assertEqual(report["unattemptedCodes"],["cai:sezione:9220008"])
        with self.assertRaisesRegex(ValueError,"duplicate attempted"):
            merge(directory(),[a,a])

    def test_source_mismatch_and_fake_g2_rejected(self):
        a=shard("cai:sezione:9220001",accepted("cai:sezione:9220001","Agordo"))
        bad=copy.deepcopy(a)
        bad[0]["organizations"][0]["quality"]["gate"]="G2"
        with self.assertRaisesRegex(ValueError,"G0 identity"):
            merge(directory(),[bad])
        bad=copy.deepcopy(a)
        bad[1]["sourceCheckedAt"]="2025-01-01T00:00:00+00:00"
        with self.assertRaisesRegex(ValueError,"Shard source"):
            merge(directory(),[bad])

if __name__=="__main__":
    unittest.main()
