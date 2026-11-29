"""A CAI page is public only after its exact G2 source and license gates."""
import copy
import unittest

from scripts.prepare_cai_three_g2_release_v1 import EXPECTED, validate_and_prepare

AT = "2026-11-29T08:00:00+01:00"

def staging():
    rows = []
    for oid,(name,slug,year) in EXPECTED.items():
        rows.append({
            "id":oid,"organizationId":oid,"kind":"organization",
            "subtype":"cai_section","name":name,"displayName":"CAI "+name,
            "slug":slug,"sourceIds":{"cai":{"tipo":"sezione","codice":oid[-7:]}},
            "quality":{"gate":"G2","identityVerified":True,
                       "headOfficeVerified":True,"sourceEditorialVerified":True,
                       "seoIndexable":True,"publishable":True,"reviewRequired":False},
            "facts":{"foundationYearReported":{"value":year}},
            "headOffice":{"addressLines":["Via Test 10","ITALIA"],"geo":None},
            "description":("Testo originale con dettagli specifici verificati. " * 8),
            "textSources":[{"sourceUrl":"https://www.cai.it/","textReuse":"original_editorial_synthesis",
                            "licence":"original_editorial","retrievedAt":AT}],
            "verifiedHomepage":{"url":"https://www.cai.it/","checkedAt":AT},
            "boardLinks":[{"kind":"news"},{"kind":"activities"}],
            "boardItems":[],
            "courseListings":[],
            "media":[],"relations":[],"mediaReview":[],"relationsReview":[],"boardReview":[],
        })
    return {"schemaVersion":"cai-organizations-g1-g2-v1",
            "releaseChannel":"CAI_ORGANIZATIONS_G1_G2",
            "isPublished":False,"heldEntities":[],"entities":rows}


class CaiFirstG2ReleaseTests(unittest.TestCase):
    def test_three_vetted_g2_only_and_no_map_pins(self):
        result=validate_and_prepare(staging())
        self.assertTrue(result["isPublished"])
        self.assertEqual(len(result["entities"]),3)
        self.assertEqual(result["releaseAudit"]["mapOfficePointsApproved"],0)
        self.assertTrue(result["releaseAudit"]["nationalDirectoryIsNotPublished"])

    def test_does_not_promote_anonymously_or_incomplete(self):
        doc=staging()
        doc["entities"].pop()
        with self.assertRaisesRegex(ValueError,"Unexpected or incomplete"):
            validate_and_prepare(doc)
        doc=staging()
        doc["heldEntities"]=[{"reason":"manual_review"}]
        with self.assertRaisesRegex(ValueError,"Unexpected or incomplete"):
            validate_and_prepare(doc)

    def test_quality_downgrade_halts_release(self):
        doc=staging()
        doc["entities"][0]["quality"]["gate"]="G1"
        with self.assertRaisesRegex(ValueError,"G2 quality"):
            validate_and_prepare(doc)
        doc=staging()
        doc["entities"][0]["media"]=[{"url":"https://x.example/uncleared"}]
        with self.assertRaisesRegex(ValueError,"consent"):
            validate_and_prepare(doc)

    def test_unverified_text_and_courses_are_blockers(self):
        doc=staging()
        doc["entities"][0]["description"]="A mountain group"
        with self.assertRaisesRegex(ValueError,"editorial"):
            validate_and_prepare(doc)
        doc=staging()
        doc["entities"][1]["courseListings"]=[
            {"startsOn":"2026-12-15", "sourceUrl":"https://cai.it/foo",
             "registrationStatus":"open"}]
        with self.assertRaisesRegex(ValueError,"Course"):
            validate_and_prepare(doc)

    def test_current_source_must_start_as_unpublished(self):
        doc=staging()
        doc["isPublished"]=True
        with self.assertRaisesRegex(ValueError,"Unexpected"):
            validate_and_prepare(doc)


if __name__ == "__main__":
    unittest.main()
