"""G1 technical facts may enrich canonical records but NEVER determine identity."""
import copy
import unittest
from scripts.enrich_climbing_facts_g1_v1 import (
    enrich, numeric, rock, verified_links,
)

SITE="cragguide:/crags/rocca-pendice"
SECTOR=SITE+"/dinamiche"
ROUTE="cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8"
SOURCE="https://crag.guide/crags/rocca-pendice/dinamiche"

def rows():
    return [
        {"id":SITE,"kind":"site","name":"Rocca Pendice","parentId":None,
         "sourceProvider":"cragguide","sourceUrl":"https://crag.guide/crags/rocca-pendice","sourceOnly":False},
        {"id":SECTOR,"kind":"sector","name":"Dinamiche","parentId":SITE,
         "sourceProvider":"cragguide","sourceUrl":SOURCE,"sourceOnly":False},
        {"id":ROUTE,"kind":"route","name":"Dinosauri","parentId":SECTOR,
         "sourceProvider":"cragguide","sourceUrl":SOURCE,"sourceOnly":False,
         "gradeReported":"5b"},
    ]

def manifest():
    return {"schema":"cimabecco.climbing-curated-public.v1","qualityGate":"G1",
            "seoIndexable":False,"publicationEnabled":True,
            "counts":{"site":1,"sector":1,"route":1},
            "records":rows()}

def source():
    return {"schema":"cimabecco.cragguide-recursive-source-snapshot.g0.v1",
            "records":{ROUTE:{"sourceKey":ROUTE,"kind":"route","name":"Dinosauri",
                "parentSourceKey":SECTOR,"sourceUrl":SOURCE,
                "identityConfirmed":True,"sourceRouteIdentityConfirmed":True,
                "sourceRouteUuid":"992f347a-c640-4b8c-ba8e-2506eb1778c8",
                "lengthReportedM":27,"boltsCountReported":8}}}

def geology():
    return {"schema":"cimabecco.climbing-verified-geology-facts.v1",
        "siteFacts":[{"canonicalSiteId":SITE,"name":"Rocca Pendice",
          "rockType":"trachite","scope":"site","evidenceStatus":"reviewed",
          "sources":[
            {"sourceProvider":"local_guide",
             "sourceUrl":"https://www.collieuganei.it/parchi-aree-naturalistiche/rocca-pendice/"},
            {"sourceProvider":"falesia_it","sourceUrl":"https://www.falesia.it/crag/213/amm_wiki.php"}
          ]}]}

def crosswalk():
    return {"schema":"cimabecco.climbing-verified-identity-crosswalk.v1","links":[]}

