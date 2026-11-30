"""The photographic pilot is orientation-aware and cannot publish by proximity."""
import unittest
from scripts.pilot_climbing_photo_engine_v1 import (
    adapt_candidate,bearing,heading_error,make_pilot
)

SITE_ID="cragguide:/crags/sass-de-stria"


class OrientedPhotoEngineTest(unittest.TestCase):
    def test_heading_wraparound(self):
        self.assertEqual(heading_error(359,1),2)
        self.assertEqual(heading_error(1,359),2)
        self.assertAlmostEqual(bearing((46.0,11.0),(46.0,12.0)),89.64,delta=1)

    def test_mapillary_graph_fields(self):
        asset=adapt_candidate({"provider":"mapillary","raw":{
            "id":"123","computed_geometry":{"type":"Point","coordinates":[12.0,46.0]},
            "computed_compass_angle":87}})
        self.assertEqual(asset["camera"],{"lat":46.0,"lon":12.0})
        self.assertEqual(asset["headingDeg"],87)
        self.assertFalse(asset["publicationAllowed"])
        self.assertEqual(asset["licenseReview"],"provider-viewer-only")

    def test_panoramax_stac_and_unknown_heading(self):
        asset=adapt_candidate({"provider":"panoramax","raw":{
            "id":"pic-1","geometry":{"type":"Point","coordinates":[12.0,46.0]},
            "properties":{},"links":[{"rel":"self","href":"https://panoramax.example/abc"}]}})
        self.assertIsNone(asset["headingDeg"])
        self.assertFalse(asset["publicationAllowed"])

    def test_g0_only_and_no_publication_by_nearness(self):
        catalog={"schema":"cimabecco.climbing-curated-public.v1","qualityGate":"G1",
            "records":[{"id":SITE_ID,"name":"Sass de Stria","kind":"site",
                        "point":{"lat":46.5,"lon":12.0}}]}
        candidate={"provider":"mapillary","raw":{"id":"123",
            "computed_geometry":{"type":"Point","coordinates":[12.0002,46.4998]},
            "computed_compass_angle":0}}
        pilot=make_pilot(catalog,[candidate])
        self.assertEqual(pilot["qualityGate"],"G0")
        self.assertFalse(pilot["approvedForPublic"])
        self.assertEqual(pilot["audit"]["pilotSites"],1)
        self.assertEqual(len(pilot["sites"][0]["candidatePhotos"]),1)
        self.assertFalse(pilot["sites"][0]["candidatePhotos"][0]["publicationAllowed"])
        self.assertTrue(pilot["sites"][0]["candidatePhotos"][0]["manualVisualReviewRequired"])

    def test_source_without_identity_or_location_is_discarded(self):
        self.assertIsNone(adapt_candidate({"provider":"mapillary","raw":{
            "id":"123","computed_geometry":{"type":"Point","coordinates":[999,999]}}}))
        self.assertIsNone(adapt_candidate({"provider":"unknown","raw":{"id":"1"}}))


if __name__=="__main__":
    unittest.main()
