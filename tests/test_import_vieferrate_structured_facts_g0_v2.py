"""VieFerrate 249 source-document factual extractor: no copied prose or route identity."""
from pathlib import Path
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_vieferrate_structured_facts_g0_v2 as m


def html(characteristics, technical="", *, comments=""):
    return ("""<html><body><header><h1>EQUIPAGGIAMENTO E RELAZIONI</h1></header>"""
            + '<h3>Caratteristiche</h3><ul>' +
            "".join("<li>"+x+"</li>" for x in characteristics)
            + '</ul><h4>PERCORSO STRADALE</h4><p>Accesso generale.</p>'
            + '<h4>AVVICINAMENTO</h4><p>Si segue il sentiero in quota.</p>'
            + '<h4>LA FERRATA</h4><p>'+technical+'</p>'
            + '<h4>DISCESA</h4><p>Rientro generico.</p>'
            + '<div class="jcomments">Commento privato: <p>'+comments+'</p></div>'
            + '</body></html>')


class VieFerrateFactsTests(unittest.TestCase):
    def test_historical_duration_and_gain_roles_not_conflated(self):
        page=html(["Facile. Attenzione alla crestina sommitale.",
                   "-2.00h l'intera salita - 20' la sola ferrata.",
                   "500m l'intera salita di cui circa 70m i soli tratti attrezzati."],
                   "La ferrata è attrezzata con catene e pioli.")
        data=m.extract_detail(page)
        self.assertEqual(data["sourceDifficultyOriginal"],"facile")
        self.assertEqual(data["timeMinutesByContext"]["whole_tour"],120)
        self.assertEqual(data["timeMinutesByContext"]["technical_section"],20)
        self.assertEqual(data["heightGainMByContext"]["wholeTourGainM"],500)
        self.assertEqual(data["heightGainMByContext"]["technicalEquippedPartGainM"],70)
        self.assertIn("chains",data["fixedFeaturesMentionedHistorically"])
        self.assertIn("rungs",data["fixedFeaturesMentionedHistorically"])

    def test_taccole_style_duration_and_elevation(self):
        page=html(["Alcuni passaggi difficili ma senza grado oggettivo.",
                   "Partenza dalla Val Trovai-Punta Veleno:",
                   "- 2.15h attacco",
                   "- 1.00h la ferrata",
                   "- 40' il ritorno al rifugio Telegrafo",
                   "1050mt di cui 170mt la ferrata."],
                   "La via procede con cavo metallico e staffe.",
                   comments="Il casco nuovo che ho comprato rende questa difficile.")
        d=m.extract_detail(page)
        self.assertIsNone(d["sourceDifficultyOriginal"])
        self.assertEqual(d["timeMinutesByContext"]["approach"],135)
        self.assertEqual(d["timeMinutesByContext"]["technical_section"],60)
        self.assertEqual(d["timeMinutesByContext"]["descent"],40)
        self.assertEqual(d["heightGainMByContext"]["wholeTourGainM"],1050)
        self.assertEqual(d["heightGainMByContext"]["technicalEquippedPartGainM"],170)
        self.assertCountEqual(d["fixedFeaturesMentionedHistorically"],["safety_cable","steps"])
        self.assertNotIn("helmet",d["personalGearMentionedWithAdviceHistorically"])
        self.assertNotIn("Commento privato",str(d))

    def test_explicit_ppe_requires_source_advice_not_generic_site_header(self):
        content=html(["Difficoltà: media.",
                      "Occorre indossare casco, imbrago e kit da ferrata."],
                     "La ferrata presenta un ponte tibetano e una scala metallica.")
        d=m.extract_detail(content)
        self.assertCountEqual(d["personalGearMentionedWithAdviceHistorically"],
                              ["helmet","harness","via_ferrata_set"])
        self.assertCountEqual(d["fixedFeaturesMentionedHistorically"],
                              ["ladder","suspension_bridge"])
        self.assertEqual(d["sourceDifficultyOriginal"],"media")
        self.assertEqual(d["sourceDifficultySystem"],"vieferrate_historical_descriptive_italian")

    def test_explicit_coordinates_are_not_assigned_as_technical_entry(self):
        d=m.extract_detail(html(["Facile.","Posizione N 45.123456 E 11.123456."],
                                "Punto di riferimento non dichiarato."))
        self.assertEqual(d["explicitSourceCoordinates"]["lat"],45.123456)
        self.assertEqual(d["explicitSourceCoordinates"]["lng"],11.123456)
        self.assertEqual(d["explicitSourceCoordinates"]["role"],
                         "source_coordinate_unclassified_not_technical_entry")
        self.assertFalse(d["explicitSourceCoordinates"]["routingAllowed"])

    def test_multiple_explicit_coordinates_remain_null_without_role(self):
        d=m.extract_detail(html(["N 45.123456 E 11.123456, N 45.654321 E 11.654321"]))
        self.assertIsNone(d["explicitSourceCoordinates"])
        self.assertEqual(d["explicitCoordinatePairsRecognized"],2)

    def test_technical_section_excludes_comments_and_generic_navigation(self):
        source=html(["Difficile."],
                    "La via attraversa alcune cambre, staffe e cavi metallici.",
                    comments="Il sentiero ha due ponti tibetani, una scala e una torcia.")
        d=m.extract_detail(source)
        self.assertNotIn("suspension_bridge",d["fixedFeaturesMentionedHistorically"])
        self.assertNotIn("ladder",d["fixedFeaturesMentionedHistorically"])
        self.assertNotIn("headlamp",d["personalGearMentionedWithAdviceHistorically"])
        self.assertTrue(d["sourceTechnicalSectionObserved"])
        self.assertFalse(d["sourceNarrativesCopied"])

    def test_only_clear_difficulty_accepted(self):
        content=html(["Alcuni passaggi difficili e molto esposti.",
                      "Difficoltà: difficile.",
                      "Altrove: facile."])
        d=m.extract_detail(content)
        self.assertEqual(d["sourceDifficultyOriginal"],"difficile")
        conflict=m.extract_detail(html(["Facile.","Molto difficile."]))
        self.assertIsNone(conflict["sourceDifficultyOriginal"])
        self.assertEqual(set(conflict["sourceDifficultyCandidateLabels"]),
                         {"facile","molto difficile"})

    def test_time_conflict_is_null_not_arbitrary(self):
        d=m.extract_detail(html(["1.00h la ferrata","2.00h la ferrata"]))
        self.assertIsNone(d["timeMinutesByContext"]["technical_section"])
        self.assertEqual(d["timeConflictCandidates"]["technical_section"],[60,120])

    def test_batch_preserves_all_249_urls_and_unavailable(self):
        path=ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json"
        import json
        original=json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(len(original["records"]),249)
        urls=[r["sourceUrl"] for r in original["records"]]
        available={url:html(["Facile."]) for url in urls[:-1]}
        blocked={urls[-1]:"ValueError"}
        result=m.build(original,available,blocked,captured_at="2026-11-29T15:00:00Z")
        self.assertEqual(len(result["records"]),249)
        self.assertEqual(result["counts"]["sourceDocuments"],249)
        self.assertEqual(result["counts"]["parsedDetails"],248)
        self.assertEqual(result["counts"]["unavailableDetails"],1)
        self.assertEqual(result["newG1"],result["newG2"])
        self.assertEqual(result["newG2"],0)
        self.assertTrue(all(not r["sameAsOSMVerified"] and not r["seoIndexable"]
                            and not r["routingAllowed"] for r in result["records"]))
        self.assertNotIn("Accesso generale.",str(result))
        self.assertNotIn("Commento privato",str(result))

    def test_broken_or_partial_batch_rejected(self):
        import json
        original=json.loads(
            (ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
            .read_text(encoding="utf-8"))
        with self.assertRaisesRegex(ValueError,"Incomplete or foreign"):
            m.build(original,{}, {},captured_at="test")
        fake=dict(original)
        fake["records"]=original["records"][:240]
        with self.assertRaisesRegex(ValueError,"not complete"):
            m.build(fake,{}, {},captured_at="test")


if __name__=="__main__":
    unittest.main()