class TestClimbingFacts(unittest.TestCase):
    def test_exact_uuid_length_bolts_and_geology_and_credits(self):
        base=manifest()
        before=copy.deepcopy(base)
        out,audit=enrich(base,source(),geology(),crosswalk())
        self.assertEqual(base,before)
        self.assertEqual(len(out["records"]),3)
        route=out["records"][-1]
        self.assertEqual(route["lengthReportedM"],27)
        self.assertEqual(route["boltsCountReported"],8)
        self.assertEqual(route["factProvenance"]["lengthReportedM"]["sourceEntityId"],ROUTE)
        self.assertEqual(out["records"][0]["rockTypeReported"],"Trachite")
        self.assertEqual(len(out["records"][0]["factProvenance"]["rockTypeReported"]["corroboratingUrls"]),1)
        self.assertEqual(audit["newCanonicalRoutes"],0)
        self.assertFalse(out["seoIndexable"])
    def test_none_not_zero_for_uncertain_bolts_and_lengths(self):
        source_copy=source()
        r=source_copy["records"][ROUTE]
        r["boltsCountReported"]="yes"
        r["lengthReportedM"]="-1"
        out,_=enrich(manifest(),source_copy,geology(),crosswalk())
        self.assertNotIn("boltsCountReported",out["records"][-1])
        self.assertNotIn("lengthReportedM",out["records"][-1])
    def test_source_mismatch_prevents_all_technical_facts(self):
        src=source()
        src["records"][ROUTE]["parentSourceKey"]=SITE
        out,audit=enrich(manifest(),src,geology(),crosswalk())
        self.assertNotIn("lengthReportedM",out["records"][-1])
        self.assertEqual(audit["rejectedCragGuideMismatch"],1)
    def test_unapproved_route_never_added(self):
        src=source()
        src["records"]["cragguide:unresolved:/crags/rocca-pendice/dinamiche:row:3"]={
            "sourceKey":"cragguide:unresolved:/crags/rocca-pendice/dinamiche:row:3",
            "kind":"route","name":"Unverified route","lengthReportedM":30}
        out,audit=enrich(manifest(),src,geology(),crosswalk())
        self.assertEqual(audit["approvedRecordsUnchanged"],3)
        self.assertEqual(audit["unapprovedCandidatesPublished"],0)
    def test_explicit_osm_identity_imports_integer_bolts_only(self):
        link={"canonicalId":ROUTE,"externalId":"osm:way:444","provider":"osm",
              "evidenceMethod":"manual_identity_and_parent_review",
              "verified":True,"parentConfirmed":True,
              "sourceUrl":"https://www.openstreetmap.org/way/444"}
        cw=crosswalk();cw["links"].append(link)
        osm={"records":[{"id":"osm:way:444","sourceKind":"route",
              "sourceUrl":link["sourceUrl"],
              "originalSourceTags":{"climbing:bolts":"11",
                                    "climbing:length":"35",
                                    "climbing:pitches":"2"}}]}
        src=source()
        src["records"][ROUTE]["lengthReportedM"]=None
        src["records"][ROUTE]["boltsCountReported"]=None
        out,audit=enrich(manifest(),src,geology(),cw,osm=osm)
        r=out["records"][-1]
        self.assertEqual((r["boltsCountReported"],r["lengthReportedM"],r["pitchesReported"]),(11,35,2))
        self.assertEqual(r["factProvenance"]["boltsCountReported"]["sourceProvider"],"osm")
    def test_unverified_crosswalk_is_fatal(self):
        cw=crosswalk()
        cw["links"].append({"canonicalId":ROUTE,"externalId":"osm:way:444","provider":"osm",
                "evidenceMethod":"name_and_proximity","verified":False,
                "parentConfirmed":False,"sourceUrl":"https://www.openstreetmap.org/way/444"})
        with self.assertRaises(ValueError):
            enrich(manifest(),source(),geology(),cw)
    def test_conflicts_do_not_overwrite_first_source(self):
        cw=crosswalk()
        cw["links"].append({"canonicalId":ROUTE,"externalId":"openbeta:climb:999",
                "provider":"openbeta","evidenceMethod":"manual_identity_and_parent_review",
                "verified":True,"parentConfirmed":True,"sourceUrl":"https://openbeta.io/climbs/999"})
        beta={"records":[{"id":"openbeta:climb:999",
              "sourceUrl":"https://openbeta.io/climbs/999",
              "parentIdentityVerified":False,"lengthM":51,
              "boltsCountReported":12}]}
        out,audit=enrich(manifest(),source(),geology(),cw,openbeta=beta)
        self.assertEqual(out["records"][-1]["lengthReportedM"],27)
        self.assertEqual(out["records"][-1]["boltsCountReported"],8)
        self.assertEqual(audit["conflictingFieldProposals"],2)
    def test_preexisting_field_without_provenance_blocked(self):
        m=manifest()
        m["records"][-1]["lengthReportedM"]=33
        with self.assertRaises(ValueError):
            enrich(m,source(),geology(),crosswalk())
    def test_numeric_tags_are_strict(self):
        self.assertIsNone(numeric("yes",0,200))
        self.assertIsNone(numeric("10-12",0,200))
        self.assertIsNone(numeric(True,0,200))
        self.assertEqual(numeric("0",0,200),0)
        self.assertEqual(rock("limestone"),"Calcare")

if __name__=="__main__":
    unittest.main()
