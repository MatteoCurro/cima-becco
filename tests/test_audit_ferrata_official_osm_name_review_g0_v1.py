"""G0 ferrata crosswalk candidate names never prove physical identity."""
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from audit_ferrata_official_osm_name_review_g0_v1 import review, matching, CHANNEL
from audit_ferrata_legacy_routes_g0_v1 import CHANNEL as LEGACY_CHANNEL


def src(name="Via ferrata Magico Alverman al Col Rodella", ident="ferrata-1"):
    return {
        "id":ident,"slug":"magico-alverman",
        "name":name,"aliases":[],
        "quality":{"gate":"G2","officialDocumentIdentityVerified":True},
        "sources":[{"url":"https://www.valgardena.it/it/outdoor/base/outdoor/a/123/"}],
    }


def osm(name="Ferrata Magico Alverman", rid=122):
    return {
        "sourceIds":{"osmRelation":f"relation/{rid}"},
        "sourceUrl":f"https://www.openstreetmap.org/relation/{rid}",
        "qualityGate":"G0",
        "nameFromSource":name,
    }


class FerrataOsmReviewTests(unittest.TestCase):
    def input(self):
        return ({"releaseChannel":"FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1",
                 "isPublished":True,"entities":[src()]},
                {"releaseChannel":LEGACY_CHANNEL,"isPublished":False,
                 "records":[osm(),osm("Sentiero attrezzato EEA",123)]})

    def test_exact_and_subset_only_name_not_same_as(self):
        self.assertEqual(matching("Via ferrata Magico Alverman","Ferrata Magico Alverman"),
                         "exact_name_tokens_only")
        self.assertEqual(matching("Via ferrata Magico Alverman al Col Rodella",
                                  "Ferrata Magico Alverman"),"subset_name_tokens_only")
        self.assertIsNone(matching("Ferrata Magico Alverman","Sentiero attrezzato EEA"))

    def test_cannot_promote_any_physical_or_safety_links(self):
        release,original=self.input()
        result=review(release,original)
        self.assertEqual(result["releaseChannel"],CHANNEL)
        self.assertEqual(result["counts"]["reviewOnlyPairs"],1)
        self.assertEqual(result["counts"]["verifiedIdentityPairs"],0)
        self.assertEqual(result["canonicalIdentitiesCreated"],0)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["seoIndexable"])
        edge=result["reviewPairs"][0]
        self.assertEqual(edge["officialSlug"],"magico-alverman")
        self.assertEqual(edge["osmRelation"],"relation/122")
        for key in ("sameAsVerified","technicalWayIdsVerified","entranceVerified",
                    "exitVerified","networkConnectivityVerified","routingAllowed"):
            self.assertFalse(edge[key],key)
        self.assertTrue(edge["sourceReviewRequired"])

    def test_rejects_legacy_omission_or_published_legacy(self):
        release,legacy=self.input()
        bad=dict(legacy,isPublished=True)
        with self.assertRaises(ValueError):review(release,bad)
        bad=dict(legacy,releaseChannel="G2_FERRATA")
        with self.assertRaises(ValueError):review(release,bad)

    def test_rejects_false_relation_identity_and_duplicates(self):
        release,legacy=self.input()
        legacy["records"][0]["sourceUrl"]="https://www.openstreetmap.org/relation/455"
        with self.assertRaises(ValueError):review(release,legacy)
        release,legacy=self.input()
        legacy["records"].append(legacy["records"][0])
        with self.assertRaises(ValueError):review(release,legacy)

    def test_ferrata_eea_not_automatically_match(self):
        self.assertIsNone(matching("Via Ferrata Gran Cir","Sentiero EE/EEA sotto monte Cir"))
        self.assertIsNone(matching("Via ferrata al monte","Ferrata"))
        release,legacy=self.input()
        legacy["records"]=[osm("Via ferrata diversa dal nome", 125)]
        self.assertEqual(review(release,legacy)["reviewPairs"],[])

    def test_real_release_fixtures_have_no_identity_links(self):
        release,legacy=self.input()
        assert all(not row["sameAsVerified"] for row in review(release,legacy)["reviewPairs"])
        self.assertEqual(review(release,legacy),review(release,legacy))


if __name__=="__main__":
    unittest.main()
