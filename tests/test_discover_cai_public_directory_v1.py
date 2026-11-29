"""Primary CAI public directory: stage only sourced cards and office-specific map pins."""
import unittest

from scripts.discover_cai_public_directory_v1 import (
    DIRECTORY, MAP, exact_cai_code, parse_html, known_cai_url,
)

NOW = "2026-11-29T09:20:00+00:00"

HTML = '''
<h1>Sezioni e sottosezioni</h1>
<p>528 risultati</p>
<div id="global-map" data-lat="42.0" data-lng="12.0"></div>
<section class="cai-card">
  <h2>Sez. Padova</h2>
  <p>location_on</p>
  <p>Via Giovanni Gradenigo, 10 Padova (PD) 35131</p>
  <span>mail</span><a href="mailto:padova@cai.it">padova@cai.it</a>
  <span>alternate_email</span><span>padova@pec.cai.it</span>
  <a href="https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&amp;tipo=sezione">Dettagli</a>
</section>
<section class="cai-card" data-lat="45.4872" data-lng="9.1952">
  <h2>Sottosez. Edelweiss</h2>
  <p>location_on</p><p>Via Esempio 8 Milano (MI) 20145</p>
  <span>mail</span><span>edelweiss@cai.it</span>
  <a href="https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/scheda/edelweiss/">Dettagli</a>
</section>
'''

class OfficialDirectoryTests(unittest.TestCase):
    def test_two_cards_produce_candidates_and_not_invent_full_528(self):
        data = parse_html(HTML, checked_at=NOW)
        self.assertEqual(data["reportedResultCount"], 528)
        self.assertEqual(data["parsedCandidateCount"], 2)
        self.assertTrue(data["hasUnloadedPages"])
        self.assertFalse(data["identityCoverageVerified"])
        self.assertFalse(data["publishable"])
        self.assertTrue(data["quality"]["sourceAccessibleWithCards"])
        self.assertEqual(data["quality"]["headOfficeCoordinates"], 1)
        self.assertEqual(data["quality"]["explicitCaiCodes"], 1)

    def test_first_card_carries_exact_address_and_official_code(self):
        data = parse_html(HTML, checked_at=NOW)
        padova = next(x for x in data["entities"] if x["name"] == "Padova")
        self.assertEqual(padova["sourceIds"]["cai"],
                         {"tipo":"sezione","codice":"9220008"})
        self.assertIn("Gradenigo", padova["headOffice"]["addressReported"])
        self.assertIsNone(padova["headOffice"]["geo"])
        self.assertIsNone(padova["parentOrganizationId"])
        self.assertEqual({x["value"] for x in padova["contactsReported"]},
                         {"padova@cai.it","padova@pec.cai.it"})
        self.assertFalse(padova["quality"]["publishable"])
        self.assertFalse(padova["quality"]["identityVerified"])

    def test_subsection_has_office_pin_but_no_invented_parent(self):
        data = parse_html(HTML, checked_at=NOW)
        item = next(x for x in data["entities"] if x["name"] == "Edelweiss")
        self.assertEqual(item["subtypeCandidate"], "cai_subsection")
        self.assertIsNone(item["sourceIds"]["cai"])
        self.assertIsNone(item["parentOrganizationId"])
        self.assertEqual(item["headOffice"]["geo"]["point"],
                         {"lat":45.4872,"lon":9.1952})
        self.assertIn("parent_hierarchy_pending",item["reviewReasons"])
        self.assertFalse(item["quality"]["seoIndexable"])

    def test_map_center_outside_card_does_not_become_office_pin(self):
        data = parse_html(HTML, checked_at=NOW)
        padova = next(x for x in data["entities"] if x["name"] == "Padova")
        self.assertIsNone(padova["headOffice"]["geo"])
        self.assertEqual(data["source"]["mapUrl"], MAP)

    def test_reject_external_and_guessed_identifier(self):
        self.assertFalse(known_cai_url("https://evil.invalid/section"))
        self.assertIsNone(exact_cai_code("https://www.cai.it/?codice=9220008"))
        self.assertIsNone(exact_cai_code("https://www.cai.it/?codice=notreal&tipo=sezione"))
        self.assertIsNone(exact_cai_code("https://www.cai.it/?codice=9220008&tipo=sezione"))
        self.assertEqual(exact_cai_code(
            "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/sezione?codice=9220008"),
            {"tipo": "sezione", "codice": "9220008"})
        self.assertEqual(exact_cai_code(
            "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/sottosezione?codice=1234567"),
            {"tipo": "sottosezione", "codice": "1234567"})
        self.assertIsNone(exact_cai_code(
            "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/sezione?codice=9220008&tipo=sottosezione"))
        self.assertEqual(exact_cai_code(
            "https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione"),
            {"tipo": "sezione", "codice": "9220008"})

    def test_detect_same_identity_conflicting_contact_as_collision(self):
        duplicate = HTML.replace("</section>", "</section>", 1) + '''
        <section><h2>Sez. Padova</h2><p>location_on</p>
        <p>Via Giovanni Gradenigo, 10 Padova (PD) 35131</p>
        <p>mail different@cai.it</p><a href="/sezioni-territoriali/sezioni-e-sottosezioni/scheda/padova/">Dettagli</a>
        </section>'''
        doc = parse_html(duplicate, checked_at=NOW)
        self.assertEqual(doc["parsedCandidateCount"], 2)
        self.assertEqual(len(doc["quality"]["collisions"]), 1)

    def test_special_national_section_aga_is_candidate_not_ignored(self):
        html = """<h1>Sezioni e sottosezioni</h1>
        <section><h2>Assoc.guide Alpine Ital.</h2>
        <p>location_on Via Errico Petrella, 19 Milano (MI) 20124</p>
        <p>mail a.g.a.i@cai.it</p>
        <a href="https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/scheda/agai/">Dettagli</a>
        </section>"""
        doc = parse_html(html, checked_at=NOW)
        self.assertEqual(len(doc["entities"]), 1)
        x = doc["entities"][0]
        self.assertEqual(x["name"], "Associazione Guide Alpine Italiane")
        self.assertEqual(x["officialLabel"], "Assoc.guide Alpine Ital.")
        self.assertEqual(x["organizationScopeCandidate"], "national")
        self.assertEqual(x["subtypeCandidate"], "cai_section")
        self.assertIsNone(x["sourceIds"]["cai"])
        self.assertFalse(x["quality"]["publishable"])

    def test_no_visible_cards_fails_discovery_gate(self):
        doc = parse_html("<h1>Sezioni e sottosezioni</h1><p>528 risultati</p>",
                         checked_at=NOW)
        self.assertEqual(doc["parsedCandidateCount"], 0)
        self.assertFalse(doc["quality"]["sourceAccessibleWithCards"])
        self.assertFalse(doc["publishable"])

if __name__ == "__main__":
    unittest.main()
