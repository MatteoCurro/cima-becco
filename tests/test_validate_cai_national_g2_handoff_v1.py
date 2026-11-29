"""National CAI handoff quality gate: no dropped identities or accidental SEO."""
from copy import deepcopy
import unittest

from scripts.validate_cai_national_g2_handoff_v1 import validate_handoff

A="org:cai:sezione:9220008"
B="org:cai:sezione:9220021"

def fixture():
    def original(uid,name):
        code=uid.split(":")[-1]
        return {
            "id":uid,"organizationId":uid,"name":name,
            "sourceIds":{"cai":{"tipo":"sezione","codice":code}},
            "quality":{"gate":"G0","publishable":False},
            "source":{"url":"https://www.cai.it/"},
            "identityEvidence":{
                "crosscheck":"same_CAI_code+same_subtype+exact_name",
                "verifiedAgainstCurrentKeyedApiAt":"2026-11-29T08:00:00+00:00"
            },
            "facts":{"regionalNameReported":{"value":"Veneto"}},
            "websites":[{"url":"https://www.caipadova.it"}]
        }
    g0={"organizations":[original(A,"PADOVA"),original(B,"MESTRE")]}
    # The official CAI keyed API may legitimately report HTTP site URLs.
    g0["organizations"][1]["websites"]=[{"url":"http://www.caimestre.it"}]
    report={
        "schemaVersion":"CAI_ALL_533_KEYED_G0_MERGE_V1",
        "completeCurrentG0":True,"officialCurrentResultCount":2,
        "attemptedCodes":2,"verifiedCurrentG0":2,
        "sourceReview":0,"notYetAttempted":0,"publishAllowed":False,
        "directorySnapshotAt":"2026-11-29T08:00:00+00:00"
    }
    staged={
        "schemaVersion":"cai-organizations-g1-g2-v1",
        "releaseChannel":"CAI_ORGANIZATIONS_G1_G2",
        "isPublished":False,
        "entities":[{
            "id":A,"organizationId":A,
            "sourceIds":{"cai":{"tipo":"sezione","codice":"9220008"}},
            "verifiedHomepage":{"url":"https://www.caipadova.it"},
            "description":"Testo redazionale originale verificato con fonti istituzionali. "*4,
            "textSources":[{"sourceUrl":"https://www.caipadova.it"}],
            "quality":{"gate":"G2","publishable":True,"seoIndexable":True,
                       "sourceEditorialVerified":True}
        }],
        "heldEntities":[{"organizationId":B,"reason":"site_identity_evidence_missing"}]
    }
    return g0,report,staged

class HandoffTests(unittest.TestCase):
    def test_valid_complete_handoff_preserves_all_g0(self):
        g0,report,staged=fixture()
        result=validate_handoff(g0,report,staged,expected_count=2,required_g2={A})
        self.assertEqual(result["verifiedG0"],2)
        self.assertEqual(result["stagedG2"],1)
        self.assertEqual(result["heldForEvidence"],1)
        self.assertEqual(result["queue"][0]["organizationId"],B)
        self.assertFalse(result["seoPublicationAuthorized"])
        self.assertEqual(result["queue"][0]["websiteCandidatesUnverified"],
                         ["http://www.caimestre.it"])
        self.assertEqual(result["withDeclaredSiteCandidates"],1)

    def test_incomplete_or_false_success_g0_rejected(self):
        g0,report,staged=fixture()
        report["completeCurrentG0"]=False
        with self.assertRaises(ValueError):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={A})
        report["completeCurrentG0"]=True
        report["verifiedCurrentG0"]=1
        with self.assertRaises(ValueError):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={A})

    def test_missing_or_duplicate_held_identity_rejected(self):
        g0,report,staged=fixture()
        staged["heldEntities"]=[]
        with self.assertRaisesRegex(ValueError,"vanished"):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={A})
        staged["heldEntities"]=[{"organizationId":A,"reason":"duplicate"}]
        with self.assertRaises(ValueError):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={A})

    def test_false_g2_seo_rejected(self):
        g0,report,staged=fixture()
        staged["entities"][0]["quality"]["sourceEditorialVerified"]=False
        with self.assertRaisesRegex(ValueError,"G2"):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={A})

    def test_unsupported_g1_indexing_rejected(self):
        g0,report,staged=fixture()
        staged["entities"][0]["quality"]={"gate":"G1","publishable":True,"seoIndexable":True}
        with self.assertRaisesRegex(ValueError,"noindex"):
            validate_handoff(g0,report,staged,expected_count=2,required_g2=set())

    def test_g2_regression_rejected(self):
        g0,report,staged=fixture()
        with self.assertRaisesRegex(ValueError,"regressed"):
            validate_handoff(g0,report,staged,expected_count=2,required_g2={B})

if __name__=="__main__":
    unittest.main()
