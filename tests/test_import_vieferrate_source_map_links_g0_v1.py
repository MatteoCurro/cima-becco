"""Source Google Maps URL is a historic reference, not a confirmed ferrata entrance."""
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_vieferrate_source_map_links_g0_v1 as m

PLACE=("https://www.google.it/maps/place/45%C2%B057%2753.2%22N%2B9%C2%B048%2707.6%22E/"
       "%4045.96479%2C9.7999113%2C17z/data%3D!3m1!4b1!4m5!3m4!1s0x0:0x0!"
       "8m2!3d45.96479!4d9.8021?hl=en")

class VieferrateMapLinksTests(unittest.TestCase):
    def test_place_pin_not_camera_centre_or_entry(self):
        point,method=m.point(PLACE)
        self.assertEqual(method,"source_google_maps_place_pin")
        self.assertEqual(point["lat"],45.96479)
        self.assertEqual(point["lng"],9.8021)
        self.assertNotEqual(point["lng"],9.7999113)
        self.assertFalse(point["physicalFerrataIdentityVerified"])
        self.assertFalse(point["technicalEntryExitVerified"])
        self.assertFalse(point["routingAllowed"])
    def test_google_maps_link_from_article_metadata(self):
        html='<h3>Caratteristiche</h3><a href="'+PLACE+'">GOOGLE MAPS</a>'
        data=m.parse_detail(html)
        self.assertEqual(data["sourceMapLinkCount"],1)
        self.assertEqual(data["distinctSourceMapPins"],1)
        self.assertEqual(data["soleSourceMapPointForReview"]["lng"],9.8021)
        self.assertIsNone(data["publishedFerrataCoordinate"])
    def test_omit_reviews_comments_and_non_google_hosts(self):
        html=(
          '<a href="'+PLACE+'">VALUTAZIONE FERRATA GOOGLE.MAPS</a>'
          '<a href="https://evil.example/maps/!3d45.9!4d9.81">GOOGLE MAPS</a>'
          '<div class="jcomments"><a href="'+PLACE+'">GOOGLE MAPS</a></div>')
        data=m.parse_detail(html)
        self.assertEqual(data["sourceMapLinkCount"],0)
    def test_viewport_alone_not_source_pin(self):
        view="https://www.google.com/maps/@45.96479,9.7999113,17z"
        point,why=m.point(view)
        self.assertIsNone(point)
        self.assertEqual(why,"viewport_only")
        parsed=m.parse_detail('<a href="'+view+'">Google Maps</a>')
        self.assertIsNone(parsed["soleSourceMapPointForReview"])
        self.assertEqual(parsed["sourceMapLinks"][0]["sourceMapCoordinateStatus"],
                         "viewport_only")
    def test_two_different_places_not_a_unified_route(self):
        another=PLACE.replace("!3d45.96479!4d9.8021","!3d45.96511!4d9.80301")
        out=m.parse_detail('<a href="'+PLACE+'">GOOGLE MAPS</a>'
                           '<a href="'+another+'">GOOGLE MAPS</a>')
        self.assertEqual(out["distinctSourceMapPins"],2)
        self.assertIsNone(out["soleSourceMapPointForReview"])
    def test_batch_preserves_all_249_and_unavailable(self):
        old=json.loads((ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
                       .read_text(encoding="utf-8"))
        self.assertEqual(len(old["records"]),249)
        urls=[r["sourceUrl"] for r in old["records"]]
        html={url:'<p>Source map not declared</p>' for url in urls[:-1]}
        errors={urls[-1]:"HTTPError"}
        result=m.build(old,html,errors,"2026-11-29T17:00:00+01:00")
        self.assertEqual(result["counts"]["sourceDocuments"],249)
        self.assertEqual(result["counts"]["sourceDetailsUnavailable"],1)
        self.assertEqual(result["counts"]["sourceDetailsParsed"],248)
        self.assertTrue(all(r["qualityGate"]=="G0" and not r["routingAllowed"]
                            and not r["sameAsOSMVerified"] for r in result["records"]))
        self.assertEqual(result["newG1"],0)
        self.assertEqual(result["newG2"],0)
    def test_partial_or_unapproved_source_rejected(self):
        old=json.loads((ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
                       .read_text(encoding="utf-8"))
        with self.assertRaisesRegex(ValueError,"All indexed URLs"):
            m.build(old,{},{},"test")
        for url in ("http://www.google.it/maps/a","https://evil.example/maps/xyz",
                    "https://www.google.it/search?q=maps"):
            self.assertIsNone(m.safe_map_href(url))
if __name__=="__main__":unittest.main()
