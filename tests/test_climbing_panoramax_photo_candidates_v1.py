"""Panoramax STAC metadata must never be treated as a verified wall image."""
import unittest
from unittest.mock import patch
from scripts.fetch_panoramax_climbing_photo_candidates_v1 import (
    bbox,parse_items,gather,fetch_at,SCHEMA,
)

ITEM={"features":[{"type":"Feature","id":"photo-1",
     "geometry":{"type":"Point","coordinates":[12.0001,46.521]},
     "properties":{"view:azimuth":132,"datetime":"2026-10-20T12:00:00Z"},
     "license":"CC-BY-SA-4.0","links":[
         {"rel":"self","href":"https://api.panoramax.xyz/api/items/photo-1"}]}]}

class PanoramaxPhotoDiscoveryTests(unittest.TestCase):
    def test_preserves_heading_and_source_license_as_unverified_metadata(self):
        found=parse_items(ITEM)
        self.assertEqual(len(found),1)
        self.assertEqual(found[0]["raw"]["properties"]["view:azimuth"],132)
        self.assertFalse(found[0]["raw"]["rightsVerified"])
        self.assertFalse(found[0]["raw"]["publicationAllowed"])
        self.assertEqual(found[0]["raw"]["geometry"]["coordinates"],[12.0001,46.521])

    def test_bounding_box_stays_near_crag(self):
        w,s,e,n=bbox(46.521,12.0,1000)
        self.assertLess(w,12)
        self.assertGreater(e,12)
        self.assertLess(s,46.521)
        self.assertGreater(n,46.521)
        with self.assertRaises(ValueError):bbox(70,12,1200)

    def test_no_auto_publication_by_close_proximity(self):
        pilot={"schema":"cimabecco.climbing-photo-engine-pilot-g0.v1",
            "approvedForPublic":False,"sites":[{"siteId":"crag:1",
            "point":{"lat":46.521,"lng":12.001}}]}
        with patch("scripts.fetch_panoramax_climbing_photo_candidates_v1.fetch_at",
                   return_value=parse_items(ITEM)):
            out=gather(pilot,max_sites=1,pace_seconds=0)
        self.assertEqual(out["schema"],SCHEMA)
        self.assertFalse(out["approvedForPublic"])
        self.assertEqual(out["candidatePhotoCount"],1)

    def test_rejects_untrusted_stac_without_self_url(self):
        bad={"features":[{**ITEM["features"][0],"links":[]}]}
        self.assertEqual(parse_items(bad),[])
        with self.assertRaises(ValueError):fetch_at(46.5,12,limit=60)


if __name__=="__main__":
    unittest.main()
