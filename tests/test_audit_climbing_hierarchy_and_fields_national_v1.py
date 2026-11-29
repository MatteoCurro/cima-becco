from __future__ import annotations
import unittest
from scripts.audit_climbing_hierarchy_and_fields_national_v1 import audit,dist_km,ROCCA

def rec(id,kind,name,lat=45.3383,lng=11.6830,crag=None,area=None,**extra):
    return {
        "id":id,"sourceKind":kind,"name":name,"lat":lat,"lng":lng,
        "sourceUrl":"https://www.openstreetmap.org/node/1",
        "gradeReported":extra.pop("gradeReported",None),
        "lengthMinReportedM":extra.pop("lengthMinReportedM",None),
        "lengthMaxReportedM":None,
        "uniqueCragParentSourceIds":crag or [],
        "uniqueAreaParentSourceIds":area or [],
        "originalSourceTags":{},
        **extra
    }

class NationalHierarchyAuditTests(unittest.TestCase):
    def setUp(self):
        area=rec("osm:relation:1","area","Rocca Pendice")
        wall=rec("osm:relation:2","crag","Parete Est",area=[area["id"]],
                 nestedCragSectorCandidate=True)
        section=rec("osm:relation:3","crag","Dinamiche Alte",crag=[wall["id"]],
                    nestedCragSectorCandidate=True)
        route=rec("osm:node:4","route","Via delle Rondini",crag=[section["id"]],
                  gradeReported="6a",lengthMinReportedM=25,
                  sourceGeometryLineCoordinates=[[11.68,45.33],[11.681,45.331]])
        orphan=rec("osm:node:5","route",None,lat=45.9,lng=11.3)
        self.inventory={"records":[area,wall,section,route,orphan],
                        "recordCount":5}
        self.openbeta={"records":[{"gradesReported":{"french":"6b"},"point":{"lat":45,"lng":11},
                                    "parentIdentityVerified":False}],
                       "recordCount":1}
    def test_exact_source_parent_child_aggregation_keeps_sector_candidates_unverified(self):
        x=audit(self.inventory,self.openbeta)
        self.assertEqual(x["sourceCounts"]["OSMRoutes"],2)
        self.assertEqual(x["hierarchy"]["candidateNestedCragsTotal"],2)
        self.assertEqual(x["hierarchy"]["verifiedSectorIdentities"],0)
        self.assertEqual(x["hierarchy"]["missingParentRouteCount"],1)
        self.assertEqual(x["hierarchy"]["cragChildrenRelations"],2)
        self.assertEqual(x["routeFields"]["originalGrade"],1)
        self.assertEqual(x["routeFields"]["sourceLineGeometry"],1)
        near=x["roccaPendice"]["nearbyOSMRecords"]
        self.assertEqual({i["id"] for i in near},
                         {"osm:relation:1","osm:relation:2","osm:relation:3",
                          "osm:node:4"})
        self.assertTrue(all(i["matchedBy"] in ("name","geographic_candidate_only")
                            for i in near))
        self.assertNotIn("osm:node:5",{i["id"] for i in near})
        self.assertEqual(x["openBetaFields"]["parentIdentityVerified"],0)
        self.assertFalse(x["ui"]["standaloneSectorPages"])
    def test_sector_labelled_route_and_crag_same_name_are_review_candidates(self):
        crag=rec("osm:node:99","crag","Settore Numerate Alte")
        route=rec("osm:node:100","route","Settore Numerate Alte",
                  lat=45.3386,lng=11.6831)
        inv={**self.inventory,"records":self.inventory["records"]+[crag,route],
             "recordCount":self.inventory["recordCount"]+2}
        result=audit(inv,self.openbeta)
        c=result["structureCandidates"]
        self.assertEqual(c["routeNamedExplicitSector"],1)
        self.assertEqual(c["cragNamedExplicitSector"],1)
        self.assertEqual(c["sameNamedRouteAndCragWithin300m"],1)
        self.assertEqual(c["cragNamedSectorWithoutAnyParent"],1)
        self.assertTrue(c["reviewOnlyNoAutomaticMerging"])
        self.assertEqual(result["hierarchy"]["verifiedSectorIdentities"],0)

    def test_reference_point_distance_is_only_candidate_not_verified_identity(self):
        self.assertLess(dist_km(ROCCA,{"lat":45.3383,"lng":11.6830}),0.1)
        self.assertGreater(dist_km(ROCCA,{"lat":45.9,"lng":11.3}),20)
        result=audit(self.inventory,self.openbeta)
        self.assertEqual(result["hierarchy"]["verifiedSectorIdentities"],0)

if __name__=="__main__":
    unittest.main()
