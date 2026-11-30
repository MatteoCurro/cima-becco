"""Do not assume geotagged Wikimedia Commons photos depict the climbing wall."""
import unittest
from unittest.mock import patch
from scripts.fetch_commons_climbing_photo_candidates_v1 import (
  parse_commons_pages,query_site,collect,OUTPUT_SCHEMA
)

DATA={"query":{"pages":{"12":{
 "title":"File:Example.jpg",
 "coordinates":[{"lat":46.2,"lon":11.4}],
 "imageinfo":[{"descriptionurl":"https://commons.wikimedia.org/wiki/File:Example.jpg",
 "user":"Uploader",
 "extmetadata":{"Artist":{"value":"<a>Photographer</a>"},
 "LicenseShortName":{"value":"CC BY-SA 4.0"},
 "LicenseUrl":{"value":"https://creativecommons.org/licenses/by-sa/4.0/"}}}]}}}}


class CommonsPilotTests(unittest.TestCase):
 def test_parses_file_metadata_without_deducing_camera_orientation(self):
  values=parse_commons_pages(DATA)
  self.assertEqual(len(values),1)
  item=values[0]
  self.assertEqual(item["provider"],"commons")
  self.assertIsNone(item["raw"]["headingDeg"])
  self.assertFalse(item["raw"]["rightsVerified"])
  self.assertEqual(item["raw"]["coordinateRole"],"unspecified_geotag")
  self.assertEqual(item["raw"]["license"],"CC BY-SA 4.0")
  self.assertEqual(item["raw"]["sourcePageUrl"],
    "https://commons.wikimedia.org/wiki/File:Example.jpg")

 def test_rejects_no_geotag_and_malformed_license_metadata(self):
  bad={"query":{"pages":{"12":{"title":"File:Test.jpg","imageinfo":[]}}}}
  self.assertEqual(parse_commons_pages(bad),[])
  self.assertEqual(parse_commons_pages({"query":{"pages":{}}}),[])

 def test_pilot_collects_metadata_without_publishing(self):
  pilot={"schema":"cimabecco.climbing-photo-engine-pilot-g0.v1",
    "approvedForPublic":False,"sites":[{"siteId":"site:1",
    "point":{"lat":46.2,"lon":11.4}}]}
  with patch("scripts.fetch_commons_climbing_photo_candidates_v1.query_site",
             return_value=parse_commons_pages(DATA)):
   result=collect(pilot,max_sites=1,pace_seconds=0)
  self.assertEqual(result["schema"],OUTPUT_SCHEMA)
  self.assertFalse(result["approvedForPublic"])
  self.assertEqual(result["candidatePhotoCount"],1)
  self.assertEqual(result["siteQueries"],1)
  self.assertFalse(result["photos"][0]["raw"]["rightsVerified"])

 def test_query_restricts_radius_to_reasonable_pilot_window(self):
  with self.assertRaises(ValueError):
   query_site(46.2,11.4,radius=9000)
  with self.assertRaises(ValueError):
   query_site(46.2,11.4,limit=70)


if __name__=="__main__":
 unittest.main()
