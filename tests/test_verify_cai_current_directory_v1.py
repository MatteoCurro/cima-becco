"""CAI current directory codes: G0 identity requires exact keyed national CAI match."""
import copy
import json
import unittest
from unittest.mock import patch

from scripts.verify_cai_current_directory_v1 import (
    select_candidates, crosscheck, run
)

NOW = "2026-11-29T06:15:50+00:00"
DETAIL = ("https://www.cai.it/sezioni-territoriali/"
          "sezioni-e-sottosezioni/sezione?codice=9220001")


def document():
    row = {
        "candidateId": "cai-directory-candidate:agordo-official",
        "name": "Agordo", "subtypeCandidate": "cai_section",
        "sourceIds": {"cai": {"tipo": "sezione", "codice": "9220001"}},
        "detailUrl": DETAIL, "checkedAt": NOW,
        "headOffice": {"addressReported":
                       "Piazzale Guglielmo Marconi, 13 Agordo (BL) 32021",
                       "geo": None},
        "quality": {"gate": "G0_candidate", "publishable": False}
    }
    return {
        "schemaVersion": "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1",
        "source": {
            "url": "https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/",
            "method": "official_public_browser_dom"},
        "checkedAt": NOW, "publishable": False,
        "reportedResultCount": 533, "parsedCandidateCount": 1,
        "hasUnloadedPages": True, "identityCoverageVerified": False,
        "quality": {"sourceAccessibleWithCards": True, "collisions": []},
        "entities": [row]
    }


def cai_record():
    return [
        {"class": "generiche", "titlePage": "SEZ. AGORDO",
         "contents": [{"title": "Anagrafica", "datas": [
             {"class": "regione", "value": "Veneto"},
             {"class": "fondazione", "value": "1910"},
             {"class": "email", "value": "agordo@cai.it"}
         ]}]},
        {"class": "indirizzi", "contents": [{"title": "Sede legale",
             "datas": [{"class": "indirizzo1",
                        "value": "Piazzale Guglielmo Marconi 13"}]}]}
    ]


class CurrentDirectoryCrosscheckTests(unittest.TestCase):
    def test_current_official_detail_can_be_checked_without_old_pdf(self):
        selected, missing = select_candidates(document(), code="9220001")
        self.assertEqual(len(selected), 1)
        self.assertEqual(missing, [])
        rec = crosscheck(selected[0], cai_record(), NOW)
        self.assertEqual(rec["organizationId"], "org:cai:sezione:9220001")
        self.assertEqual(rec["quality"]["gate"], "G0")
        self.assertFalse(rec["quality"]["publishable"])
        self.assertEqual(rec["identityEvidence"]["sourceCodeFrom"],
                         "current_CAI_public_directory")
        self.assertIsNone(rec["headOffice"]["geo"])

    def test_bounded_live_fetch_produces_staging_report(self):
        with patch("scripts.verify_cai_current_directory_v1.fetch",
                   return_value=(json.dumps(cai_record()).encode("utf-8"), {})):
            norm, report = run(document(), code="9220001", delay=0)
        self.assertEqual(len(norm["organizations"]), 1)
        self.assertEqual(report["verifiedCurrentKeyedIdentityCount"], 1)
        self.assertTrue(report["directoryHasUnloadedPages"])
        self.assertFalse(report["nationalCurrentCoverageVerified"])
        self.assertFalse(report["publishAllowed"])

    def test_reject_unverified_ids_missing_current_page(self):
        with self.assertRaises(ValueError):
            select_candidates(document(), code="9220008")
        bad = copy.deepcopy(document())
        bad["entities"][0]["detailUrl"] = "https://www.cai.it/?codice=9220001"
        with self.assertRaises(ValueError):
            select_candidates(bad)
        bad = copy.deepcopy(document())
        bad["entities"][0]["subtypeCandidate"] = "cai_subsection"
        with self.assertRaises(ValueError):
            select_candidates(bad)

    def test_duplicate_ids_are_not_two_separate_entities(self):
        bad = copy.deepcopy(document())
        repeated = copy.deepcopy(bad["entities"][0])
        repeated["candidateId"] = "cai-directory-candidate:other"
        bad["entities"].append(repeated)
        with self.assertRaisesRegex(ValueError, "Multiple directory cards"):
            select_candidates(bad)

    def test_wrong_cai_name_or_type_never_promoted(self):
        row = document()["entities"][0]
        bad = cai_record()
        bad[0]["titlePage"] = "SEZ. AGRATE"
        with self.assertRaisesRegex(ValueError, "mismatch"):
            crosscheck(row, bad, NOW)
        bad = cai_record()
        bad[0]["titlePage"] = "SOTTOSEZ. AGORDO"
        with self.assertRaisesRegex(ValueError, "subtype"):
            crosscheck(row, bad, NOW)


if __name__ == "__main__":
    unittest.main()
