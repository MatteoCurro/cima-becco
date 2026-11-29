"""National external evidence must use individual OSM crag coordinates, never cluster centers."""
import copy
import unittest

from scripts.reconcile_original_osm_crag_coordinates_g0_v1 import crag_crosswalk


def crag(number,name,lat,lon):
    return {"id":f"osm:node:{number}","name":name,
            "sourceKind":"crag","lat":lat,"lng":lon}

def external(name,point,ident):
    return {"sourceId":f"cragguide:/crags/{ident}",
            "sourceUrl":"https://crag.guide/crags/"+ident,
            "name":name,"point":point}

def input_docs():
    inventory={
        "releaseChannel":"CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
        "sourceOnlyCatalogue":True,"recordCount":2,
        "records":[crag(1,"Falesia Test 1",45.1,11.1),
                   crag(2,"Falesia Test 2",45.5,11.5)]}
    first={
        "schema":"cimabecco.climbing-site-adaptive-candidates.g0.v1",
        "siteCandidates":[{
            "id":"candidate:00001",
            "coordinates":{"lat":46.4,"lng":15.9},
            "maxSpanM":45000,
            "cragCount":2,
            "sourceCragIds":["osm:node:1","osm:node:2"],
            "sourceCragNames":["Falesia Test 1","Falesia Test 2"]}]}
    src={
        "schema":"cimabecco.external-crag-location-inventory.g0.v1",
        "seoIndexable":False,
        "licenseStatus":"not_verified_no_publication",
        "siteRecords":[
            external("Falesia Test 1",{"lat":45.10001,"lon":11.1},"test-1"),
            external("Falesia Test 2",None,"test-2"),
        ],
        "sourceAudit":{}}
    return src,inventory,first

class TestPreciseSourceGeolocation(unittest.TestCase):
    def test_never_use_wide_cluster_medoid_for_true_osm_crag_location(self):
        src,inventory,first=input_docs()
        before=copy.deepcopy((src,inventory,first))
        output=crag_crosswalk(src,inventory,first)
        self.assertEqual(output["summary"]["decisions"]
                         ["exact_osm_crag_name_and_coordinates_review"],1)
        self.assertEqual(output["summary"]["decisions"]
                         ["name_only_unique_original_osm_crag_review"],1)
        one,two=output["matches"]
        self.assertEqual(one["osmMatch"]["osmCragSourceId"],"osm:node:1")
        self.assertEqual(one["osmMatch"]["osmCragPoint"],
                         {"lat":45.1,"lon":11.1})
        self.assertEqual(two["osmMatch"]["osmCragPoint"],
                         {"lat":45.5,"lon":11.5})
        self.assertEqual(two["osmMatch"]["coordinateProvenance"],
                         "original_osm_crag_not_external_gps")
        self.assertIsNone(two["externalPointReported"])
        self.assertEqual(output["summary"]["originalOsmGeometryAudit"]
                         ["microgroupsSpanningOver2km"],1)
        self.assertTrue(one["osmMatch"]
                        ["originalCragGeometryNotMicrogroupMedoid"])
        self.assertEqual(output["quality"]["canonicalSitesCreated"],0)
        self.assertEqual((src,inventory,first),before)

    def test_geo_only_named_site_remains_review_not_parent(self):
        src,inventory,first=input_docs()
        src["siteRecords"]=[external("Rocca Pendice",
                                      {"lat":45.12,"lon":11.13},"rocca-pendice")]
        r=crag_crosswalk(src,inventory,first)
        a=r["matches"][0]
        self.assertEqual(a["decision"],"geo_site_seed_without_crag_name_match")
        self.assertIsNone(a["osmMatch"])
        self.assertEqual(r["quality"]["automaticallyVerifiedSameAs"],0)
        self.assertTrue(r["summary"]["roccaPendiceSourceNameAndPointFound"])

    def test_duplicate_and_missing_sources_fail_closed(self):
        src,inventory,first=input_docs()
        inventory["records"][1]["id"]=inventory["records"][0]["id"]
        with self.assertRaises(ValueError):
            crag_crosswalk(src,inventory,first)
        src,inventory,first=input_docs()
        first["siteCandidates"][0]["sourceCragIds"]=["osm:node:1"]
        with self.assertRaises(ValueError):
            crag_crosswalk(src,inventory,first)


if __name__=="__main__":
    unittest.main()
