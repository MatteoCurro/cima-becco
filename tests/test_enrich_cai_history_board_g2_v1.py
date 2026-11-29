"""Deterministic, offline source identity, history and news G2 evidence QA."""
import copy
import unittest

from scripts.enrich_cai_history_board_g2_v1 import (
    build_shard, founding_year_documented, g2_evidence_from_verified_g1,
    site_scope, links_from, board_pages, homepage_section_history
)


def sample():
    return {
        "organizationId": "org:cai:sezione:9220004",
        "name": "VICENZA",
        "quality": {
            "gate": "G1", "seoIndexable": False,
            "identityVerified": True, "headOfficeVerified": True
        },
        "source": {"provider": "cai"},
        "verifiedHomepage": {"url": "https://organizzazione.cai.it/sez-vicenza/",
                              "checkedAt": "2026-11-29T09:00:00+00:00"},
        "facts": {
            "foundationYearReported": {"value": 1875},
            "regionalNameReported": {"value": "Veneto"}
        },
        "headOffice": {"addressLines": [
            "CONTRA' PORTA SANTA LUCIA 95", "VICENZA - 36100 (VI)"
        ]},
    }


def fetcher(url, scope):
    root = "https://organizzazione.cai.it/sez-vicenza/"
    if url == root:
        return (
            "Club Alpino Italiano Sezione di Vicenza, storia, notizie e attività",
            url, [
                (root+"la-storia/", "La Storia della Sezione"),
                (root+"news/", "News"),
                (root+"corsi/", "Corsi"),
                (root+"escursioni/", "Escursioni"),
                ("https://organizzazione.cai.it/sez-udine/chi-siamo/", "Chi siamo"),
            ]
        )
    if url == root+"la-storia/":
        return ("La storia della Sezione CAI di Vicenza: fondata nel 1875. "
                + "La storia dell'alpinismo vicentino, del volontariato e del territorio. " * 7,
                url, [])
    if url in {root+"news/",root+"corsi/",root+"escursioni/"}:
        return ("Il Club Alpino Italiano di Vicenza: comunicazioni della sezione, "
                "programmazione sociale ed informazioni istituzionali per i soci. "
                * 4, url, [])
    raise AssertionError("No unobserved URL allowed: "+url)


