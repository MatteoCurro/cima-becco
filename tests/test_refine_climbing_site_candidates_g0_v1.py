"""Two-stage G0 site refinement may suggest but must never merge automatically."""
import copy
import unittest

from scripts.refine_climbing_site_candidates_g0_v1 import (
    refine, named_mother_seed, sector_only)


def crag_cluster(ident,lat,lon,span,names,number=None):
    return {
        "id":ident,"coordinates":{"lat":lat,"lng":lon},"maxSpanM":span,
        "cragCount":number or len(names),
        "sourceCragNames":names,
        "sourceCragIds":[f"osm:node:{ident.rsplit(':',1)[-1]}-{i}"
                         for i in range(number or len(names))],
        "routeCountByExplicitCrag":0,
        "qualityGate":"G0","canonicalId":None,
    }


def input_report(groups,rocca=()):
    return {
        "schema":"cimabecco.climbing-site-adaptive-candidates.g0.v1",
        "quality":{"sourceOnly":True,"seoIndexable":False,
                   "canonicalSitesCreated":0},
        "siteCandidates":groups,
        "summary":{"caseStudies":{
            "rocca_pendice_geographical_qa":{"candidateIds":list(rocca)}}},
    }


class TestAdaptiveSiteRefinement(unittest.TestCase):
    def test_rocca_two_sector_groups_can_be_proposed_without_gym(self):
        a=crag_cluster("candidate:00340",45.3400613,11.6819084,132.2,
                       ["Settore Diavolo","Settore Palestrina"],number=4)
        b=crag_cluster("candidate:00463",45.3388337,11.6831985,77.2,
                       ["Settore Classiche","Settore Lavagne Nere"],number=3)
        c=crag_cluster("candidate:01000",45.33732285,11.7009849,0,
                       ["Palestra Sergio Billoro"])
        before=copy.deepcopy([a,b,c])
        d=refine(input_report([a,b,c],rocca=[
            "candidate:00340","candidate:00463","candidate:01000"]))
        self.assertEqual(d["summary"]["mutualNearestSectorSiteMergeProposals"],1)
        self.assertEqual(d["summary"]["roccaPendiceQaSiteMergeProposals"],1)
        p=d["siteMergeReviewProposals"][0]
        self.assertEqual(p["cragCount"],7)
        self.assertTrue(p["reviewRequired"])
        self.assertIsNone(p["siteNameCandidate"])
        self.assertFalse(p["canonicalEntityCreated"])
        self.assertNotIn("candidate:01000",p["microclusterIds"])
        self.assertEqual(d["quality"]["canonicalSitesCreated"],0)
        self.assertEqual([a,b,c],before)

    def test_falesia_name_comes_from_source_only_and_stays_g0(self):
        groups=[
            crag_cluster("candidate:1",45,11,100,
                         ["Falesia di Lumignano","Settore Minetti","Settore Piramide"]),
            crag_cluster("candidate:2",46,12,100,
                         ["Falesia Altrove"]),
            crag_cluster("candidate:3",47,13,100,
                         ["Settore X","Settore Y"]),
        ]
        d=refine(input_report(groups))
        candidates=d["namedFalesiaWithSectorReviewProposals"]
        self.assertEqual(len(candidates),1)
        self.assertEqual(candidates[0]["nameFromOriginalCrag"],
                         "Falesia di Lumignano")
        self.assertTrue(candidates[0]["reviewRequired"])
        self.assertFalse(candidates[0]["canonicalEntityCreated"])
        self.assertFalse(d["quality"]["seoIndexable"])

    def test_nearby_competitor_blocks_geographic_merger(self):
        groups=[
            crag_cluster("candidate:1",45,11,90,
                         ["Settore A","Settore B"]),
            crag_cluster("candidate:2",45.0001,11.0002,70,
                         ["Settore C","Settore D"]),
            crag_cluster("candidate:3",45.0002,11.0003,50,
                         ["Falesia Independente"]),
        ]
        d=refine(input_report(groups))
        self.assertEqual(d["summary"]["mutualNearestSectorSiteMergeProposals"],0)

    def test_validation_fails_closed(self):
        with self.assertRaises(ValueError):
            refine(input_report([]))
        r=input_report([crag_cluster("candidate:1",45,11,10,["Settore 1"])])
        r["quality"]["seoIndexable"]=True
        with self.assertRaises(ValueError):
            refine(r)


if __name__=="__main__":
    unittest.main()
