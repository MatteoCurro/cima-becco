"""Ferrata Geofabrik topology × documentary archive: no false ferrata identity."""
from copy import deepcopy
import sys
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import reconcile_ferrata_component_document_graph_g0_v1 as f


def fixture():
    def way(i, name, comp, bbox, grade=None):
        return {"osmId": i, "sourceId": f"osm:way:{i}",
                "nameOriginal": name, "sourceComponentId": comp,
                "originalGrade": grade, "bbox": bbox,
                "sourceMapped2dLengthM": 130.2}
    component_a = "osm:technical-source-component:101"
    component_b = "osm:technical-source-component:103"
    ways = [
        way(101, "Ferrata Campione", component_a, [11.7, 46.5, 11.701, 46.501], "2"),
        way(102, "Campione alto", component_a, [11.701, 46.501, 11.702, 46.502], "3"),
        way(103, "Ferrata Campione", component_b, [12.1, 46.8, 12.101, 46.801], "4"),
    ]
    r1 = {
        "sourceId": "osm:relation:500", "osmId": 500,
        "nameOriginal": "Via ferrata Sasso Campione",
        "declaresFerrataRoute": True,
        "sourceComponentIds": [component_a],
        "physicalFerrataWayOsmIds": [101, 102],
        "ordinaryOrUnclassifiedWayOsmIds": [200],
        "nestedRelationOsmIds": [],
        "originalMembership": [
            {"ordinal":0,"sourceId":"osm:way:101","originalRole":"forward","indexed":True,"sourceCategory":"ferrata_physical_candidate"},
            {"ordinal":1,"sourceId":"osm:way:102","originalRole":"","indexed":True,"sourceCategory":"ferrata_physical_candidate"},
            {"ordinal":2,"sourceId":"osm:way:200","originalRole":"","indexed":True,"sourceCategory":"trail_physical_candidate"},
            {"ordinal":3,"sourceId":"osm:node:90000","originalRole":"","indexed":False,"sourceCategory":None},
        ],
    }
    r2 = {
        "sourceId": "osm:relation:501", "osmId": 501,
        "nameOriginal": "Ferrata Fantasma",
        "declaresFerrataRoute": False,
        "sourceComponentIds": [component_b],
        "physicalFerrataWayOsmIds": [103],
        "ordinaryOrUnclassifiedWayOsmIds": [300],
        "nestedRelationOsmIds": [900],
        "originalMembership": [
            {"ordinal":0,"sourceId":"osm:way:103","originalRole":"","indexed":True,"sourceCategory":"ferrata_physical_candidate"},
            {"ordinal":1,"sourceId":"osm:way:300","originalRole":"","indexed":True,"sourceCategory":"trail_physical_candidate"},
            {"ordinal":2,"sourceId":"osm:relation:900","originalRole":"","indexed":False,"sourceCategory":None},
        ],
    }
    topo = {
        "schema": f.TOPOLOGY_SCHEMA, "qualityGate": "G0", "isPublished": False,
        "routingAllowed": False, "canonicalFerrataSameAsVerified": 0,
        "sourcePbfSha256": "a"*64,
        "counts": {"physicalWayCandidates": 3,
                   "sourceOnlyTechnicalWayComponents": 2,
                   "allRelevantSourceRelations": 2},
        "physicalSourceWays": ways,
        "exactNodeSourceComponents": [
            {"sourceComponentId": component_a, "wayOsmIds": [101,102], "wayCount": 2},
            {"sourceComponentId": component_b, "wayOsmIds": [103], "wayCount": 1},
        ],
        "ferrataRelatedSourceRelations": [r1,r2],
    }
    def doc(sid, family, name, **kwargs):
        return {"sourceId":sid, "family":family,
                "nameOriginal":name, "sourceUrl":"https://source.example/"+sid,
                "geo":kwargs.get("geo"),
                "regionEvidence":kwargs.get("regionEvidence"),
                "groupOriginal":kwargs.get("groupOriginal")}
    records = [
        doc("vieferrate:article:campione","vieferrate_article","Via ferrata Campione",
            regionEvidence="veneto"),
        doc("vieferrate:article:sasso","vieferrate_article","Via ferrata Sasso Campione"),
        doc("vieferrate:article:fantasma","vieferrate_article","Ferrata Fantasma"),
        doc("veneto:2016:via_ferrata:01","veneto_ferrata_2016","Campione"),
        doc("atlas:cb-ferrata-0001","atlas_g2_anchor","Via ferrata Campione",
            geo={"lat":46.5,"lng":11.7,"role":"official_route_reference_not_entry"}),
        doc("cortina:article:ignoto","cortina_article","Un nome che non esiste"),
    ]
    pairs = [
        {"leftSourceId":"vieferrate:article:campione",
         "rightSourceId":"osm:way:101",
         "evidence":["shared_name_source_only"],
         "sharedDistinctiveTokens":["campione"]},
        {"leftSourceId":"vieferrate:article:sasso",
         "rightSourceId":"osm:relation:500",
         "evidence":["source_name_only"],
         "sharedDistinctiveTokens":["sasso","campione"]},
        {"leftSourceId":"vieferrate:article:fantasma",
         "rightSourceId":"osm:relation:501",
         "evidence":["source_name_only"],
         "sharedDistinctiveTokens":["fantasma"]},
        {"leftSourceId":"vieferrate:article:campione",
         "rightSourceId":"atlas:cb-ferrata-0001",
         "evidence":["documentary_name_only"],
         "sharedDistinctiveTokens":["campione"]},
    ]
    for wayrow in ways:
        records.append(doc(wayrow["sourceId"],"osm_way",wayrow["nameOriginal"]))
    for rel in (r1,r2):
        records.append(doc(rel["sourceId"],"osm_relation",rel["nameOriginal"]))
    review = {
        "releaseChannel":f.REVIEW_CHANNEL,
        "qualityGate":"G0", "isPublished":False,
        "sameAsCrossSourceVerified":0,
        "sourceRecords":records, "candidatePairs":pairs,
        "sourceDigestsSha256": {"test":"b"*64},
        "counts":{"sourceRowsTotal":len(records), "reviewCandidatePairs":len(pairs)},
    }
    return topo, review


