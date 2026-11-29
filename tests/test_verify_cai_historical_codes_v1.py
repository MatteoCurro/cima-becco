"""Historical CAI code reconciliation: explicit identifiers only and source match."""
import unittest
from unittest.mock import patch

from scripts.verify_cai_historical_codes_v1 import bounded_candidates, compare_live, run
from scripts.discover_cai_social_report_codes_v1 import SOURCE

TS="2026-11-29T14:30:00+00:00"
CAND={"tipo":"sezione","codice":"9220008","expectedName":"PADOVA",
      "regionHistorical":"VENETO","historicalSource":SOURCE,
      "referenceYear":2023,"currentIdentityVerified":False}
CATALOG={"schemaVersion":"CAI_HISTORICAL_SECTION_CODES_V1","sourceYear":2023,
         "quality":{"looksNational":True},"nationalCurrentCoverageVerified":False,
         "candidates":[CAND]}

def api():
    return [{"class":"generiche","titlePage":"SEZ. PADOVA","contents":[{
        "datas":[{"class":"fondazione","value":"1908"},
                 {"class":"regione","value":"Veneto"}]}]},
        {"class":"indirizzi","contents":[{"title":"Sede legale",
        "datas":[{"class":"indirizzo1","value":"Via Gradenigo 10"}]}]}]


class VerifyTests(unittest.TestCase):
    def test_list_requires_historical_provenance_and_known_id(self):
        selected=bounded_candidates(CATALOG,code="9220008")
        self.assertEqual(selected,[CAND])
        with self.assertRaisesRegex(ValueError,"Unknown or ambiguous"):
            bounded_candidates(CATALOG,code="9220009")
        bad=dict(CATALOG,sourceYear=2026)
        with self.assertRaises(ValueError):bounded_candidates(bad,code="9220008")
        wrong=dict(CAND,historicalSource="https://example.invalid")
        with self.assertRaises(ValueError):
            bounded_candidates(dict(CATALOG,candidates=[wrong]),code="9220008")

    def test_crosscheck_normalizes_exact_cai_keyed_identity(self):
        rec=compare_live(CAND,api(),TS)
        self.assertEqual(rec["organizationId"],"org:cai:sezione:9220008")
        self.assertEqual(rec["name"],"PADOVA".title())
        self.assertEqual(rec["quality"]["gate"],"G0")
        self.assertTrue(rec["identityEvidence"]["verifiedAgainstCurrentKeyedApiAt"])

    def test_different_section_title_fails_closed(self):
        wrong=api()
        wrong[0]["titlePage"]="SEZ. MESTRE"
        with self.assertRaisesRegex(ValueError,"mismatch"):
            compare_live(CAND,wrong,TS)

    def test_http_errors_review_only_not_fake_records(self):
        with patch("scripts.verify_cai_historical_codes_v1.fetch",
                   side_effect=RuntimeError("HTTP 403")):
            norm,report=run(CATALOG,code="9220008",delay=0)
        self.assertEqual(norm["organizations"],[])
        self.assertEqual(report["unverified"],1)
        self.assertFalse(report["publishAllowed"])
        self.assertFalse(report["nationalCoverageVerified"])

if __name__=="__main__":unittest.main()
