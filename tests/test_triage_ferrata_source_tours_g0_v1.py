"""Full-family official ferrata tour page triage G0: source identity/grade gates."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import triage_ferrata_source_tours_g0_v1 as a


def row(slug="gran-cir-cima-del-gran-cir", ident="810054754"):
    return {
        "sourceUrl": "https://www.valgardena.it/it/outdoor/base/outdoor/" + slug + "/" + ident + "/",
        "providerFamily": "valgardena", "sourceId": "valgardena:" + ident,
        "sourceTourId": ident,
        "alreadyVerifiedSourceIdInG2Registry": True,
    }


def html(title, h1, details):
    return ("<html><head><title>" + title + "</title></head><body>"
            "<nav>Via ferrata a Milano / itinerari vari</nav><main>"
            "<h1>" + h1 + "</h1><section>" + details +
            "</section></main></body></html>").encode()


class Tests(unittest.TestCase):
    def test_source_identified_grade_original_and_never_published(self):
        x = a.source_page_evidence(row(), html(
            "Gran Cir - Dolomites", "Gran Cir",
            "La via ferrata della Gran Cir offre un panorama. Difficoltà A Facile. "
            "Distanza 2.8 km e discesa sentiero 12A."))
        self.assertEqual(x["technicalGradeCandidateVerbatim"], "A")
        self.assertEqual(x["candidateTriage"], "technical_grade_and_ferrata_text_review_g0")
        self.assertFalse(x["sourcePageIsTechnicalFerrataVerified"])
        self.assertFalse(x["documentIsUniqueFerrataVerified"])
        self.assertFalse(x["publishAsAtlasEntity"])
        self.assertFalse(x["routingAllowed"])

    def test_grade_composed_preserved_without_truncation(self):
        x = a.source_page_evidence(row("via-ferrata", "810054754"), html(
            "Via Ferrata Oskar", "Via Ferrata Oskar",
            "Difficoltà B/C Difficile. Il tour passa al rifugio."))
        self.assertEqual(x["technicalGradeCandidateVerbatim"], "B/C")

    def test_nav_keyword_and_generic_footer_do_not_create_ferrata(self):
        x = a.source_page_evidence(row(), html(
            "Anello MTB", "Un tour in bicicletta",
            "Difficoltà media, 25 km. Guida alle mountain bike." +
            " " * 200))
        self.assertEqual(x["candidateTriage"], "no_ferrata_category_evidence_review_g0")
        self.assertIsNone(x["technicalGradeCandidateVerbatim"])

    def test_composite_does_not_become_unique_ferrata(self):
        x = a.source_page_evidence(row(), html(
            "Sentiero attrezzato degli Scaloni", "Sentiero attrezzato degli Scaloni",
            "In area ferrata, itinerario con scale e sentieri. Difficoltà B Facile."))
        self.assertEqual(x["candidateTriage"], "composite_or_equipped_trail_review_g0")

    def test_wrong_source_identity_and_missing_title_rejected(self):
        x = row()
        x["sourceId"] = "valgardena:999"
        with self.assertRaisesRegex(ValueError, "tour URL/ID"):
            a.source_page_evidence(x, html("Valid", "Valid", "A" * 200))
        with self.assertRaisesRegex(ValueError, "title and h1"):
            a.source_page_evidence(row(), b"<html><body>" + b" A" * 150 + b"</body></html>")

    def test_whole_batch_consumes_all_urls_no_five_route_cap(self):
        rows = [row("tour-" + str(i), str(810000000 + i)) for i in range(70)]
        source = {
            "releaseChannel": "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1",
            "isPublished": False,
            "candidates": rows,
        }
        official = {"isPublished": True}
        def fetcher(url):
            ident = url.split("/")[-2]
            return html("Tour " + ident, "Tour " + ident,
                        "Via ferrata con difficoltà C Difficile. Unico tour ufficiale e sentiero.")
        d = a.audit(source, official, fetcher=fetcher, checked_at="static")
        self.assertEqual(d["counts"]["sourceToursAttempted"], 70)
        self.assertEqual(d["counts"]["sourcePagesSuccessfullyRead"], 70)
        self.assertEqual(d["counts"]["technicalFerrataGradeCandidatesG0"], 70)
        self.assertEqual(d["counts"]["newG2PagesPublished"], 0)
        self.assertFalse(d["isPublished"])
        self.assertTrue(all(not r["osmSameAsVerified"] for r in d["candidateSourcePages"]))

    def test_source_failures_reported_without_discarding_other_records(self):
        rows = [row("tour-a", "123"), row("tour-b", "124")]
        source = {"releaseChannel": "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1",
                  "isPublished": False, "candidates": rows}
        def fetcher(url):
            if "124" in url:
                raise TimeoutError("Source temporarily unavailable")
            return html("via ferrata", "via ferrata", "Difficoltà C Difficile" + " " * 100)
        d = a.audit(source, {"isPublished": True}, fetcher=fetcher)
        self.assertEqual(d["counts"]["sourcePagesSuccessfullyRead"], 1)
        self.assertEqual(d["counts"]["sourceErrors"], 1)
        self.assertEqual(d["sourceErrors"][0]["sourceId"], "valgardena:124")

    def test_unbounded_sources_and_duplicate_ids_not_silently_truncated(self):
        rows = [row("tour-a", "123"), row("tour-a", "123")]
        source = {"releaseChannel": "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1",
                  "isPublished": False, "candidates": rows}
        with self.assertRaisesRegex(ValueError, "Duplicate source"):
            a.audit(source, {"isPublished": True})
        with self.assertRaisesRegex(ValueError, "Unbounded discovery"):
            a.audit(source, {"isPublished": True}, max_urls=1)
        with self.assertRaisesRegex(ValueError, "concurrency"):
            a.audit({"releaseChannel": "FERRATA_SOURCE_FAMILY_DISCOVERY_G0_V1",
                     "isPublished": False, "candidates": []},
                    {"isPublished": True}, workers=10)


if __name__ == "__main__":
    unittest.main()
