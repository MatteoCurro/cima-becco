import unittest
from scripts.stage_climbing_sector_photo_topos_g0_v1 import stage


class StageSectorPhotoTest(unittest.TestCase):
    def setUp(self):
        self.route_id="cragguide:route:verified"
        self.curated={"schema":"cimabecco.climbing-curated-public.v1","qualityGate":"G1",
                      "records":[{"id":self.route_id,"kind":"route"}]}
        self.approved={"schema":"cimabecco.climbing-photo-topos-approved.v1",
                       "qualityGate":"G1",
                       "photos":[{"commonsFile":"Parete A.jpg","routes":[{
                          "osmRouteId":"osm:node:17","curatedRouteId":self.route_id}]}]}
        self.source={"schema":"cimabecco.climbing-photo-topos-source.v1",
                     "qualityGate":"G0","sourceOnly":True,"approvedForPublic":False,
                     "photos":[
                       {"commonsFile":"Parete A.jpg","routes":[{
                         "sourceRouteId":"osm:node:17","sourceParentRelationOsmId":88,
                         "points":[{"x":0.1,"y":0.1},{"x":0.4,"y":0.8}]}]},
                       {"commonsFile":"Parete B.jpg","routes":[{
                         "sourceRouteId":"osm:node:17","sourceParentRelationOsmId":88,
                         "points":[{"x":0.15,"y":0.3},{"x":0.4,"y":0.8}]}]},
                       {"commonsFile":"Altrove.jpg","routes":[{
                         "sourceRouteId":"osm:node:19","sourceParentRelationOsmId":89,
                         "points":[{"x":0.1,"y":0.2},{"x":0.4,"y":0.7}]}]}]}
    def test_exact_verified_osm_relation_still_requires_photo_rights(self):
        result,audit=stage(self.source,self.approved,self.curated,generated_at="2026-11-30")
        self.assertEqual(audit["sourcePhotos"],3)
        self.assertEqual(audit["sameVerifiedOsmRouteNewPhotoPairs"],1)
        self.assertEqual(audit["unmatchedPhotoRoutePairs"],1)
        self.assertEqual(audit["existingApprovedPhotoRoutePairs"],1)
        self.assertFalse(result["approvedForPublic"])
        self.assertFalse(result["seoIndexable"])
        g88=next(x for x in result["groups"] if x["sourceParentRelationOsmId"]==88)
        self.assertFalse(g88["isCuratedSectorLinkVerified"])
        second=next(p for p in g88["photos"] if p["commonsFile"]=="Parete B.jpg")
        self.assertEqual(second["mediaStatus"],"licence_and_subject_review_required")
        self.assertEqual(second["routes"][0]["curatedRouteId"],self.route_id)
        self.assertEqual(second["routes"][0]["status"],"known_osm_route_unreviewed_photo")
    def test_abort_if_upstream_loses_published_photo(self):
        self.source["photos"].pop(0)
        with self.assertRaisesRegex(ValueError,"lost already approved"):
            stage(self.source,self.approved,self.curated)
    def test_unmatched_source_never_becomes_curated(self):
        self.source["photos"][0]["routes"][0]["sourceRouteId"]="osm:node:18"
        with self.assertRaisesRegex(ValueError,"lost already approved"):
            stage(self.source,self.approved,self.curated)
    def test_crosswalk_collision_is_rejected(self):
        self.curated["records"].append({"id":"cragguide:route:other","kind":"route"})
        self.approved["photos"].append({"commonsFile":"Extra.jpg","routes":[{
            "osmRouteId":"osm:node:17","curatedRouteId":"cragguide:route:other"}]})
        with self.assertRaisesRegex(ValueError,"Conflicting"):
            stage(self.source,self.approved,self.curated)


if __name__=="__main__":
    unittest.main()
