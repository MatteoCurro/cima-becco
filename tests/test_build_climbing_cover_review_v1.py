"""Cover visual review output is strictly an offline G0 editorial aid."""
import unittest
from scripts.build_climbing_cover_review_v1 import build_review, safe_json_for_html

GOOD = {
    "schema": "cimabecco.climbing-photo-engine-pilot-g0.v1",
    "qualityGate": "G0", "approvedForPublic": False,
    "sites": [{"siteId": "cragguide:/crags/test", "name": "Falesia Test",
               "candidatePhotos": [{
                   "photo": {"provider": "commons",
                             "providerId": "Falesia <script>alert('x')</script>.jpg",
                             "sourceUrl": "https://commons.wikimedia.org/wiki/File:Test.jpg",
                             "licenseReview": "CC-BY-SA-4.0"},
                   "status": "candidate_no_heading",
                   "distanceKm": 0.1, "publicationAllowed": False
               }, {
                   "photo": {"provider": "panoramax",
                             "providerId": "abc",
                             "sourceUrl": "https://api.panoramax.xyz/api/collections/x/items/abc",
                             "licenseReview": "license-review-required"},
                   "status": "candidate_heading",
                   "distanceKm": 0.4, "publicationAllowed": False
               }]}]
}


class ReviewSheetTests(unittest.TestCase):
    def test_explicit_visual_review_not_public_approval(self):
        rendered = build_review(GOOD)
        self.assertIn("Falesia Test", rendered)
        self.assertIn("rightsVerified:false", rendered)
        self.assertIn("publicationAllowed:false", rendered)
        self.assertIn("cimabecco.cover-photo-visual-decisions-g0.v1", rendered)
        self.assertNotIn("<script>alert('x')</script>", rendered)
        self.assertIn("\\u003cscript", rendered)

    def test_rejects_non_g0_or_public_manifest(self):
        for changed in (
            {**GOOD, "qualityGate": "G1"},
            {**GOOD, "approvedForPublic": True},
            {**GOOD, "schema": "invalid"},
        ):
            with self.assertRaises(ValueError):
                build_review(changed)

    def test_excludes_uncurated_and_unsafe_candidate_urls(self):
        changed = {**GOOD, "sites": [{
            **GOOD["sites"][0], "candidatePhotos": [
                {**GOOD["sites"][0]["candidatePhotos"][0],
                 "publicationAllowed": True},
                {**GOOD["sites"][0]["candidatePhotos"][1],
                 "photo": {"provider": "panoramax", "providerId": "xx",
                           "sourceUrl": "javascript:alert(1)"}}
            ]}]}
        result = build_review(changed)
        self.assertNotIn("javascript:alert", result)
        self.assertNotIn('"id":"xx"', result)

    def test_json_script_payload_is_not_executable_html(self):
        escaped = safe_json_for_html({"name": "</script><img src=x>"})
        self.assertNotIn("</script>", escaped)
        self.assertNotIn("<img", escaped)


if __name__ == "__main__":
    unittest.main()
