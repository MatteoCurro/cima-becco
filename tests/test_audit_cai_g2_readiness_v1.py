"""National CAI G2 quality gate is not interchangeable with a directory listing."""
import copy
import unittest

from scripts.audit_cai_g2_readiness_v1 import audit

AT="2026-11-29T06:40:00+00:00"
ROOT="https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/"

def directory():
    return {
        "schemaVersion": "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1",
        "checkedAt": AT, "source": {"url": ROOT},
        "reportedResultCount": 2, "hasUnloadedPages": False,
        "publishable": False, "entities": [
            {"name":"Agordo", "sourceIds":{"cai":{"tipo":"sezione","codice":"9220001"}},
             "headOffice":{"addressReported":"Piazza Marconi 13, Agordo", "geo":None},
             "contactsReported":[{"value":"agordo@cai.it"}]},
            {"name":"Padova", "sourceIds":{"cai":{"tipo":"sezione","codice":"9220008"}},
             "headOffice":{"addressReported":"Via Gradenigo 10 Padova", "geo":None},
             "contactsReported":[{"value":"padova@cai.it"},{"value":"padova@pec.cai.it"}]},
        ]
    }

def g0():
    return {"organizations": [
        {"id":"org:cai:sezione:9220001",
         "organizationId":"org:cai:sezione:9220001","name":"AGORDO",
         "sourceIds":{"cai":{"tipo":"sezione","codice":"9220001"}},
         "identityEvidence":{"crosscheck":"same_CAI_code+same_subtype+exact_name",
                             "verifiedAgainstCurrentKeyedApiAt":AT},
         "headOffice":{"addressLines":["Piazza Marconi 13","AGORDO 32021"]},
         "facts":{"regionalNameReported":{"value":"Veneto"},
                  "foundationYearReported":{"value":1868}},
         "contacts":[{"type":"telefono","value":"0000"}],
         "websites":[{"url":"https://www.caiagordo.it"}]
        }
    ]}

class G2ReadinessTests(unittest.TestCase):
    def test_source_directory_not_improperly_promoted(self):
        r=audit(directory())
        self.assertTrue(r["nationalCurrentDirectoryComplete"])
        self.assertEqual(r["counts"]["directoryCards"],2)
        self.assertEqual(r["counts"]["sourceEmailContacts"],3)
        self.assertEqual(r["counts"]["sourceOfficeCoordinates"],0)
        self.assertEqual(r["remainingIdentitiesToCheck"],2)
        self.assertEqual(r["remainingG2ToProve"],2)
        self.assertFalse(r["publicationAuthorized"])
        self.assertEqual(r["workQueue"][0]["stage"],"directory_discovery")
        self.assertFalse(r["workQueue"][0]["g2CandidateWithoutFurtherResearch"])

    def test_current_id_metadata_does_not_automatically_mean_g2(self):
        r=audit(directory(),[g0()])
        self.assertEqual(r["counts"]["currentKeyedIdentities"],1)
        self.assertEqual(r["counts"]["withCurrentKeyedFoundationYear"],1)
        self.assertEqual(r["counts"]["withCurrentKeyedTelephone"],1)
        self.assertEqual(r["counts"]["withCurrentKeyedWebsite"],1)
        self.assertEqual(r["remainingIdentitiesToCheck"],1)
        self.assertEqual(r["remainingG2ToProve"],2)
        self.assertEqual(r["workQueue"][0]["stage"],"G0_keyed_verified")
        self.assertIn("original_editorial_from_official_sources",r["workQueue"][0]["needs"])

    def test_g2_must_have_verifiable_authored_content(self):
        org={"name":"Agordo","sourceIds":{"cai":{"codice":"9220001"}},
             "description":"Descrizione fonte verificata","textSources":[{"sourceUrl":ROOT}],
             "quality":{"gate":"G2","seoIndexable":True,"sourceEditorialVerified":True}}
        r=audit(directory(),[g0()],release={"isPublished":False,"entities":[org]})
        self.assertEqual(r["counts"]["vettedStagedG2"],1)
        self.assertEqual(r["remainingG2ToProve"],1)
        self.assertFalse(r["publicationAuthorized"])
        org["quality"]["sourceEditorialVerified"]=False
        r=audit(directory(),[g0()],release={"isPublished":False,"entities":[org]})
        self.assertEqual(r["counts"].get("vettedStagedG2",0),0)

    def test_duplicate_and_conflicting_identifiers_block_audit(self):
        bad=copy.deepcopy(directory())
        bad["entities"][1]["sourceIds"]["cai"]["codice"]="9220001"
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            audit(bad)
        with self.assertRaisesRegex(ValueError,"conflicts"):
            audit(directory(),[g0(),g0()])
        bad=copy.deepcopy(g0())
        bad["organizations"][0]["name"]="CORTINA"
        with self.assertRaisesRegex(ValueError,"conflicts"):
            audit(directory(),[bad])

    def test_partial_source_never_called_complete(self):
        bad=copy.deepcopy(directory())
        bad["hasUnloadedPages"]=True
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            audit(bad)
        bad=copy.deepcopy(directory())
        bad["reportedResultCount"]=3
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            audit(bad)

if __name__=="__main__":
    unittest.main()
