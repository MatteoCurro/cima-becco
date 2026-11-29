"""Nationwide source-name/coordinate acquisition and G0-only crosswalk contracts."""
import copy
import unittest

from scripts.collect_italy_crag_locations_g0_v1 import (
    listing, location_from_page, require_source_url, SourceBlocked)
from scripts.reconcile_external_italy_crags_g0_v1 import (
    norm, compare, crosswalk, candidate_spatial)


def candidate(key, name, lat, lon, source_names=None):
    return {
        "id":key,"coordinates":{"lat":lat,"lng":lon},
        "nameCandidate":name,"sourceCragNames":source_names or [name or "Settore"],
        "sourceCragIds":["osm:node:"+key.rsplit(":",1)[-1]],"cragCount":1,
        "reviewReasons":[],"qualityGate":"G0","canonicalId":None
    }


def ext(key,name,lat,lon):
    return {
        "sourceId":key,"sourceUrl":"https://crag.guide/crags/"+key,
        "name":name,"point":{"lat":lat,"lon":lon} if lat is not None else None
    }


class TestNationalExternalClimbing(unittest.TestCase):
    def test_extract_index_only_crag_links(self):
        html='''<html><body><h1>Climbing in Italy</h1>
          <p>2,460 crags with 93,854 routes</p>
          <a href="/crags/rocca-pendice">Rocca Pendice</a>
          <a href="/crags/rocca-pendice">duplicate</a>
          <a href="/crags/lumignano">Lumignano</a>
          <a href="/countries/italy?page=2">Next</a>
          <a href="https://example.org/crags/bad">bad</a>
        </body></html>'''
        urls,num=listing(html)
        self.assertEqual(num,2460)
        self.assertEqual(urls,["https://crag.guide/crags/lumignano",
                               "https://crag.guide/crags/rocca-pendice"])

    def test_location_specific_anchor_not_parking(self):
        html='''<main><h1>Rocca Pendice climbing</h1>
           <h2>How to get there</h2><p>Parking (45.340373,11.678647)</p>
           <h2>Crag information</h2><p>Coordinates</p>
           <p>45.3383, 11.6902</p></main>'''
        name,point,method=location_from_page(html)
        self.assertEqual(name,"Rocca Pendice")
        self.assertEqual(point,{"lat":45.3383,"lon":11.6902})
        self.assertEqual(method,"crag_information_coordinates")
        name2,geo2,method2=location_from_page(
            "<h1>Unknown climbing</h1><p>Parking (45.34,11.67)</p>")
        self.assertIsNone(geo2)
        self.assertEqual(method2,"not_found_no_parking_fallback")

    def test_source_host_locked_and_name_normalization(self):
        self.assertEqual(norm("Falesia di Rocca Pendice"),"rocca pendice")
        self.assertEqual(compare("Falesia di Lumignano","Lumignano"),1.0)
        for url in ["http://crag.guide/crags/rocca",
                    "https://evil.org/crags/rocca",
                    "https://crag.guide.evil.org/crags/rocca"]:
            with self.assertRaises(SourceBlocked):
                require_source_url(url)

    def test_entire_crosswalk_readonly(self):
        e=[ext("c1","Rocca Pendice",45.3383,11.6902),
           ext("c2","Lumignano",45.4630,11.5826),
           ext("c3","Unknown",None,None)]
        src={"schema":"cimabecco.external-crag-location-inventory.g0.v1",
             "licenseStatus":"not_verified_no_publication",
             "canonicalSitesCreated":0,"seoIndexable":False,
             "siteRecords":e,"sourceAudit":{}}
        groups=[candidate("candidate:1","Rocca Pendice",45.338,11.69),
                candidate("candidate:2","Lumignano",45.463,11.5826)]
        first={"siteCandidates":groups,
               "summary":{"cragInputsToClustering":2,
                          "sourceCountByKind":{"crag":2}}}
        second={"quality":{"canonicalSitesCreated":0},
                "siteMergeReviewProposals":[]}
        original=(copy.deepcopy(src),copy.deepcopy(first))
        result=crosswalk(src,first,second)
        self.assertEqual(result["summary"]["externalCrags"],3)
        self.assertEqual(result["summary"]["decisions"]["strong_name_geo_review"],2)
        self.assertEqual(result["summary"]["decisions"]["unlocated_source_name_no_osm_match"],1)
        self.assertEqual(result["quality"]["publishedSites"],0)
        self.assertTrue(result["quality"]["sourceLicenseNotYetVerified"])
        self.assertEqual((src,first),original)

    def test_missing_provider_geo_can_link_unique_exact_osm_name_without_claiming_gps(self):
        c1=candidate("candidate:1",None,45.2,11.2,["Settore Classiche"])
        c2=candidate("candidate:2",None,46.2,11.9,["Settore Sud"])
        external=[
            ext("a","Falesia di Lumignano",None,None),
            ext("b","Lumignano",None,None),
            ext("c","Settore Classiche",None,None)]
        original=[{
            "sourceKind":"crag","id":"osm:node:1",
            "name":"Lumignano"}]
        matched,counts=candidate_spatial(external,[c1,c2],osm_crags=original)
        self.assertEqual(counts["unique_osm_name_without_external_coordinates_review"],3)
        self.assertEqual(matched[0]["suggestedCandidateId"],"candidate:1")
        self.assertTrue(matched[0]["osmDerivedLocationProposal"]["notExternalGps"])
        self.assertTrue(matched[0]["osmDerivedLocationProposal"]["notVerifiedSameAs"])
        self.assertIsNone(matched[0]["externalPoint"])

    def test_fail_on_duplicate_external_id(self):
        e=ext("c1","Name",45.3,11.5)
        src={"schema":"cimabecco.external-crag-location-inventory.g0.v1",
             "licenseStatus":"not_verified_no_publication",
             "canonicalSitesCreated":0,"seoIndexable":False,
             "siteRecords":[e,e],"sourceAudit":{}}
        first={"siteCandidates":[candidate("c","Name",45.3,11.5)],
               "summary":{"cragInputsToClustering":1,
                          "sourceCountByKind":{"crag":1}}}
        second={"quality":{"canonicalSitesCreated":0},
                "siteMergeReviewProposals":[]}
        with self.assertRaises(ValueError):
            crosswalk(src,first,second)


if __name__=="__main__":
    unittest.main()
