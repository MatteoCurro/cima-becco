"""CAI 533 G0 browsing is neither verified G1 nor an individual SEO dossier."""
import copy
import unittest

from scripts.publish_cai_533_g0_source_browse_v1 import prepare_national_census

def fixture():
    organizations=[]
    for k in range(533):
        code=str(9100000+k)
        organizations.append({
            "organizationId":"org:cai:sezione:"+code,
            "id":"org:cai:sezione:"+code,"kind":"organization",
            "subtype":"cai_section",
            "sourceIds":{"cai":{"tipo":"sezione","codice":code}},
            "name":f"SEZIONE {k}","displayName":f"CAI SEZIONE {k}",
            "source":{"provider":"cai","url":
                "https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php"
                "?codice="+code+"&tipo=sezione"},
            "facts":{"regionalNameReported":{"value":"Veneto"}},
            "contacts":[{"type":"email","value":"private@example.com"}],
            "headOffice":{"addressLines":["Via sede riservata 1"]},
            "media":[{"url":"https://example.org/logo-uncleared.png"}],
        })
    audit={
        "completeCurrentG0":True,
        "verifiedCurrentG0":533,
        "sourceReview":0,
        "notYetAttempted":0,
        "allDirectoryCodesAttempted":True,
        "publishAllowed":False,
        "seoIndexable":False,
        "directorySnapshotAt":"2026-11-29T07:57:10+00:00",
    }
    return {"organizations":organizations},audit

class CAI533SourceOnlyTests(unittest.TestCase):
    def test_complete_533_current_ids_without_g1_identity_claims(self):
        source,audit=fixture()
        data=prepare_national_census(source,audit)
        self.assertEqual(len(data["rows"]),533)
        self.assertEqual(data["currentG0Verified"],533)
        self.assertFalse(data["individualG0PagesAllowed"])
        self.assertFalse(data["seoIndexable"])
        self.assertFalse(data["subsectionsIncluded"])
        self.assertTrue(all(not r["individualDossierAllowed"]
                            and not r["independentSiteVerified"]
                            and r["qualityGate"]=="G0" for r in data["rows"]))
        text=str(data)
        self.assertNotIn("private@example",text)
        self.assertNotIn("logo-uncleared",text)
        self.assertNotIn("Via sede",text)

    def test_missing_and_duplicate_identity_are_blockers(self):
        source,audit=fixture()
        source["organizations"].pop()
        with self.assertRaisesRegex(ValueError,"533"):
            prepare_national_census(source,audit)
        source,audit=fixture()
        source["organizations"][1]=copy.deepcopy(source["organizations"][0])
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)

    def test_unverified_snapshot_cannot_publish(self):
        source,audit=fixture()
        audit["completeCurrentG0"]=False
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)
        source,audit=fixture()
        audit["sourceReview"]=1
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)
        source,audit=fixture()
        audit["publishAllowed"]=True
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)

    def test_unverified_subsection_cannot_be_mislabeled(self):
        source,audit=fixture()
        source["organizations"][0]["subtype"]="cai_subsection"
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)

    def test_unverified_code_provenance_refused(self):
        source,audit=fixture()
        source["organizations"][0]["sourceIds"]["cai"]["codice"]="9999"
        with self.assertRaises(ValueError):
            prepare_national_census(source,audit)

if __name__=="__main__":
    unittest.main()
