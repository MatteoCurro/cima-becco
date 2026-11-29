"""ISTAT 2026 spatial source review: true region geometry, never sameAs ferrata."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from zipfile import ZipFile

import shapefile
from pyproj import CRS
from shapely.geometry import box
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import reconcile_ferrata_istat_2026_regions_g0_v1 as f

def fixture():
    polys={
      "veneto":box(10,45,12,47),
      "friuli-venezia-giulia":box(12,45,14,47),
    }
    def feature(n,coords):
        return {"type":"Feature",
            "properties":{"sourceId":f"osm:way:{n}","sourceOnly":True,
                          "routingAllowed":False},
            "geometry":{"type":"LineString","coordinates":coords}}
    geo={"type":"FeatureCollection","features":[
        feature(101,[[10.1,46.1],[10.2,46.2]]),
        feature(102,[[12.1,46.1],[12.2,46.2]]),
        feature(103,[[11.9,46.1],[12.1,46.1]]),
    ]}
    comps=[{"sourceComponentId":f"osm:technical-source-component:{n}",
            "sourceWayIds":[f"osm:way:{n}"]} for n in (101,102,103)]
    def candid(n):
        return {"sourceComponentId":f"osm:technical-source-component:{n}",
                "rankForTriageOnly":50}
    docs=[
      {"sourceId":"vieferrate:article:veneto","family":"vieferrate_article",
       "nameOriginal":"Ferrata omonima",
       "sourceUrl":"https://www.vieferrate.it/pag-relazioni/veneto/a.html",
       "sourceRegionEvidence":"veneto",
       "candidateComponentCount":3,"candidatePhysicalComponents":[candid(101),candid(102),candid(103)]},
      {"sourceId":"vieferrate:article:friuli","family":"vieferrate_article",
       "nameOriginal":"Ferrata omonima",
       "sourceUrl":"https://www.vieferrate.it/pag-relazioni/friuli/b.html",
       "sourceRegionEvidence":"friuli",
       "candidateComponentCount":1,"candidatePhysicalComponents":[candid(102)]},
      {"sourceId":"unknown:article:1","family":"other",
       "nameOriginal":"Ferrata senza regione",
       "sourceUrl":"https://example.org/document.html",
       "sourceRegionEvidence":None,
       "candidateComponentCount":1,"candidatePhysicalComponents":[candid(103)]},
      {"sourceId":"veneto:2016:via_ferrata:01","family":"veneto_ferrata_2016",
       "nameOriginal":"Un caso diverso",
       "sourceUrl":"https://regione.veneto.it/file.pdf",
       "sourceRegionEvidence":None,
       "candidateComponentCount":1,"candidatePhysicalComponents":[candid(102)]},
    ]
    graph={"schema":f.GRAPH_SCHEMA,"qualityGate":"G0",
           "newG1":0,"newG2":0,"newVerifiedCanonicalSameAs":0,
           "isPublished":False,"sourcePbfSha256":"a"*64,
           "counts":{"sourceDocumentCount":len(docs)},
           "originalOsmSourceComponents":comps,
           "crossSourceDocumentaryCandidates":docs}
    return polys,geo,graph

class IstatFerrataReviewTests(unittest.TestCase):
    def setUp(self):
        self.polys,self.geo,self.graph=fixture()
        self.result=f.analyze(self.graph,self.geo,self.polys,
                              {"sourceUrl":f.ISTAT_URL,"sourceSha256":"b"*64},strict=False)
    def test_region_from_actual_lines_not_source_start(self):
        comps={x["sourceComponentId"]:x for x in self.result["sourcePhysicalComponentRegions"]}
        self.assertEqual(comps["osm:technical-source-component:101"]["sourceRegionCodes"],["veneto"])
        self.assertEqual(comps["osm:technical-source-component:102"]["sourceRegionCodes"],
                         ["friuli-venezia-giulia"])
        self.assertEqual(comps["osm:technical-source-component:103"]["sourceRegionCodes"],
                         ["friuli-venezia-giulia","veneto"])
        self.assertEqual(self.result["counts"]["sourceWaysCrossingRegions"],1)
    def test_disjoint_name_candidate_kept_but_explicitly_flagged(self):
        doc=self.result["documentCandidateRegionalReview"][0]
        statuses={x["sourceComponentId"]:x["regionalReviewAssessment"]
                  for x in doc["assessedCandidates"]}
        self.assertEqual(statuses["osm:technical-source-component:102"],
                         "administrative_region_disjoint_review")
        self.assertEqual(statuses["osm:technical-source-component:101"],
                         "administrative_region_consistent")
        self.assertEqual(statuses["osm:technical-source-component:103"],
                         "administrative_region_consistent")
        self.assertTrue(doc["allCandidatesPreserved"])
        self.assertEqual(doc["originalCandidateCount"],3)
        self.assertEqual(doc["consistentRegionCandidateCount"],2)
        self.assertEqual(doc["regionalReviewPriority"],
                         "multiple_geographically_compatible_candidates_review")
    def test_friuli_url_and_veneto_legal_are_distinct_origins(self):
        friuli=self.result["documentCandidateRegionalReview"][1]
        veneto=self.result["documentCandidateRegionalReview"][3]
        self.assertEqual(friuli["sourceRegionEvidence"],"friuli-venezia-giulia")
        self.assertEqual(veneto["sourceRegionEvidence"],"veneto")
        self.assertEqual(friuli["assessedCandidates"][0]["regionalReviewAssessment"],
                         "administrative_region_consistent")
        self.assertEqual(veneto["assessedCandidates"][0]["regionalReviewAssessment"],
                         "administrative_region_disjoint_review")
    def test_unknown_region_does_not_become_false_negative(self):
        doc=self.result["documentCandidateRegionalReview"][2]
        self.assertIsNone(doc["sourceRegionEvidence"])
        self.assertEqual(doc["assessedCandidates"][0]["regionalReviewAssessment"],
                         "regional_evidence_unknown")
    def test_no_sameas_or_publish_promotion(self):
        self.assertFalse(self.result["isPublished"] or self.result["routingAllowed"]
                         or self.result["seoIndexable"])
        self.assertEqual(self.result["counts"]["newG1"],0)
        self.assertEqual(self.result["counts"]["newG2"],0)
        self.assertEqual(self.result["counts"]["verifiedSameAs"],0)
        self.assertTrue(all(not item["physicalIdentityVerified"]
                            for x in self.result["documentCandidateRegionalReview"]
                            for item in x["assessedCandidates"]))
    def test_reject_missing_geometry_even_when_source_doc_exists(self):
        d=deepcopy(self.geo)
        d["features"].pop()
        with self.assertRaisesRegex(ValueError,"Missing OSM source geometry"):
            f.analyze(self.graph,d,self.polys,{},strict=False)
    def test_reject_duplicate_way_and_bad_release(self):
        d=deepcopy(self.geo);d["features"].append(deepcopy(d["features"][0]))
        with self.assertRaisesRegex(ValueError,"Duplicate OSM way"):
            f.analyze(self.graph,d,self.polys,{},strict=False)
        bad=deepcopy(self.graph);bad["newVerifiedCanonicalSameAs"]=1
        with self.assertRaisesRegex(ValueError,"Unverified or publishable"):
            f.analyze(bad,self.geo,self.polys,{},strict=False)
    def test_unique_region_compatible_candidate_is_still_only_review(self):
        d=deepcopy(self.graph)
        d["crossSourceDocumentaryCandidates"][0]["candidatePhysicalComponents"].pop()
        d["crossSourceDocumentaryCandidates"][0]["candidateComponentCount"]=2
        out=f.analyze(d,self.geo,self.polys,{},strict=False)
        veneto=out["documentCandidateRegionalReview"][0]
        self.assertEqual(veneto["consistentRegionCandidateCount"],1)
        self.assertEqual(veneto["regionalReviewPriority"],
                         "single_geographically_compatible_source_candidate_not_verified")
        self.assertFalse(veneto["identitySameAsVerified"])
        self.assertEqual(out["counts"]["ambiguousDocumentsWithSingleRegionConsistentCandidate"],1)

    def test_istat_2026_regional_shapefile_zip_with_wgs84_crs(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            base=root/"Reg01012026_g_WGS84"
            with shapefile.Writer(str(base),shapeType=shapefile.POLYGON) as writer:
                writer.field("COD_REG","N",size=3,decimal=0)
                writer.field("DEN_REG","C",size=30)
                writer.poly([[(10,45),(10,47),(12,47),(12,45),(10,45)]])
                writer.record(5,"Veneto")
            (root/"Reg01012026_g_WGS84.prj").write_text(CRS.from_epsg(4326).to_wkt())
            path=root/"ISTAT2026.zip"
            with ZipFile(path,"w") as archive:
                for ext in (".shp",".dbf",".shx",".prj"):
                    archive.write(str(base)+ext,arcname="Limiti01012026_g/Reg01012026_g/Reg01012026_g_WGS84"+ext)
            polys,meta=f.load_istat_2026(path,require_national=False)
            self.assertEqual(set(polys),{"veneto"})
            self.assertEqual(meta["referenceDate"],"2026-01-01")
            self.assertEqual(meta["polygonCount"],1)
            self.assertTrue(polys["veneto"].covers(box(10.2,45.2,10.3,45.3)))
if __name__=="__main__":unittest.main()