class ComponentDocumentCrosswalkTests(unittest.TestCase):
    def setUp(self):
        self.topology, self.review = fixture()
        self.output = f.build(self.topology, self.review, strict=False)

    def docs(self):
        return {r["sourceId"]:r for r in self.output["crossSourceDocumentaryCandidates"]}

    def test_all_source_components_preserved_without_canonical_promotion(self):
        graph = self.output
        self.assertEqual(graph["counts"]["physicalSourceWayCount"],3)
        self.assertEqual(graph["counts"]["exactSourceComponentCount"],2)
        self.assertEqual(graph["counts"]["sourceDocumentCount"],6)
        self.assertEqual(graph["counts"]["documentaryOriginalCandidatePairsPreserved"],4)
        self.assertEqual(len(graph["originalNationalCandidatePairs"]),4)
        self.assertEqual(graph["newG1"],graph["newG2"])
        self.assertEqual(graph["newG2"],graph["newVerifiedCanonicalSameAs"])
        self.assertEqual(graph["newVerifiedCanonicalSameAs"],0)
        self.assertFalse(graph["isPublished"] or graph["seoIndexable"] or graph["routingAllowed"])

    def test_exact_source_relations_are_typed_and_not_sameas(self):
        edges=self.output["exactOsmSourceEdges"]
        self.assertEqual(len(edges),10)
        self.assertEqual(self.output["counts"]["originalRelationMemberEdgesRetained"],7)
        self.assertTrue(any(e["from"]=="osm:relation:500" and e["to"]=="osm:way:101"
                            and e["originalMemberRole"]=="forward"
                            and e["originalMemberOrdinal"]==0 for e in edges))
        self.assertTrue(any(e["to"]=="osm:node:90000"
                            and e["kind"]=="osm_node_member_of_relation_source_only"
                            and e["originalMemberIndexed"] is False for e in edges))
        self.assertTrue(any(e["from"]=="osm:relation:500"
                            and e["to"]=="osm:way:200"
                            and e["kind"]=="osm_relation_non_technical_or_unclassified_member"
                            for e in edges))
        self.assertTrue(any(e["from"]=="osm:relation:501"
                            and e["to"]=="osm:relation:900"
                            and e["kind"]=="osm_nested_relation_member" for e in edges))
        self.assertTrue(all(not e["samePhysicalFerrataVerified"] for e in edges))
        self.assertTrue(all(not c["physicalFerrataIdentityVerified"]
                            for c in self.output["originalOsmSourceComponents"]))

    def test_two_physical_components_same_name_are_not_one_ferrata(self):
        cand=self.docs()["vieferrate:article:campione"]
        self.assertEqual(cand["candidateComponentCount"],2)
        self.assertEqual(cand["sourceDocumentStatus"],
                         "ambiguous_multiple_physical_component_candidates")
        self.assertTrue(all(not x["sameFerrataVerified"]
                            for x in cand["candidatePhysicalComponents"]))
        self.assertEqual({x["sourceComponentId"] for x in cand["candidatePhysicalComponents"]},
           {"osm:technical-source-component:101","osm:technical-source-component:103"})

    def test_ferrata_relation_alias_propagated_only_when_one_component(self):
        c=next(c for c in self.output["originalOsmSourceComponents"]
               if c["sourceComponentId"]=="osm:technical-source-component:101")
        self.assertIn("single_component_declared_ferrata_relation_name",
                      [x["nameRole"] for x in c["originalNamesWithProvenance"]])
        docs=self.docs()
        self.assertGreater(docs["vieferrate:article:sasso"]["candidateComponentCount"],0)
        self.assertEqual(docs["vieferrate:article:sasso"]["candidatePhysicalComponents"][0]
                         ["sourceComponentId"],"osm:technical-source-component:101")

    def test_hiking_route_name_does_not_become_a_ferrata_alias(self):
        c=next(c for c in self.output["originalOsmSourceComponents"]
               if c["sourceComponentId"]=="osm:technical-source-component:103")
        self.assertNotIn("Ferrata Fantasma",
                         [x["value"] for x in c["originalNamesWithProvenance"]])
        self.assertEqual(self.docs()["vieferrate:article:fantasma"]["candidateComponentCount"],0)

    def test_source_tour_reference_is_not_ferrata_entry(self):
        d=self.docs()["atlas:cb-ferrata-0001"]
        self.assertGreaterEqual(d["candidateComponentCount"],1)
        c=d["candidatePhysicalComponents"]
        self.assertTrue(any(x["officialTourReferenceDistanceKm"] is not None for x in c))
        self.assertTrue(all(not x["sameAsAtlasVerified"] for x in c))
        self.assertTrue(all(x["sourceRecordHasGeographicPoint"] for x in [d]))

    def test_original_grade_conflicts_remain_original(self):
        c=next(c for c in self.output["originalOsmSourceComponents"]
               if c["sourceComponentId"]=="osm:technical-source-component:101")
        self.assertEqual(c["originalOSMGrades"],["2","3"])
        self.assertTrue(c["hasMultipleDifferentOSMGrades"])
        self.assertIsNone(c["technicalDevelopmentM"])

    def test_unmatched_document_and_all_original_pairs_retained(self):
        d=self.docs()["cortina:article:ignoto"]
        self.assertEqual(d["sourceDocumentStatus"],
                         "no_document_to_physical_component_evidence")
        self.assertEqual(d["candidatePhysicalComponents"],[])
        self.assertEqual(len(self.output["originalNationalCandidatePairs"]),4)

    def test_invalid_or_overlapping_way_partition_fails(self):
        bad=deepcopy(self.topology)
        bad["exactNodeSourceComponents"][1]["wayOsmIds"]=[101,103]
        with self.assertRaisesRegex(ValueError,"partition physical ways"):
            f.build(bad,self.review,strict=False)

    def test_altered_source_snapshot_or_bad_source_pair_fails(self):
        bad=deepcopy(self.topology)
        bad["schema"]="fake-schema"
        with self.assertRaisesRegex(ValueError,"Unexpected original Geofabrik"):
            f.build(bad,self.review,strict=False)
        bad=deepcopy(self.review)
        bad["candidatePairs"][0]["rightSourceId"]="osm:way:999"
        with self.assertRaisesRegex(ValueError,"Bad source pair"):
            f.build(self.topology,bad,strict=False)


if __name__=="__main__":
    unittest.main()
