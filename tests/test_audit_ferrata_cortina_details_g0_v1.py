"""Cortina exact official-route detail crawl from PRECEDENTE/SUCCESSIVO source IDs G0."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/"scripts"))
import audit_ferrata_cortina_details_g0_v1 as a


def url(name):
    return "https://cortina.dolomiti.org/it/vie-ferrate/" + name + "/"


def article(name, prev=None, next=None, diff="Ferrata per esperti"):
    links = []
    if prev:
        links.append('<a href="/vie-ferrate/'+prev+'">PRECEDENTE Via ferrata</a>')
    if next:
        links.append('<a href="https://cortina.dolomiti.org/vie-ferrate/'+next+'">SUCCESSIVO Via ferrata</a>')
    links.append('<a href="https://evil.test/it/vie-ferrate/bad/">SUCCESSIVO HACK</a>')
    links.append('<a href="/it/vie-ferrate/outside/">CONSULTA ALTRA FERRATA</a>')
    s = ("<html><title>Documento</title><body><nav>OTHER ROUTES</nav>"
         "<main><h1>"+name+"</h1><h3>Difficoltà</h3><p>"+diff+"</p>"
         "<h3>Tempo</h3><p>5 h 30 min</p>"
         "<h3>Partenza</h3><p>Fiames</p><h3>Arrivo</h3><p>Fiames</p>"
         "<h2>Altitudine:</h2><p>2.166 m</p>"
         "<h2>Dislivello positivo:</h2><p>900 m</p>"
         "<h2>Dislivello negativo:</h2><p>950 m</p>"
         "<h3>Descrizione</h3><p>Si imbocca il sentiero n° 417 e poi "
         "sentiero 408, lungo l'avvicinamento.</p><p>Per il rientro seguire "
         "le indicazioni ufficiali, sempre con cautela.</p>"
         "<h3>Punti d'appoggio</h3><p>Hotel Fiames</p>"
         + "".join(links) + "</main></body></html>")
    return s.encode()


def listing(*names):
    return {"releaseChannel": "FERRATA_CORTINA_OFFICIAL_LISTING_FAMILY_G0_V1",
            "isPublished": False,
            "sourceOnlyCandidates": [{"sourceCardName": name,
                                      "sourcePage": "https://cortina.dolomiti.org/it/estate/cosa-fare/attivita/vie-ferrate/percorsi-vie-ferrate/",
                                      "originalSourceDifficultyLabel": "Ferrata per esperti"}
                                     for name in names]}


class Tests(unittest.TestCase):
    def test_one_detail_with_original_facts_and_text_relations(self):
        d = a.parse_page(url("via-ferrata-ettore-bovero"), article(
            "Via ferrata Ettore Bovero",
            prev="via-ferrata-alpini", next="via-ferrata-formenton"))
        self.assertEqual(d["sourcePageHeading"], "Via ferrata Ettore Bovero")
        self.assertEqual(d["sourceId"], "cortina:article:via-ferrata-ettore-bovero")
        self.assertEqual(d["originalCoarseSourceDifficulty"], "Ferrata per esperti")
        self.assertIsNone(d["originalTechnicalLetterGrade"])
        self.assertEqual(d["reportedWholeTourDurationMin"], 330)
        self.assertEqual(d["reportedSourceAltitudeM"], 2166)
        self.assertEqual(d["reportedWholeTourAscentM"], 900)
        self.assertEqual(d["reportedWholeTourDescentM"], 950)
        self.assertEqual(d["sourceStartAsText"], "Fiames")
        self.assertEqual(d["sourceEndAsText"], "Fiames")
        self.assertEqual(d["sourceSupportPlacesAsText"], "Hotel Fiames")
        mentions = d["sourceReferencedPlacesG0"]
        self.assertEqual(len(mentions), 3)
        self.assertEqual({v["sourceRole"] for v in mentions},
                         {"tour_start_as_text", "tour_end_as_text", "support_place_mentioned"})
        self.assertTrue(all(v["canonicalEntityId"] is None and not v["routingAllowed"]
                            and not v["isTechnicalEntranceOrExit"] for v in mentions))
        self.assertEqual(mentions[-1]["sourceName"], "Hotel Fiames")
        self.assertEqual(d["sourceTextTrailNumbersUnverifiedAsCanonicalSAT"], ["408", "417"])
        self.assertEqual(len(d["documentNavigationAdjacentArticlesNotTrailConnections"]), 2)
        self.assertFalse(d["sourceStartIsTechnicalEntranceVerified"])
        self.assertFalse(d["sourceEndIsTechnicalExitVerified"])
        self.assertFalse(d["routingAllowed"])

    def test_multiple_support_places_are_separate_source_mentions_not_routes(self):
        rows = a.source_place_mentions("Rifugio Pomedes/Rifugio Dibona", "Passo Giau",
                                       "Rifugio Dibona, Rifugio Nuvolau")
        self.assertEqual(len(rows), 4)
        self.assertTrue(rows[0]["sourceTextHasAlternatives"])
        self.assertEqual([x["sourceName"] for x in rows[2:]],
                         ["Rifugio Dibona", "Rifugio Nuvolau"])
        self.assertTrue(all(x["canonicalEntityId"] is None for x in rows))

    def test_multi_source_page_chain_and_official_listing_corroboration(self):
        pages = {
            a.SEED: article("Via ferrata Ettore Bovero", prev="ferrata-alpini", next="ferrata-formenton"),
            url("ferrata-alpini"): article("Via ferrata degli Alpini", next="via-ferrata-ettore-bovero"),
            url("ferrata-formenton"): article("Via ferrata Formenton", prev="via-ferrata-ettore-bovero"),
        }
        d = a.crawl(listing("Via ferrata Ettore Bovero",
                            "Via ferrata degli Alpini",
                            "Via ferrata Formenton"),
                    fetcher=pages.__getitem__, checked_at="static")
        self.assertEqual(d["counts"]["individualOfficialDetailPagesVerified"], 3)
        self.assertEqual(d["counts"]["independentlyCorroboratedOriginalListings"], 3)
        self.assertEqual(d["counts"]["newG2PagesPublished"], 0)
        self.assertTrue(d["documentNextPreviousIsNotRouteNextPrevious"])
        self.assertEqual(d["counts"]["sourceFailures"], 0)

    def test_no_category_navigation_route_or_made_up_entrance(self):
        record = a.parse_page(a.SEED, article("Via ferrata Ettore Bovero"))
        self.assertEqual(record["documentNavigationAdjacentArticlesNotTrailConnections"], [])
        self.assertFalse(record["cableGeometryVerified"])
        self.assertFalse(record["publishAsAtlasFerrata"])

    def test_fake_website_rejected(self):
        with self.assertRaisesRegex(ValueError, "Unapproved Cortina"):
            a.parse_page("https://attacker.test/it/vie-ferrate/ferrata/", article("Ferrata prova"))
        with self.assertRaisesRegex(ValueError, "unbounded URL"):
            a.crawl(listing("Ferrata prova"), max_pages=999)
        with self.assertRaisesRegex(ValueError, "Seed"):
            a.crawl(listing("Ferrata prova"), seed="https://evil.test/fake")

    def test_missing_link_or_article_identity_is_reviewed_not_promoted(self):
        def fetcher(url):
            if url == a.SEED:
                return article("Via ferrata Ettore Bovero", next="not-available")
            raise TimeoutError("Unavailable")
        d = a.crawl(listing("Via ferrata Ettore Bovero"), fetcher=fetcher)
        self.assertEqual(d["counts"]["individualOfficialDetailPagesVerified"], 1)
        self.assertEqual(d["counts"]["sourceFailures"], 1)
        self.assertFalse(d["autoPromoteNewFerrataIdentity"])


if __name__ == "__main__":
    unittest.main()
