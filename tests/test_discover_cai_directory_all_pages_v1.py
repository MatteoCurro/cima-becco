"""All-pages CAI official UI: no silent truncation, invented codes, or publishing."""
import copy
import unittest
from scripts.discover_cai_directory_all_pages_v1 import combine_pages, NEXT_ARIA
from scripts.discover_cai_public_directory_v1 import parse_html

AT = "2026-11-29T06:00:00+00:00"
DIRECTORY = "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/"
PATH = DIRECTORY + "sezione?codice="


def card(name, code):
    return f'''<section><h2>Sez. {name}</h2>
    <span>location_on</span><span>Via Montagna 10 {name} (BL) 32021</span>
    <span>mail</span><a href="mailto:{name.lower()}@cai.it">{name.lower()}@cai.it</a>
    <a href="{PATH}{code}">Dettagli</a></section>'''


def page(names):
    html = "<h1>Sezioni e sottosezioni</h1><span>4 risultati</span>"
    html += "".join(card(*entry) for entry in names)
    return parse_html(html, checked_at=AT,
                      source_mode="official_public_browser_dom")


class DirectoryAllPagesTests(unittest.TestCase):
    def setUp(self):
        self.pages = [
            page([("Agordo","9220001"),("Ala", "9220002")]),
            page([("Borgo","9220003"),("Cairo","9220004")])
        ]

    def test_valid_all_pages_has_exact_full_count_without_publishing(self):
        result = combine_pages(self.pages)
        self.assertEqual(result["reportedResultCount"], 4)
        self.assertEqual(result["parsedCandidateCount"], 4)
        self.assertEqual(result["quality"]["explicitCaiCodes"], 4)
        self.assertFalse(result["hasUnloadedPages"])
        self.assertFalse(result["publishable"])
        self.assertFalse(result["identityCoverageVerified"])
        self.assertEqual(result["paginationEvidence"]["pagesVisited"], 2)
        self.assertEqual(result["paginationEvidence"]["controlAriaLabel"], NEXT_ARIA)

    def test_official_result_count_is_strict(self):
        with self.assertRaisesRegex(ValueError, "Incomplete CAI"):
            combine_pages([self.pages[0]])
        partial = combine_pages([self.pages[0]], strict_complete=False)
        self.assertTrue(partial["hasUnloadedPages"])
        self.assertFalse(partial["publishable"])

    def test_no_repeat_page_or_duplicate_official_code(self):
        with self.assertRaisesRegex(ValueError, "Repeated CAI card"):
            combine_pages([self.pages[0], self.pages[0]])
        bad = copy.deepcopy(self.pages)
        bad[1]["entities"][0]["sourceIds"]["cai"]["codice"] = "9220001"
        with self.assertRaisesRegex(ValueError, "ID repeated"):
            combine_pages(bad)

    def test_mismatched_results_rejected(self):
        bad = copy.deepcopy(self.pages)
        bad[1]["reportedResultCount"] = 5
        with self.assertRaisesRegex(ValueError, "Unreliable"):
            combine_pages(bad)

    def test_reject_missing_code_and_no_artificial_coordinates(self):
        bad = copy.deepcopy(self.pages)
        bad[1]["entities"][0]["sourceIds"]["cai"] = None
        with self.assertRaisesRegex(ValueError, "lacks code"):
            combine_pages(bad)
        result = combine_pages(self.pages)
        self.assertEqual(result["quality"]["headOfficeCoordinates"], 0)
        self.assertTrue(all(x["headOffice"]["geo"] is None for x in result["entities"]))


if __name__ == "__main__":
    unittest.main()
