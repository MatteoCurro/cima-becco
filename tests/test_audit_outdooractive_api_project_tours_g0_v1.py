"""Outdooractive Data API v2 documented envelope and project-scoped pagination."""
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import audit_outdooractive_api_project_tours_g0_v1 as a


def page(rows):
    return {"header":{"status":"ok"},
            "answer":{"type":"oois","contents":rows}}


class Tests(unittest.TestCase):
    def test_documented_url_only_and_no_key_in_public_objects(self):
        u=a.request_url("api-dev-oa","yourtest-outdoora-ctiveapi",0,100)
        self.assertTrue(u.startswith("https://api-oa.com/api/v2/project/api-dev-oa/contents?"))
        self.assertIn("startIndex=0",u)
        self.assertIn("type=tour",u)
        with self.assertRaises(ValueError):
            a.request_url("api-dev-oa%2F..","not-safe-key",0,100)

    def test_documented_v2_envelope_and_source_id_without_fake_url(self):
        records=a.parse_api_response(page([
            {"id":1373438,"lastModifiedAt":"2026-11-01T01:20:00Z","importKey":"abc"},
            {"id":"1397449","lastModifiedAt":None,"importKey":None},
        ]))
        self.assertEqual(len(records),2)
        self.assertEqual(records[0]["sourceId"],"outdooractive:tour:1373438")
        self.assertIsNone(records[0]["sourceWebsiteUrl"])
        self.assertFalse(records[0]["sameAsOfficialFerrataVerified"])
        self.assertTrue(records[0]["typeOfFerrataNotVerified"])
        self.assertIsNone(records[0]["technicalGeometry"])
        self.assertFalse(records[0]["routingAllowed"])
        self.assertNotIn("yourtest-outdoora-ctiveapi",str(records[0]))

    def test_fail_closed_bad_envelope_or_tour_id(self):
        with self.assertRaisesRegex(ValueError,"envelope/status"):
            a.parse_api_response({"header":{"status":"error"},"answer":{"contents":[]}})
        with self.assertRaisesRegex(ValueError,"Tour ID missing"):
            a.parse_api_response(page([{"id":"oops"}]))

    def test_pagination_bounded_project_only_and_no_false_ferrata(self):
        queried=[]
        def loader(url):
            queried.append(url)
            if "startIndex=0" in url:return page([{"id":15},{"id":16}])
            if "startIndex=2" in url:return page([{"id":17}])
            raise AssertionError("Unexpected page "+url)
        d=a.enumerate_project("api-dev-oa","yourtest-outdoora-ctiveapi",
                              limit=2,loader=loader,delay=.25,
                              checked_at="2026-11-29T14:00:00+00:00")
        self.assertEqual(len(queried),2)
        self.assertEqual(d["counts"]["projectToursObserved"],3)
        self.assertEqual(d["counts"]["pagesRequested"],2)
        self.assertEqual(d["counts"]["ferrataEntitiesCreated"],0)
        self.assertFalse(d["allOutdooractiveToursCovered"])
        self.assertFalse(d["italianGeographicScopeVerified"])
        self.assertFalse(d["ferrataCategoryIDsVerified"])
        self.assertFalse(d["seoIndexable"])
        self.assertFalse(d["routingAllowed"])
        self.assertNotIn("yourtest-outdoora-ctiveapi",json.dumps(d))

    def test_duplicate_id_with_changed_metadata_rejected(self):
        def loader(url):
            if "startIndex=0" in url:
                return page([{"id":5},{"id":6}])
            return page([{"id":6,"lastModifiedAt":"different"}])
        with self.assertRaisesRegex(ValueError,"Inconsistent duplicate"):
            a.enumerate_project("api-dev-oa","yourtest-outdoora-ctiveapi",
                                limit=2,loader=loader,delay=.25)


if __name__=="__main__":
    unittest.main()
