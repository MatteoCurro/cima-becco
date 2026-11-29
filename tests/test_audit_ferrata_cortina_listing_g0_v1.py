"""Source-only original Cortina ferrata index: 3-page batch + safety/identity QA."""
import sys
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_ferrata_cortina_listing_g0_v1 as a


def html(*items):
    parts = [
        "<html><head><title>Vie ferrate Cortina</title></head><body>",
        "<nav>Do not count footer navigation grade values</nav>",
        "<main><h1>VIE FERRATE</h1><h2>Tutti i percorsi</h2>",
    ]
    for name, diff, duration in items:
        parts.extend(["<h1>", name, "</h1><section>Descrizione specifica. ",
                      "Difficoltà: ", diff, " Tempo: ", duration,
                      " Dislivello: 950 m Altitudine: 2.240 m</section>"])
    parts.append("</main><footer><h1>Via ferrata footer</h1></footer></body></html>")
    return "".join(parts).encode()


class CortinaTest(unittest.TestCase):
    def test_original_labels_and_metrics_never_invent_letter_grades(self):
        rows = a.parse_listing(a.BASE, html(
            ("Via ferrata Strobel – Punta Fiames", "Ferrata intermedia", "5 h"),
            ("Via ferrata Tomaselli", "Ferrata per esperti", "6 h 30 min"),
            ("Sentiero attrezzato dei Kaiserjäger", "Sentiero attrezzato", "3 h 30′"),
        ))
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["originalSourceDifficultyLabel"], "Ferrata intermedia")
        self.assertEqual(rows[1]["sourceReportedWholeTourDurationMin"], 390)
        self.assertEqual(rows[2]["sourceReportedWholeTourDurationMin"], 210)
        self.assertEqual(rows[0]["sourceReportedWholeTourGainM"], 950)
        self.assertEqual(rows[0]["sourceReportedAltitudeM"], 2240)
        self.assertEqual(rows[2]["triage"], "equipped_trail_source_listed_g0")
        for r in rows:
            self.assertIsNone(r["technicalFerrataLetterGrade"])
            self.assertFalse(r["sourceDetailIdVerified"])
            self.assertFalse(r["publishAsFerrata"])
            self.assertFalse(r["osmSameAsVerified"])
            self.assertFalse(r["routingAllowed"])

    def test_3_page_batch_dedups_names_with_source_hash_and_flags_composite(self):
        def fetcher(url):
            if url == a.BASE:
                return html(("Via ferrata Strobel", "Ferrata intermedia", "5 h"),
                            ("Via ferrata Tomaselli", "Ferrata per esperti", "6 h"))
            if url == a.BASE + "2/":
                return html(("Via ferrata Strobel", "Ferrata intermedia", "5 h"),
                            ("Sentiero della Pace – Vallon Bianco", "Ferrata intermedia", "7 h"))
            return html(("Via Ferrata Vandelli", "Ferrata intermedia", "8 h"))
        d = a.run(fetcher=fetcher, checked_at="static")
        self.assertEqual(d["counts"]["sourcePagesRead"], 3)
        self.assertEqual(d["counts"]["listingCardsCensused"], 5)
        self.assertEqual(d["counts"]["distinctNamedSourceCardCandidates"], 4)
        self.assertEqual(d["counts"]["compositeTourCandidatesG0"], 1)
        self.assertEqual(d["counts"]["newG2FerrataProfilesPublished"], 0)
        self.assertTrue(d["noTechnicalConnectionsInferred"])

    def test_ambiguous_duplicate_evidence_preserved_not_overwritten(self):
        def fetcher(url):
            if url == a.BASE:
                return html(("Via ferrata Strobel", "Ferrata intermedia", "5 h"))
            if url == a.BASE + "2/":
                return html(("Via ferrata Strobel", "Ferrata per esperti", "7 h"))
            return html(("Via ferrata Tomaselli", "Ferrata per esperti", "6 h"))
        d = a.run(fetcher=fetcher)
        self.assertTrue(any(e["errorType"] == "contradictory_duplicate_card_review" for e in d["errors"]))
        self.assertEqual(d["counts"]["distinctNamedSourceCardCandidates"], 2)

    def test_refuse_wrong_source_and_fabricated_detail_link(self):
        with self.assertRaisesRegex(ValueError, "Unexpected official"):
            a.parse_listing("https://example.com/", html(("Ferrata Fake", "Ferrata facile", "2 h")))
        self.assertIsNone(a.canonical_detail(a.BASE, "https://evil.test/it/vie-ferrate/ciao/"))
        self.assertEqual(a.canonical_detail(a.BASE, "/it/vie-ferrate/via-ferrata-ettore-bovero/"),
                         "https://cortina.dolomiti.org/it/vie-ferrate/via-ferrata-ettore-bovero/")

    def test_missing_listing_page_fails_complete_coverage(self):
        def fetcher(url):
            if url.endswith("/2/"):
                raise TimeoutError("temporary")
            return html(("Via ferrata Strobel", "Ferrata facile", "2 h"))
        d = a.run(fetcher=fetcher)
        self.assertEqual(d["counts"]["sourcePagesRead"], 2)
        self.assertEqual(d["counts"]["distinctNamedSourceCardCandidates"], 1)
        self.assertEqual(len(d["errors"]), 1)


if __name__ == "__main__":
    unittest.main()
