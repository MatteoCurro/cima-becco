"""Original VieFerrate map pin to physical OSM ferrata lines, NO automatic sameAs."""
import sys
from pathlib import Path
from copy import deepcopy
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import reconcile_vieferrate_source_map_pins_osm_physical_g0_v1 as m

def fixture():
    sid="vieferrate:article:abc"
    pin={"lat":46.4000,"lng":11.3000,
         "role":"unclassified_source_linked_map_point_not_technical_entry",
         "sameAsOSMVerified":False,"routingAllowed":False}
    maps={
      "releaseChannel":m.MAP_CHANNEL,"qualityGate":"G0",
      "isPublished":False,"newG1":0,"newG2":0,
      "records":[{"sourceId":sid,"sourceUrl":"https://www.vieferrate.it/pag-relazioni/a.html",
        "sourceNameOriginal":"Ferrata Prova",
        "mapEvidence":{"soleSourceMapPointForReview":pin}}]}
    docs={
      "releaseChannel":m.DOCUMENT_CHANNEL,"qualityGate":"G0",
      "isPublished":False,"counts":{"sameAsOSMVerified":0},
      "records":[{"documentSourceId":sid,"sourceUrl":"https://www.vieferrate.it/pag-relazioni/a.html",
        "sourceNameOriginal":"Ferrata Prova","candidateComponents":[{
           "sourceComponentId":"osm:technical-source-component:101",
           "sourceOSMWayIds":["osm:way:101"],
           "reviewRegionCompatibility":"administrative_region_consistent",
        }]}]}
    lines={
      "type":"FeatureCollection","features":[
        {"type":"Feature","properties":{"sourceId":"osm:way:101",
          "sourceOnly":True,"routingAllowed":False},
          "geometry":{"type":"LineString","coordinates":[[11.30,46.40],[11.301,46.401]]}},
        {"type":"Feature","properties":{"sourceId":"osm:way:102",
          "sourceOnly":True,"routingAllowed":False},
          "geometry":{"type":"LineString","coordinates":[[11.5,46.5],[11.501,46.501]]}}
      ]}
    return maps,docs,lines

class SourcePinPhysicalOsmTests(unittest.TestCase):
    def test_original_way_distance_and_strong_candidate_remain_g0(self):
        maps,docs,lines=fixture()
        r=m.build(maps,docs,lines,strict=False)
        d=r["records"][0]
        self.assertLess(d["nearestPhysicalWayM"],2)
        self.assertEqual(d["sourceMapPointStatus"],
                         "single_name_region_and_source_pin_proximity_candidate_review")
        self.assertEqual(d["sourceCandidateComponentDistances"][0]
                         ["nearestPhysicalWaySourceId"],"osm:way:101")
        self.assertFalse(d["sameFerrataVerified"])
        self.assertFalse(d["technicalEntryVerified"])
        self.assertFalse(d["routingAllowed"])
        self.assertEqual(r["counts"]["newG1"],0)
        self.assertEqual(r["counts"]["newG2"],0)
        self.assertEqual(r["counts"]["physicalSameAsVerified"],0)

    def test_uncorroborated_nearby_line_does_not_become_a_source_sameas(self):
        maps,docs,lines=fixture()
        docs["records"][0]["candidateComponents"]=[]
        r=m.build(maps,docs,lines,strict=False)
        self.assertLess(r["records"][0]["nearestPhysicalWayM"],2)
        self.assertEqual(r["records"][0]["sourceCandidateComponentDistances"],[])
        self.assertEqual(r["counts"]["pinsWithoutNameAndRegionCandidateWithin2Km"],1)

    def test_non_place_map_camera_coordinate_never_processed_as_pin(self):
        maps,docs,lines=fixture()
        maps["records"][0]["mapEvidence"]["soleSourceMapPointForReview"]=None
        r=m.build(maps,docs,lines,strict=False)
        d=r["records"][0]
        self.assertEqual(d["sourceMapPointStatus"],"no_single_explicit_place_pin")
        self.assertIsNone(d["sourceMapPoint"])
        self.assertIsNone(d["nearestPhysicalWayM"])

    def test_source_map_pin_far_from_prior_name_candidate(self):
        maps,docs,lines=fixture()
        maps["records"][0]["mapEvidence"]["soleSourceMapPointForReview"].update(
            lat=45.7,lng=12.3)
        r=m.build(maps,docs,lines,strict=False)
        self.assertEqual(r["records"][0]["sourceMapPointStatus"],
                         "source_map_pin_not_near_prior_documentary_osm_candidates")
        self.assertEqual(r["records"][0]["sourceCandidateComponentDistances"],[])

    def test_reject_wrong_osm_line_identity_or_publicability(self):
        maps,docs,lines=fixture()
        lines["features"][0]["properties"]["sourceOnly"]=False
        with self.assertRaisesRegex(ValueError,"validated route"):
            m.build(maps,docs,lines,strict=False)
        maps,docs,lines=fixture()
        lines["features"][1]["properties"]["sourceId"]="osm:way:101"
        with self.assertRaisesRegex(ValueError,"Non-unique"):
            m.build(maps,docs,lines,strict=False)

    def test_reject_geo_source_copy_conflict_or_invalid_pin_role(self):
        maps,docs,lines=fixture()
        maps["records"][0]["mapEvidence"]["soleSourceMapPointForReview"]["role"]="attacco"
        with self.assertRaisesRegex(ValueError,"cannot become"):
            m.build(maps,docs,lines,strict=False)
        maps,docs,lines=fixture()
        docs["records"][0]["sourceUrl"]="https://different.example/source"
        with self.assertRaisesRegex(ValueError,"Original source map link.*identity changed"):
            m.build(maps,docs,lines,strict=False)

    def test_reject_count_drift_and_source_identity_conflict(self):
        maps,docs,lines=fixture()
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            m.build(maps,docs,lines,strict=True)
        maps,docs,lines=fixture()
        docs["records"]=[]
        with self.assertRaisesRegex(ValueError,"Unmatched"):
            m.build(maps,docs,lines,strict=False)

if __name__=="__main__":
    unittest.main()
