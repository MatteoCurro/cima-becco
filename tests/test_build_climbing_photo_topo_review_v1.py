"""The review HTML must never accept published input or HTML injection."""
import unittest
from scripts.build_climbing_photo_topo_review_v1 import make_review_html

class ReviewHtmlTest(unittest.TestCase):
    def test_reject_non_g0_input(self):
        with self.assertRaises(ValueError):
            make_review_html({"schema":"bad","approvedForPublic":True,"photos":[]})
    def test_escaping_user_supplied_source_names(self):
        source={"schema":"cimabecco.climbing-photo-topos-source.v1",
                "approvedForPublic":False,
                "photos":[{"commonsFile":"Source.jpg","routes":[
                    {"sourceRouteId":"osm:node:12","name":"</script><script>evil()",
                     "gradeReported":"6a","points":[]}]}]}
        html=make_review_html(source)
        self.assertIn("Cima Becco / Foto topo da riconciliare",html)
        self.assertNotIn("</script><script>evil()",html)
        self.assertIn(r"\u003c/script\u003e\u003cscript\u003e",html)
        self.assertIn("Source.jpg",html)

if __name__=="__main__":
    unittest.main()
