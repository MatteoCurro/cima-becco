import copy
import unittest
from scripts.combine_curated_climbing_batch_v1 import combine, approved_shape, load_stages

SITE="cragguide:/crags/example"
SECTOR=SITE+"/sector"
ROUTE="cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8"

def site():
    return {"id":SITE,"kind":"site","name":"Esempio falesia",
            "parentId":None,"sourceProvider":"cragguide",
            "sourceUrl":"https://crag.guide/crags/example","sourceOnly":False,
            "point":{"lat":45.5,"lon":11.5,"method":"source_site_coordinates",
                     "role":"source_reported_position"}}

def sector():
    return {"id":SECTOR,"kind":"sector","name":"Parete est",
            "parentId":SITE,"sourceProvider":"cragguide",
            "sourceUrl":"https://crag.guide/crags/example/sector","sourceOnly":False,
            "point":{"lat":45.5,"lon":11.5,"method":"source_parent_site_reference",
                     "role":"site_reference_not_sector","coordinateSourceKey":SITE}}

def route():
    return {"id":ROUTE,"kind":"route","name":"Spigolo nord",
            "parentId":SECTOR,"sourceProvider":"cragguide",
            "sourceUrl":"https://crag.guide/crags/example/sector","sourceOnly":False,
            "gradeReported":None,"gradeSystemReported":None}

def previous():
    return {"schema":"cimabecco.climbing-curated-public.v1","publicationEnabled":True,
            "qualityGate":"G1","seoIndexable":False,"records":[site()],
            "generatedAt":"2026-11-30T05:00:00Z","heldForPrivateReviewCount":0}

class TestCuratedBatch(unittest.TestCase):
    def test_incremental_records_and_missing_grade_are_safe(self):
        original=previous()
        src=[sector(),route()]
        p=copy.deepcopy(original)
        output,audit=combine(original,src,{"review":7}, "source-sha")
        self.assertEqual(original,p)
        self.assertEqual(audit["added"],2)
        self.assertEqual(output["counts"],{"route":1,"sector":1,"site":1})
        self.assertIsNone(output["records"][2]["gradeReported"])
        self.assertEqual(output["heldForPrivateReviewCount"],7)
        self.assertFalse(output["seoIndexable"])
        self.assertFalse(audit["publicationExecuted"])
    def test_duplicate_key_across_shards_stays_out(self):
        output,audit=combine(previous(),[sector(),copy.deepcopy(sector()),route()],{"review":0},"sha")
        self.assertEqual(audit["globalCollisionObservations"],2)
        self.assertEqual(audit["removedForMissingParentOrReference"],1)
        self.assertEqual(audit["added"],0)
        self.assertEqual(len(output["records"]),1)
    def test_differing_existing_record_not_silently_overwritten(self):
        fake=site()
        fake["name"]="Different name"
        output,audit=combine(previous(),[fake],{"review":0},"sha")
        self.assertEqual(audit["added"],0)
        self.assertEqual(output["records"][0]["name"],"Esempio falesia")
        self.assertEqual(audit["globalCollisionObservations"],1)
    def test_broken_sector_gps_reference_rejected(self):
        fake=sector()
        fake["point"]["lat"]=44.2
        output,audit=combine(previous(),[fake,route()],{"review":0},"sha")
        self.assertEqual(audit["removedForMissingParentOrReference"],2)
        self.assertEqual(audit["added"],0)
        self.assertEqual(len(output["records"]),1)
    def test_no_sensitive_private_fields_cross_gate(self):
        row=site()
        row["reviewReasons"]=["keep private"]
        self.assertFalse(approved_shape(row))
        row=route()
        row["point"]={"lat":45.5,"lon":11.5}
        self.assertFalse(approved_shape(row))
    def test_unverified_parent_not_promoted(self):
        output,audit=combine(previous(),[route()],{"review":0},"sha")
        self.assertEqual(audit["added"],0)
        self.assertEqual(audit["removedForMissingParentOrReference"],1)

if __name__=="__main__":
    unittest.main()
