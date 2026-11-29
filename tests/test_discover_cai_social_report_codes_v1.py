"""Parser contract: historical CAI PDF codes do not imply current organizations."""
import unittest
from scripts.discover_cai_social_report_codes_v1 import parse_text

class HistoricalCaiTests(unittest.TestCase):
    def test_parses_published_code_name_region_only(self):
        sample = """
SEZIONE_CODICE  SEZIONE_NOME  REGIONE  BENEMERITO  FAMILIARE  TOTALE SOCI
9220008  SEZ. PADOVA  VENETO  12  200  1000
9220012  SEZ. AGORDO  VENETO  10  150  600
9220012  SEZ. AGORDO  VENETO  10  150  600
9220013  SOTTOSEZ. PROVA VENETO  1  3  4
NOT A CODE  SEZ. VICENZA VENETO
01234  SEZ. WRONG VENETO
"""
        vals,counts=parse_text(sample)
        self.assertEqual([v["codice"] for v in vals],["9220008","9220012"])
        self.assertTrue(counts["includesPadovaCode"])
        self.assertEqual(counts["matchingRows"],3)
        self.assertEqual(counts["conflicts"],[])
        self.assertFalse(any("Soci" in str(v) or "TOTALE" in str(v) for v in vals))
        self.assertTrue(all(v["currentIdentityVerified"] is False for v in vals))

    def test_conflicting_names_detected(self):
        _, quality=parse_text("9220008 SEZ. PADOVA VENETO 10\\n9220008 SEZ. PAVIA LOMBARDIA 11")
        self.assertEqual(quality["conflicts"],["9220008"])

    def test_does_not_infer_codes_from_membership_figures(self):
        vals,quality=parse_text("SEZIONE_CODICE SEZIONE_NOME REGIONE TOTALE SOCI\\n"
            "2023 1000 2000\\nTOTALE 1234567 VENETO\\n"
            "123456789 1234567 2000 PIEMONTE\\n")
        self.assertEqual(vals,[])
        self.assertEqual(quality["uniquePublishedCodes"],0)

if __name__=="__main__":unittest.main()
