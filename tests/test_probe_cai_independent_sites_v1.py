"""Offline QA: CAI website source proof is not the same as source G0 identity."""
from datetime import datetime, timezone
import unittest

from scripts.probe_cai_independent_sites_v1 import assess, public_url, parse_visible, process
from scripts.aggregate_cai_site_evidence_v1 import aggregate

AT="2026-11-29T09:30:00+00:00"

def record(num):
    return {
        "id":f"org:cai:sezione:{num}",
        "organizationId":f"org:cai:sezione:{num}",
        "name":"PADOVA" if num==0 else f"SEZIONE {num}",
        "sourceIds":{"cai":{"tipo":"sezione","codice":str(num)}},
        "headOffice":{"addressLines":["VIA GRADENIGO 10","PADOVA - 35131 (PD)"]},
        "websites":[{"url":"http://www.caipadova.it"}]
    }

class IndependentSiteTests(unittest.TestCase):
    def test_safe_url_validation(self):
        self.assertTrue(public_url("http://www.caipadova.it"))
        self.assertFalse(public_url("http://localhost/internal"))
        self.assertFalse(public_url("http://127.0.0.1/admin"))
        self.assertFalse(public_url("https://user:password@official.it"))
        self.assertFalse(public_url("ftp://example.org"))
    def test_visible_html_excludes_scripts(self):
        self.assertEqual(parse_visible(b"<html><script>CAI fake text</script><h1>CAI PADOVA</h1></html>").strip(),
                         "CAI PADOVA")
    def test_strict_independent_identity_and_office(self):
        proof=assess(record(0),"Club Alpino Italiano CAI Padova Via Gradenigo, 10 - Padova",
                     AT,"https://www.caipadova.it")
        self.assertTrue(proof["nameMatch"])
        self.assertTrue(proof["officeStreetCivicMatch"])
        self.assertTrue(proof["candidateG1Evidence"])
        self.assertFalse(proof["evidence"]["historyFactsVerified"])
        self.assertIsNone(proof["evidence"]["editorial"])
    def test_name_only_never_promotes(self):
        out=assess(record(0),"Benvenuti in CAI Padova! Informazioni sui corsi.",AT,
                   "http://www.caipadova.it")
        self.assertFalse(out["candidateG1Evidence"])
        self.assertIsNone(out["evidence"])
    def test_wrong_city_road_blocked(self):
        out=assess(record(0),"CAI Padova, Via Gradenigo 11, Verona",AT,
                   "https://www.caipadova.it")
        self.assertFalse(out["candidateG1Evidence"])
    def test_partial_failures_preserved(self):
        records=[record(0),record(1)]
        report=process(records,0,50,fetcher=lambda u:("CAI PADOVA Via Gradenigo 10 Padova",u),delay=0)
        self.assertEqual(len(report["records"]),2)
        self.assertEqual(report["sourceCount"],2)
        self.assertFalse(report["publishAllowed"])
        self.assertEqual(report["records"][0]["status"],"strict_G1_candidate")
    def test_national_aggregation_gate(self):
        g0={"organizations":[record(i) for i in range(533)]}
        parts=[{"schemaVersion":"CAI_G1_INDEPENDENT_SITE_SHARD_V1",
                "publishAllowed":False,"sourceCount":50 if offset<500 else 33,
                "records":[{"organizationId":f"org:cai:sezione:{i}",
                            "evidence":None,"status":"site_checked_unconfirmed"}
                           for i in range(offset,min(offset+50,533))]}
               for offset in range(0,533,50)]
        merged=aggregate(g0,parts)
        self.assertEqual(merged["report"]["g0Verified"],533)
        self.assertEqual(merged["report"]["awaitingG1Review"],533)
        self.assertFalse(merged["report"]["publishAllowed"])
        parts[-1]["records"]=parts[-1]["records"][:-1]
        with self.assertRaisesRegex(ValueError,"Shard count"):
            aggregate(g0,parts)

if __name__=="__main__":
    unittest.main()
