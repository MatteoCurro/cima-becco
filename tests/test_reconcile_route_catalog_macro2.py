import unittest
from reconcile_route_catalog_macro2 import access_mode, point_dist, osm_shape, normalized_tech_name, ferrata_candidates
class Tests(unittest.TestCase):
    def test_return_and_access(self):
        parts=[[[11,46],[11.01,46]]]
        h=[{"id":1,"type":"access","start_m":5,"end_m":800}]
        self.assertEqual(access_mode({"route_types":["return_same_way"]},parts,h),"documented_return_same_way")
        self.assertEqual(access_mode({"route_types":["traverse"]},parts,h),"return_or_access_unproved")
        h.append({"id":2,"type":"access","start_m":800,"end_m":5})
        self.assertEqual(access_mode({"route_types":["traverse"]},parts,h),"documented_traverse_two_access_points")
        self.assertEqual(access_mode({"route_types":["loop"]},parts,h),"return_or_access_unproved")
    def test_no_synthetic_gap(self):
        self.assertGreater(point_dist([11.05,46],[[[11,46],[11.01,46]],[[11.1,46],[11.11,46]]]),2000)
    def test_name_and_conflict(self):
        self.assertNotEqual(normalized_tech_name("Via ferrata Gran Cir"),normalized_tech_name("Via ferrata Piccolo Cir"))
        self.assertEqual(osm_shape({},{"geometry":{"geometry_sha256":"a"}},{"geometry_sha256":"b"},{},set()),"representation_conflict_or_missing")
    def test_ferrata_geo_shapes(self):
        t={"geometry":{"geometry_sha256":"a"},"name":"Ferrata Gamma"}
        l={"geometry_sha256":"a","start":[11,46],"end":[11.001,46],"technical_xy":[[[11,46],[11.001,46]]]}
        f={"entity_id":"x","atlas_id":"f","display_name":"Via ferrata Gamma","geo":{"lat":46,"lng":11,"role":"ferrata_entry"}}
        self.assertEqual(len(ferrata_candidates(t,l,[f])),1)
        f["geo"]={"point":{"lat":46,"lng":11,"role":"official_route_reference_not_ferrata_entry"}}
        self.assertEqual(len(ferrata_candidates(t,l,[f])),1)
    def test_road_only(self):
        t={"geometry":{"geometry_sha256":"a","gate":"line_candidate","endpoint_distance_m":0},"source_file":"f","activity":"hike","source_loop":True,"name":"Sentiero Natura"}
        l={"geometry_sha256":"a","country":"Italy","licence":"ODbL"}
        o={"classification":"documented_access_candidate","proof":[{"nodeId":1,"features":[{"type":"mapped_road_way"}]}]}
        self.assertEqual(osm_shape({},t,l,o,set()),"road_only_or_partial")
        o["proof"][0]["features"].append({"type":"parking_node"})
        self.assertEqual(osm_shape({},t,l,o,set()),"documented_named_loop")
        self.assertEqual(osm_shape({},t,l,o,{"f"}),"topology_snapshot_changed")
if __name__=="__main__":unittest.main()
