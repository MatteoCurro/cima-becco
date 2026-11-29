"""Source and SEO contracts for all CAI pages published from nationwide G1 evidence."""
from copy import deepcopy
import unittest

from scripts.publish_cai_national_g1_v1 import PILOTS, release_from_staging


def section(oid, gate, name):
    code = oid.rsplit(":", 1)[1]
    entity = {
        "id": oid, "organizationId": oid, "kind": "organization",
        "subtype": "cai_section", "sourceIds": {"cai": {"tipo": "sezione", "codice": code}},
        "name": name, "displayName": "CAI " + name, "slug": "cai-" + name.lower(),
        "source": {"provider": "cai", "url": "https://www.cai.it/sezioni-territoriali/"},
        "headOffice": {"addressLines": ["Via Test 10", "Provincia (IT)"], "geo": None},
        "verifiedHomepage": {"url": "https://organizzazione.cai.it/sez-test/",
                             "checkedAt": "2026-11-29T10:00:00+01:00"},
        "quality": {"gate": gate, "identityVerified": True, "headOfficeVerified": True,
                    "publishable": True, "reviewRequired": False,
                    "seoIndexable": gate == "G2"},
        "description": None, "history": None, "textSources": [], "boardLinks": [],
        "media": [], "relations": [], "boardReview": [], "mediaReview": [],
        "relationsReview": [],
    }
    if gate == "G2":
        entity["quality"]["sourceEditorialVerified"] = True
        entity["description"] = "Storia istituzionale verificata da fonti ufficiali. " * 8
        entity["textSources"] = [{"sourceUrl": "https://www.cai.it/", "licence": "original_editorial"}]
        entity["boardLinks"] = [{"name": "Attivita", "url": "https://organizzazione.cai.it/sez-test/"}]
    return entity


def fixture():
    pilots = [section(oid, "G2", "pilot" + str(i))
              for i, oid in enumerate(sorted(PILOTS))]
    g1 = [section("org:cai:sezione:" + str(9400000 + i), "G1", "g1-" + str(i))
          for i in range(101)]
    held = [{"organizationId": "org:cai:sezione:" + str(9500000 + i)}
            for i in range(429)]
    stage = {
        "schemaVersion": "cai-organizations-g1-g2-v1",
        "releaseChannel": "CAI_ORGANIZATIONS_G1_G2",
        "isPublished": False,
        "generatedAt": "2026-11-29T10:00:00+01:00",
        "stats": {"sourceCount": 533, "g1": 101, "g2": 3, "held": 429},
        "entities": pilots + g1, "heldEntities": held,
    }
    published = {
        "schemaVersion": "cai-organizations-g1-g2-v1",
        "releaseChannel": "CAI_ORGANIZATIONS_G1_G2",
        "isPublished": True,
        "entities": deepcopy(pilots),
    }
    return stage, published


class NationalG1ReleaseTests(unittest.TestCase):
    def test_publishes_all_101_noindex_and_preserves_g2(self):
        staged, current = fixture()
        current["entities"][0]["description"] = "Published editorial must remain unchanged. " * 12
        doc = release_from_staging(staged, current)
        self.assertEqual(len(doc["entities"]), 104)
        self.assertEqual(doc["releaseAudit"]["g1Noindex"], 101)
        self.assertEqual(doc["releaseAudit"]["g2Indexable"], 3)
        self.assertEqual(doc["releaseAudit"]["g0HeldOutsidePublic"], 429)
        self.assertEqual(doc["entities"][0]["description"], current["entities"][0]["description"])
        self.assertTrue(all(e["quality"]["seoIndexable"] is False for e in doc["entities"]
                            if e["quality"]["gate"] == "G1"))

    def test_many_new_g2_can_replace_g1_without_false_minimum(self):
        staged, current = fixture()
        for e in staged["entities"][3:63]:
            e["quality"]["gate"] = "G2"
            e["quality"]["seoIndexable"] = True
            e["quality"]["sourceEditorialVerified"] = True
            e["description"] = "Fonte storica e programma sezionale specifici, con sintesi originale verificata. " * 6
            e["textSources"] = [{
                "sourceUrl": "https://organizzazione.cai.it/sez-test/storia/",
                "textReuse": "original_editorial_synthesis",
                "licence": "original_editorial",
                "retrievedAt": "2026-11-29T10:00:00+00:00",
            }]
            e["boardLinks"] = [{
                "kind": "news",
                "url": "https://organizzazione.cai.it/sez-test/news/",
                "checkedAt": "2026-11-29T10:00:00+00:00",
            }]
        staged["stats"]["g1"] = 41
        staged["stats"]["g2"] = 63
        result = release_from_staging(staged, current)
        self.assertEqual(result["releaseAudit"]["g1Noindex"],41)
        self.assertEqual(result["releaseAudit"]["g2Indexable"],63)
        self.assertEqual(len(result["entities"]),104)

    def test_missing_one_of_533_blocks_publish(self):
        staged, current = fixture()
        staged["heldEntities"].pop()
        with self.assertRaisesRegex(ValueError, "accounting"):
            release_from_staging(staged, current)

    def test_never_leaks_held_g0(self):
        staged, current = fixture()
        staged["heldEntities"][0]["organizationId"] = staged["entities"][4]["organizationId"]
        with self.assertRaisesRegex(ValueError, "collision"):
            release_from_staging(staged, current)

    def test_never_promotes_unverified_g1_seo(self):
        staged, current = fixture()
        staged["entities"][4]["quality"]["seoIndexable"] = True
        with self.assertRaisesRegex(ValueError, "noindex"):
            release_from_staging(staged, current)

    def test_never_attaches_unlicensed_media_or_facility(self):
        staged, current = fixture()
        staged["entities"][5]["media"] = [{"kind": "institutional_logo", "url": "https://elsewhere.test/logo"}]
        with self.assertRaisesRegex(ValueError, "unreviewed"):
            release_from_staging(staged, current)
        staged, current = fixture()
        staged["entities"][6]["relations"] = [{"type": "managed_by", "targetId": "refuge:fake"}]
        with self.assertRaisesRegex(ValueError, "unreviewed"):
            release_from_staging(staged, current)

    def test_no_accidental_map_pin(self):
        staged, current = fixture()
        staged["entities"][7]["headOffice"]["geo"] = {"lat": 45, "lng": 12}
        with self.assertRaisesRegex(ValueError, "unpinned"):
            release_from_staging(staged, current)

    def test_does_not_downgrade_existing_g2_or_change_slug(self):
        staged, current = fixture()
        staged["entities"][0]["quality"]["gate"] = "G1"
        with self.assertRaises(ValueError):
            release_from_staging(staged, current)
        staged, current = fixture()
        staged["entities"][0]["slug"] = "cai-wrong"
        with self.assertRaisesRegex(ValueError, "permalink"):
            release_from_staging(staged, current)

    def test_duplicate_identity_and_invalid_site_fail(self):
        staged, current = fixture()
        staged["entities"][5] = deepcopy(staged["entities"][4])
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            release_from_staging(staged, current)
        staged, current = fixture()
        staged["entities"][5]["verifiedHomepage"]["url"] = "http://unverified.test/"
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            release_from_staging(staged, current)

    def test_existing_valid_g1_must_not_disappear(self):
        staged, current = fixture()
        existing = section("org:cai:sezione:9900001", "G1", "already-published")
        current["entities"].append(existing)
        with self.assertRaisesRegex(ValueError, "disappeared"):
            release_from_staging(staged, current)


if __name__ == "__main__":
    unittest.main()
