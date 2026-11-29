"""Regression of national source ledger: no duplicate ferratas or false routing."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import reconcile_ferrata_national_sources_g0_v1 as a

def fixture():
    def osm(kind,i,name=None,members=None,line=False):
        return {"id":f"osm:{kind}:{i}","osmType":kind,"osmId":i,
                "nameOriginal":name,
                "sourceUrl":f"https://www.openstreetmap.org/{kind}/{i}",
                "sourceLocation":{"lat":46.52,"lng":11.7,
                                  "role":"osm_source_reference_not_technical_entrance"},
                "originalGradeValue":"3" if name else None,
                "originalGradeSystem":"OSM:via_ferrata_scale" if name else None,
                "sourceLinePresent":line,"sourceMemberIds":members or [],
                "sourceParentRelationCandidates":[]}
    return {
      "osm":{"recordCount":3,"records":[
          osm("relation",100,"Via ferrata Campione",["osm:way:101","osm:way:999"]),
          osm("way",101,"Via ferrata Campione",line=True),osm("node",102)]},
      "vieferrate":{"records":[
          {"sourceId":"vieferrate:article:a","sourceNameOriginal":"Campione",
           "sourceGroupOriginal":"Massiccio",
           "sourceUrl":"https://www.vieferrate.it/pag-relazioni/veneto/test/1-campione.html",
           "sourceArticleDetailStatus":"validated_same_page"},
          {"sourceId":"vieferrate:article:b","sourceNameOriginal":"Sentiero storico",
           "sourceUrl":"https://www.vieferrate.it/pag-relazioni/abruzzo/test/2-sentiero.html",
           "sourceArticleDetailStatus":"unavailable_source_detail"}]},
      "veneto_legal":{"historical2016":{"rows":[
          {"sourceRegistryId":"veneto:2016:via_ferrata:01",
           "nameOriginal":"Campione","mountainGroupOriginal":"Massiccio",
           "municipalityOriginal":"Comune Campione",
           "sourceUrl":"https://www.regione.veneto.it/ferrate.pdf"}]},
          "amendments2022":{"legalDocumentDate":"2022-07-25","rows":[
          {"sourceEventId":"veneto:2022:amendment:01",
           "nameOriginal":"Ra Gusela","operation":"reclassified_to_equipped_trail",
           "sourceUrl":"https://bur.regione.veneto.it/atto"}]}},
      "veneto_equipped":{"source":{"providedDocumentUrl":"https://drive.google.com/file/d/example"},
          "records":[{"sourceRegistryId":"veneto:2016:equipped_trail:01",
                      "nameOriginal":"Astaldi","mountainGroupOriginal":"Tofane"}]},
      "cortina":{"sourceArticles":[
          {"sourceId":"cortina:article:via-ferrata-campione",
           "sourceName":"Via ferrata Campione",
           "sourceUrl":"https://cortina.dolomiti.org/it/vie-ferrate/via-ferrata-campione/",
           "triage":"named_ferrata_tour_g0"},
          {"sourceId":"cortina:article:sentiero-attrezzato-astaldi",
           "sourceName":"Sentiero attrezzato Astaldi",
           "sourceUrl":"https://cortina.dolomiti.org/it/vie-ferrate/sentiero-attrezzato-astaldi/",
           "triage":"equipped_trail_g0"}]},
      "published":{"isPublished":True,"entities":[{
          "id":"cb-ferrata-0001","name":"Via ferrata Campione","slug":"campione",
          "geo":{"point":{"lat":46.53,"lng":11.7,
                           "role":"official_route_reference_not_ferrata_entry"}},
          "sources":[{"id":"official:campione","url":"https://official.example/campione"}],
          "technicalDifficulty":{"originalValue":"B/C"}}]}}
class NationalCrosswalkTests(unittest.TestCase):
    def setUp(self):
        self.data=fixture()
        self.r=a.build(self.data,checked_at="2026-11-29T14:30:00Z",legal_pairs=False)
    def test_no_source_lost_and_no_promotion(self):
        r=self.r
        self.assertEqual(r["counts"]["sourceRowsTotal"],11)
        self.assertEqual(len({x["sourceId"] for x in r["sourceRecords"]}),11)
        self.assertEqual(r["counts"]["existingG2AnchorsPreserved"],1)
        self.assertEqual(r["newG1"],r["newG2"])
        self.assertEqual(r["newG2"],r["sameAsCrossSourceVerified"])
        self.assertEqual(r["sameAsCrossSourceVerified"],0)
        self.assertFalse(r["isPublished"] or r["seoIndexable"] or r["routingAllowed"])
    def test_relation_membership_is_not_ferrata_identity(self):
        edges=self.r["relationMembershipEvidence"]
        self.assertEqual(len(edges),2)
        m=next(e for e in edges if e["memberSourceId"]=="osm:way:101")
        missing=next(e for e in edges if e["memberSourceId"]=="osm:way:999")
        self.assertTrue(m["memberPresentInNationalSource"])
        self.assertTrue(m["memberIsTaggedTechnicalWay"])
        self.assertFalse(m["samePhysicalFerrataVerified"])
        self.assertFalse(m["routingAllowed"])
        self.assertFalse(missing["memberPresentInNationalSource"])
    def test_name_match_cannot_merge_ferratas(self):
        pairs=self.r["candidatePairs"]
        self.assertTrue(any({x["leftSourceId"],x["rightSourceId"]}=={
          "vieferrate:article:a","cortina:article:via-ferrata-campione"}
          for x in pairs))
        self.assertTrue(any("atlas:cb-ferrata-0001" in
          (x["leftSourceId"],x["rightSourceId"]) for x in pairs))
        self.assertTrue(all(x["identityDecision"]=="candidate_review_only"
          and not x["sameAsAtlasVerified"] and not x["routingAllowed"] for x in pairs))
    def test_region_conflict_blocks_name_only_match(self):
        d=deepcopy(self.data)
        d["vieferrate"]["records"][1]["sourceNameOriginal"]="Campione"
        r=a.build(d,legal_pairs=False)
        forbidden={"vieferrate:article:b","cortina:article:via-ferrata-campione"}
        self.assertFalse(any({x["leftSourceId"],x["rightSourceId"]}==forbidden
                             for x in r["candidatePairs"]))
    def test_2022_is_event_not_operational_status(self):
        rows={x["sourceId"]:x for x in self.r["sourceRecords"]}
        x=rows["veneto:2022:amendment:01"]
        self.assertEqual(x["sourceObjectType"],"legal_amendment_event")
        self.assertEqual(x["sourceFlags"]["operation"],"reclassified_to_equipped_trail")
        self.assertIsNone(x["geo"])
        self.assertFalse(x["sameAsVerified"])
        self.assertEqual(rows["vieferrate:article:b"]["sourceFlags"]["detailStatus"],
                         "unavailable_source_detail")
        self.assertIsNone(rows["vieferrate:article:b"]["geo"])
    def test_duplicate_source_id_fails_closed(self):
        d=deepcopy(self.data)
        d["veneto_equipped"]["records"][0]["sourceRegistryId"]="veneto:2016:via_ferrata:01"
        with self.assertRaisesRegex(ValueError,"duplicate immutable source ID"):
            a.build(d,legal_pairs=False)
    def test_g2_existing_anchor_kept(self):
        x=next(x for x in self.r["sourceRecords"] if x["sourceId"]=="atlas:cb-ferrata-0001")
        self.assertEqual(x["sourceFlags"]["slug"],"campione")
        self.assertEqual(x["originalGrade"],"B/C")
        self.assertEqual(x["geo"]["role"],"official_route_reference_not_ferrata_entry")
    def test_vieferrate_region_from_source_url(self):
        self.assertEqual(a.source_region("https://www.vieferrate.it/pag-relazioni/veneto/x.html"),"veneto")
        self.assertEqual(a.source_region("https://www.vieferrate.it/pag-relazioni/abruzzo/y.html"),"abruzzo")
if __name__=="__main__":
    unittest.main()
