"""Full historical Veneto 54+8 versus official Cortina 26: all G0, no promotion."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import reconcile_ferrata_veneto_cortina_batch_g0_v1 as a


def inputs():
    return (json.loads(a.VENETO.read_text(encoding="utf-8")),
            json.loads(a.CORTINA.read_text(encoding="utf-8")))


class BatchReconciliationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.veneto, cls.cortina = inputs()
        cls.report = a.reconcile(cls.veneto, cls.cortina)

    def test_every_official_legal_row_reconciled_without_sampling(self):
        r = self.report
        self.assertEqual(r["counts"]["historicalSourceRowsFullyChecked"], 54)
        self.assertEqual(r["counts"]["amendmentEventsFullyChecked"], 8)
        self.assertEqual(r["counts"]["independentCortinaDocumentsCompared"], 26)
        self.assertEqual(r["counts"]["sourceNameComparisons"], 1612)
        self.assertEqual(len(r["legalRows"]), 62)
        self.assertEqual(len({x["legalSourceId"] for x in r["legalRows"]}), 62)
        self.assertEqual(
            r["counts"]["legalRowsWithReviewCandidates"] +
            r["counts"]["legalRowsWithoutReviewCandidates"], 62)

    def test_multisource_match_proposals_retain_original_document_urls(self):
        historic = {x["legalSourceId"]: x for x in self.report["legalRows"]}
        for id_suffix, needle in (("01", "gianni-aglio"), ("03", "averau"),
                                  ("09", "cascate-di-fanes"), ("11", "col-dei-bos"),
                                  ("29", "lipella"), ("33", "olivieri-alla-punta-anna"),
                                  ("44", "strobel"), ("50", "vandelli")):
            row = historic["veneto:2016:via_ferrata:" + id_suffix]
            matches = [x for x in row["cortinaDocumentCandidates"]
                       if needle in x["cortinaSourceId"]]
            self.assertTrue(matches, id_suffix + " missing review match " + needle)
            for candidate in matches:
                self.assertTrue(candidate["cortinaSourceUrl"].startswith(
                    "https://cortina.dolomiti.org/it/vie-ferrate/"))
                self.assertFalse(candidate["samePhysicalFerrataVerified"])

    def test_typographic_renaming_is_only_a_candidate(self):
        row = next(x for x in self.report["legalRows"]
                   if x["legalSourceId"] == "veneto:2016:via_ferrata:40")
        variants = [x for x in row["cortinaDocumentCandidates"]
                    if x["cortinaSourceId"].endswith("scala-del-minighel")]
        self.assertEqual(len(variants), 1)
        self.assertEqual(variants[0]["evidence"],
                         "possible_spelling_variant_review_only")
        self.assertFalse(variants[0]["sameAsAtlasVerified"])

    def test_2022_special_crosswalk_retained_with_no_ferrata_autopromotion(self):
        by_id = {x["legalSourceId"]: x for x in self.report["legalRows"]}
        self.assertEqual(by_id["veneto:2016:via_ferrata:36"][
            "supersededBy2022EventId"], "veneto:2022:amendment:03")
        reclassified = by_id["veneto:2022:amendment:03"]
        self.assertEqual(reclassified["legalOperation"],
                         "reclassified_to_equipped_trail")
        self.assertTrue(any(x["cortinaSourceId"].endswith("ra-gusela")
                            for x in reclassified["cortinaDocumentCandidates"]))
        combined = by_id["veneto:2022:amendment:04"]
        self.assertEqual({
            x["cortinaSourceId"].rsplit(":", 1)[1]
            for x in combined["cortinaDocumentCandidates"]
            if x["preexistingCuratedReviewPair"]
        }, {"via-ferrata-ra-bujela", "via-ferrata-ra-pegna"})
        self.assertEqual(self.report["counts"]["curated2022SourcePairsRetained"], 4)
        fusetti = by_id["veneto:2022:amendment:08"]
        self.assertEqual(fusetti["sourceMunicipalityOriginal"],
                         "Livinallongo del Col di Lana")
        self.assertFalse(fusetti["current2026ClassificationEstablished"])

    def test_all_edges_review_only_no_geometry_and_no_g2(self):
        r = self.report
        self.assertFalse(r["isPublished"])
        self.assertFalse(r["seoIndexable"])
        self.assertFalse(r["routingAllowed"])
        self.assertFalse(r["current2026OfficialRegisterReconstructed"])
        self.assertEqual(r["counts"]["newG1"], 0)
        self.assertEqual(r["counts"]["newG2"], 0)
        self.assertEqual(r["counts"]["verifiedSameAsEdges"], 0)
        self.assertEqual(r["counts"]["verifiedRoutingEdges"], 0)
        for row in r["legalRows"]:
            self.assertFalse(row["current2026ClassificationEstablished"])
            self.assertFalse(row["technicalGeometryVerified"])
            self.assertFalse(row["physicalPositionVerified"])
            self.assertFalse(row["routingAllowed"])
            for candidate in row["cortinaDocumentCandidates"]:
                for key in ("samePhysicalFerrataVerified", "sameAsAtlasVerified",
                            "technicalEntryExitVerified", "networkConnectivityVerified",
                            "publishSemanticAtlasEdge", "routingAllowed"):
                    self.assertFalse(candidate[key], (row["legalSourceId"], key))
                self.assertNotIn("geo", candidate)
                self.assertNotIn("coordinates", candidate)

    def test_absence_of_match_is_retained_not_dropped(self):
        rows = {x["legalSourceId"]: x for x in self.report["legalRows"]}
        self.assertEqual(rows["veneto:2016:via_ferrata:02"][
            "candidateStatus"], "no_name_evidence_in_26_cortina_documents")
        self.assertEqual(rows["veneto:2016:via_ferrata:02"][
            "cortinaDocumentCandidates"], [])
        self.assertGreater(self.report["counts"]["legalRowsWithoutReviewCandidates"], 0)

    def test_gate_rejects_fake_cortina_document_or_legal_register(self):
        legal, cortina = inputs()
        altered = deepcopy(cortina)
        altered["sourceArticles"][1]["sourceUrl"] = "https://example.org/fake"
        with self.assertRaisesRegex(ValueError, "Cortina duplicate/invalid"):
            a.reconcile(legal, altered)
        altered = deepcopy(cortina)
        altered["sourceArticles"][0]["sourceId"] = altered["sourceArticles"][1]["sourceId"]
        with self.assertRaises(ValueError):
            a.reconcile(legal, altered)
        altered = deepcopy(legal)
        altered["historical2016"]["rows"].pop()
        with self.assertRaises(ValueError):
            a.reconcile(altered, cortina)

    def test_stable_deterministic_without_network_or_clock(self):
        first = json.dumps(self.report, ensure_ascii=False, sort_keys=True)
        second = json.dumps(a.reconcile(*inputs()), ensure_ascii=False, sort_keys=True)
        self.assertEqual(first, second)
        self.assertNotIn("generatedAt", self.report)
        self.assertNotIn("sameAsVerified\": true", first)


if __name__ == "__main__":
    unittest.main()
