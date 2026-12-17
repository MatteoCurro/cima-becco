import unittest
from audit_route_catalog_macro1 import flags, trail_label, geo, access_evidence
class RouteAudit(unittest.TestCase):
    def test_false_positives(self):
        self.assertFalse(flags("Belforte Monferrato")["ferrata_word"])
        self.assertEqual(trail_label({"display_name":"Attacco ferrata Piazzetta · 628"})[0],"ferrata_access_candidate")
        self.assertEqual(trail_label({"display_name":"Ferrata Cengia Gabriella"})[0],"ferrata_identity_review")
        self.assertEqual(trail_label({"display_name":"Sentiero 11","reported_difficulty":"EEA"})[0],"equipped_or_technical_review")
    def test_access(self):
        t={"classification":"documented_access_candidate","proof":[{"features":[{"type":"mapped_road_way"}]}]}
        self.assertEqual(access_evidence(t),"mapped_road_only")
        self.assertEqual(trail_label({"display_name":"Sentiero 4"},t)[0],"itinerary_access_review")
        t["proof"][0]["features"].append({"type":"trailhead_node"})
        self.assertEqual(trail_label({"display_name":"Sentiero 4"},t)[0],"itinerary_access_candidate")
    def test_geometry(self):
        a=[[[11,46],[11.001,46],[11.002,46]]]
        b=[list(reversed(a[0]))]
        self.assertEqual(geo(a)["direction_independent_xy_sha256"],geo(b)["direction_independent_xy_sha256"])
        self.assertEqual(geo([a[0],[[12,46],[12.001,46]]])["gate"],"geometry_review")
        self.assertEqual(geo([[[11,46],[11,46]]])["gate"],"invalid_line")
    def test_loop_is_not_proof(self):
        self.assertEqual(trail_label({"display_name":"Anello","source_loop":True})[0],"itinerary_shape_review")
if __name__=="__main__":unittest.main()
