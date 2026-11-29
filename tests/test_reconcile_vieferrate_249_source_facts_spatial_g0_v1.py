"""Exactly 249 VieFerrate documentary IDs, no unverified OSM geographic merger."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import reconcile_vieferrate_249_source_facts_spatial_g0_v1 as x

def fixture():
    key="vieferrate:article:abc"
    component="osm:technical-source-component:101"
    facts={"releaseChannel":x.FACTS,"qualityGate":"G0","isPublished":False,
           "newG1":0,"newG2":0,"records":[{
             "sourceId":key,"sourceNameOriginal":"Via ferrata TEST",
             "sourceUrl":"https://www.vieferrate.it/pag-relazioni/veneto/test.html",
             "sourceGroupOriginal":"Tofane","sourceDetailStatus":"parsed",
             "qualityGate":"G0","sameAsOSMVerified":False,"routingAllowed":False,
             "facts":{"sourceNarrativesCopied":False,"sourceDifficultyOriginal":"media",
                      "sourceDifficultySystem":"vieferrate_historical_descriptive_italian",
                      "sourceDifficultyCandidateLabels":["media"],
                      "fixedFeaturesMentionedHistorically":["chains"],
                      "personalGearMentionedWithAdviceHistorically":["helmet"],
                      "timeMinutesByContext":{"technical_section":60,"whole_tour":180},
                      "heightGainMByContext":{"wholeTourGainM":850,"technicalEquippedPartGainM":160},
                      "explicitSourceCoordinates":None}},
             ]}
    geo={"schema":x.REGION,"qualityGate":"G0","isPublished":False,
         "counts":{"verifiedSameAs":0},
         "documentCandidateRegionalReview":[{"sourceId":key,
             "family":"vieferrate_article","sourceNameOriginal":"Via ferrata TEST",
             "sourceRegionEvidence":"veneto","originalCandidateCount":1,
             "assessedCandidates":[{"sourceComponentId":component,
                                    "regionalReviewAssessment":"administrative_region_consistent"}]}]}
    graph={"schema":x.GRAPH,"qualityGate":"G0","newVerifiedCanonicalSameAs":0,
           "sourcePbfSha256":"a"*64,
           "originalOsmSourceComponents":[{"sourceComponentId":component,
               "bbox":[11.2,46.3,11.4,46.5],
               "sourceWayIds":["osm:way:101"],"wayCount":1,
               "originalNamesWithProvenance":[{"value":"Via ferrata Test",
                  "sourceId":"osm:way:101","nameRole":"physical_way_tagged_name"}],
               "originalOSMGrades":["3"]}]}
    return facts,geo,graph

class VieferrateSourceJoinTests(unittest.TestCase):
    def test_one_name_and_region_candidate_is_not_canonical_sameas(self):
        f,g,h=fixture()
        data=x.make(f,g,h,strict=False)
        self.assertEqual(data["counts"]["sourceDocumentsPreserved"],1)
        row=data["records"][0]
        self.assertEqual(row["identityStatus"],
                         "one_geographically_compatible_osm_component_unverified")
        self.assertFalse(row["sameAsOSMVerified"])
        self.assertFalse(row["sameAsCanonicalAtlasFerrataVerified"])
        self.assertIsNone(row["sourceCoordinateAsExplicitlyReported"])
        self.assertEqual(row["sourceDurationMinByContext"]["technical_section"],60)
        self.assertEqual(row["sourceDifficultyOriginal"],"media")
        self.assertEqual(row["sourceEquipmentFixedHistorical"],["chains"])
        ref=row["candidateComponents"][0]["candidateLocationFromOSM_NotVerifiedSameAs"]
        self.assertAlmostEqual(ref["lat"],46.4)
        self.assertAlmostEqual(ref["lng"],11.3)
        self.assertIn("not_vieferrate_coordinate",ref["role"])
        self.assertFalse(ref["routingAllowed"])

    def test_explicit_source_coord_separate_from_osm_bbox_center(self):
        f,g,h=fixture()
        f["records"][0]["facts"]["explicitSourceCoordinates"]={
           "lat":46.31,"lng":11.35,"role":"source_coordinate_unclassified_not_technical_entry"}
        d=x.make(f,g,h,strict=False)
        record=d["records"][0]
        self.assertEqual(record["sourceCoordinateAsExplicitlyReported"]["lat"],46.31)
        self.assertNotEqual(record["candidateComponents"][0]
                            ["candidateLocationFromOSM_NotVerifiedSameAs"]["lat"],46.31)
        self.assertFalse(record["sourcePositionVerified"])

    def test_unmatched_document_retained(self):
        f,g,h=fixture()
        g["documentCandidateRegionalReview"][0]["assessedCandidates"]=[]
        g["documentCandidateRegionalReview"][0]["originalCandidateCount"]=0
        d=x.make(f,g,h,strict=False)
        self.assertEqual(d["records"][0]["identityStatus"],
                         "source_document_without_osm_candidate")
        self.assertEqual(d["counts"]["documentsWithoutOSMCandidate"],1)

    def test_region_disjoint_candidate_retained_not_selected(self):
        f,g,h=fixture()
        g["documentCandidateRegionalReview"][0]["assessedCandidates"][0][
          "regionalReviewAssessment"]="administrative_region_disjoint_review"
        d=x.make(f,g,h,strict=False)
        self.assertEqual(d["records"][0]["identityStatus"],
                         "source_name_matches_only_geographically_disjoint_osm_components")
        self.assertEqual(d["counts"]["documentsWithOnlyGeographicallyDisjointCandidates"],1)

    def test_unverified_grade_in_osm_does_not_replace_original_grade(self):
        f,g,h=fixture()
        f["records"][0]["facts"]["sourceDifficultyOriginal"]=None
        f["records"][0]["facts"]["sourceDifficultySystem"]=None
        d=x.make(f,g,h,strict=False)
        self.assertIsNone(d["records"][0]["sourceDifficultyOriginal"])
        self.assertEqual(d["records"][0]["candidateComponents"][0]["originalOSMGrades"],["3"])

    def test_strict_249_cardinality_and_invalid_foreign_id(self):
        f,g,h=fixture()
        with self.assertRaisesRegex(ValueError,"Incomplete original 249"):
            x.make(f,g,h,strict=True)
        bad=deepcopy(g)
        bad["documentCandidateRegionalReview"][0]["sourceId"]="vieferrate:article:other"
        with self.assertRaisesRegex(ValueError,"missing original regional"):
            x.make(f,bad,h,strict=False)

    def test_duplicate_or_missing_osm_component_is_failure(self):
        f,g,h=fixture()
        broken=deepcopy(h)
        broken["originalOsmSourceComponents"].append(deepcopy(broken["originalOsmSourceComponents"][0]))
        with self.assertRaisesRegex(ValueError,"Duplicated OSM"):
            x.make(f,g,broken,strict=False)
        broken=deepcopy(h);broken["originalOsmSourceComponents"]=[]
        with self.assertRaisesRegex(ValueError,"Lost original OSM"):
            x.make(f,g,broken,strict=False)

    def test_unsafe_publish_flags_rejected(self):
        f,g,h=fixture();f["records"][0]["sameAsOSMVerified"]=True
        with self.assertRaisesRegex(ValueError,"Attempt to publish"):
            x.make(f,g,h,strict=False)
        f,g,h=fixture();h["newVerifiedCanonicalSameAs"]=1
        with self.assertRaisesRegex(ValueError,"Unexpected OSM"):
            x.make(f,g,h,strict=False)


if __name__=="__main__":
    unittest.main()