class CaiG2OfficialSourceTests(unittest.TestCase):
    def test_full_source_proven_section_promotion_candidate(self):
        dossier = g2_evidence_from_verified_g1(sample(), fetcher=fetcher)
        self.assertEqual(dossier["status"], "source_verified_g2_editorial_candidate")
        proof = dossier["evidence"]
        self.assertTrue(proof["historyFactsVerified"])
        self.assertEqual(proof["organizationId"], sample()["organizationId"])
        self.assertTrue(proof["editorial"]["authoredOriginal"])
        self.assertGreaterEqual(len(proof["editorial"]["description"]),250)
        self.assertGreaterEqual(len(proof["boardLinks"]),2)
        self.assertTrue(all(
            item["sourceUrl"].startswith("https://organizzazione.cai.it/sez-vicenza/")
            for item in proof["boardLinks"]))
        self.assertEqual(proof["media"], [])
        self.assertEqual(proof["relations"], [])
        self.assertEqual(proof["organizationEvents"], [])
        self.assertIn("1875", proof["editorial"]["description"])

    def test_year_in_news_is_not_history(self):
        self.assertFalse(founding_year_documented(
            "La Sezione di Vicenza: corsi alpinismo ottobre 1875 programma annuale",1875))
        self.assertFalse(founding_year_documented("Club Alpino Italiano fondato nel 1863",1875))
        self.assertTrue(founding_year_documented("la sezione fondata nel 1875",1875))

    def test_official_homepage_can_be_real_history_source(self):
        root = "https://organizzazione.cai.it/sez-vicenza/"
        history = ("La sezione di Vicenza è stata fondata nel 1875. "
                   + "Il sito della sezione pubblica la propria storia e le attività. " * 7)
        def home_source(url, scope):
            if url == root:
                return history, url, [(root+"news/", "News"), (root+"corsi/", "Corsi")]
            return fetcher(url, scope)
        result = g2_evidence_from_verified_g1(sample(), fetcher=home_source)
        self.assertEqual(result["status"], "source_verified_g2_editorial_candidate")
        self.assertEqual(result["historyUrl"], root)
        self.assertEqual(result["evidence"]["editorial"]["sourceUrl"], root)

    def test_homepage_cai_1863_boilerplate_is_not_section_history(self):
        generic = ("Sezione di Vicenza. Il Club Alpino Italiano è stato fondato nel 1863. "
                   + "Scopri le notizie, i corsi e le attività sul territorio. " * 6)
        self.assertFalse(homepage_section_history(generic, 1863, "VICENZA"))
        self.assertFalse(homepage_section_history(
            "La sezione di Vicenza fondata nel 1875. " + "Altro testo istituzionale. " * 10,
            1908, "VICENZA"))
        self.assertFalse(homepage_section_history(
            "La sezione di Padova è stata fondata nel 1875. " + "Attività della sede. " * 12,
            1875, "VICENZA"))

    def test_wrong_year_cannot_forge_g2(self):
        row=sample()
        row["facts"]["foundationYearReported"]["value"]=1908
        result=g2_evidence_from_verified_g1(row,fetcher=fetcher)
        self.assertEqual(result["status"],"no_independent_dated_section_history")
        self.assertIsNone(result["evidence"])

    def test_broken_history_cannot_promise_g2(self):
        def empty_history(url,scope):
            text, page, links=fetcher(url,scope)
            if page.endswith("/la-storia/"):
                return "Foto della montagna, storia e notizie",page,[]
            return text,page,links
        self.assertIsNone(g2_evidence_from_verified_g1(
            sample(),fetcher=empty_history)["evidence"])

    def test_news_must_respond_not_just_menu_link(self):
        def no_board(url,scope):
            if "/news/" in url or "/corsi/" in url or "/escursioni/" in url:
                raise ValueError("source unavailable")
            return fetcher(url,scope)
        result=g2_evidence_from_verified_g1(sample(),fetcher=no_board)
        self.assertEqual(result["status"],"board_sources_insufficient")
        self.assertIsNone(result["evidence"])

    def test_no_publish_from_bad_identity(self):
        row=sample()
        row["quality"]["headOfficeVerified"]=False
        self.assertIsNone(g2_evidence_from_verified_g1(row,fetcher=fetcher)["evidence"])
        row=sample()
        row["verifiedHomepage"]["url"]="http://organizzazione.cai.it/sez-udine/"
        self.assertIsNone(g2_evidence_from_verified_g1(row,fetcher=fetcher)["evidence"])

    def test_cross_section_links_are_not_followed(self):
        a="https://organizzazione.cai.it/sez-vicenza/"
        b="https://organizzazione.cai.it/sez-udine/news/"
        self.assertFalse(site_scope(a,b))
        self.assertTrue(site_scope(a,a+"corsi/"))
        html=(f'<a href="{b}">Notizie Udine</a>'
              f'<a href="/sez-vicenza/attivita/">Attivita Vicenza</a>').encode()
        links=links_from(html,a)
        self.assertEqual(links,[(a+"attivita/","Attivita Vicenza")])

    def test_batch_remains_unpublished_and_bounded(self):
        rows=[sample()]
        result=build_shard(rows,0,25,fetcher=fetcher)
        self.assertFalse(result["publishAllowed"])
        self.assertTrue(result["reviewOnly"])
        self.assertEqual(result["sourceCount"],1)
        self.assertEqual(len(result["records"]),1)
        with self.assertRaises(ValueError):
            build_shard(rows,0,99,fetcher=fetcher)

if __name__=="__main__":
    unittest.main()
