import importlib.util
from pathlib import Path
import unittest

here=Path(__file__).resolve().parents[1] / "scripts" / "stage_osm2cai_trail_network_v1.py"
spec=importlib.util.spec_from_file_location('network_cai',here)
stage=importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)

class NetworkTest(unittest.TestCase):
    def setUp(self):
        self.parts=[[[11.1,46],[11.2,46]],[[12,46],[13,46]]]
        self.feature={'geometry':{'type':'MultiLineString','coordinates':self.parts},
                      'properties':{'id':11,'relation_id':3,'osm2cai_status':4,'issues_status':'percorribile',
                                    'issues_last_update':'','cai_scale':'EEA:F','distance':'5.5',
                                    'itinerary':[{'id':6,'name':'Sentiero Italia','previous':7,'next':8}]}}
    def test_never_joins_parts_or_sets_access(self):
        row,status=stage.network_feature(self.feature,{3:'osm-hiking-3'})
        self.assertEqual('staged_as_network',status)
        self.assertEqual(self.parts,row['parts'])
        self.assertFalse(row['routingAllowed']);self.assertIsNone(row['documentedRoadAccess'])
        self.assertEqual('osm-hiking-3',row['atlasSlug'])
        self.assertEqual('EEA:F',row['technicalCAI']);self.assertEqual(5.5,row['reported']['distanceKm'])
        self.assertIsNone(row['availabilitySourceStatus']);self.assertEqual(8,row['caiItineraryRefs'][0]['nextCaiRouteId'])
    def test_rejects_identity_conflict_and_invalid_geometry(self):
        self.feature['properties']['osm_id']=4
        self.assertEqual((None,'unresolved_identity'),stage.network_feature(self.feature,{}))
        self.feature['properties']['osm_id']=3
        self.feature['geometry']['coordinates'][0][0]=[11,float('nan')]
        self.assertEqual((None,'invalid_geometry'),stage.network_feature(self.feature,{}))

if __name__=='__main__':
    unittest.main()
