"""Offline QA: CAI website source proof is not the same as source G0 identity."""
from datetime import datetime, timezone
import unittest

from scripts.probe_cai_independent_sites_v1 import assess, public_url, parse_visible, process, institutional_contact_links, official_network_candidate, same_section_scope, legal_street_civic_match, exact_cai_name_match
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
    def test_skip_published_identities_preserves_full_shard_accounting_without_requests(self):
        records=[record(0),record(1),record(2)]
        calls=[]
        def fetch(url):
            calls.append(url)
            return 'CAI Padova Via Gradenigo 10 Padova',url,[]
        result=process(records,0,3,fetcher=fetch,delay=0,
                       skip_ids={'org:cai:sezione:0','org:cai:sezione:1'})
        self.assertEqual(result['sourceCount'],3)
        self.assertEqual(len(result['records']),3)
        self.assertGreaterEqual(len(calls),1)
        self.assertTrue(all(x['status']=='published_G1_G2_proof_retained'
                            for x in result['records'][:2]))
        self.assertFalse(any(x.get('evidence') for x in result['records'][:2]))

    def test_bounded_partial_shards_can_skip_already_verified_without_losing_rows(self):
        records=[record(i) for i in range(4)]
        result=process(records,2,2,fetcher=lambda u:(_ for _ in ()).throw(
            AssertionError('Published sites must not be probed')),delay=0,
            skip_ids={'org:cai:sezione:2','org:cai:sezione:3'})
        self.assertEqual(result['offset'],2)
        self.assertEqual(result['sourceCount'],2)
        self.assertEqual({row['organizationId'] for row in result['records']},
                         {'org:cai:sezione:2','org:cai:sezione:3'})
    def test_contact_page_can_confirm_exact_office_same_official_site(self):
        rec = record(0)
        rec["websites"]=[{"url":"https://www.caipadova.it/"}]
        def fetch(url):
            if url == "https://www.caipadova.it/":
                return "CAI Padova, benvenuti", url, ["https://www.caipadova.it/contatti/"]
            if url == "https://www.caipadova.it/contatti/":
                return "La nostra sede è Via Gradenigo, 10, Padova", url, []
            raise AssertionError("Unexpected site crawler path: "+url)
        report=process([rec],0,1,fetcher=fetch,delay=0)
        row=report["records"][0]
        self.assertTrue(row["candidateG1Evidence"])
        self.assertEqual(row["contactPagesChecked"],1)
        self.assertEqual(row["evidence"]["sourceUrl"],"https://www.caipadova.it/")
        self.assertEqual(row["evidence"]["officeEvidenceUrl"],"https://www.caipadova.it/contatti/")

    def test_unrelated_site_link_cannot_confirm_office(self):
        rec = record(0)
        rec["websites"]=[{"url":"https://www.caipadova.it/"}]
        def fetch(url):
            return "CAI Padova", url, ["https://impostore.example/contatti/"]
        report=process([rec],0,1,fetcher=fetch,delay=0)
        self.assertIsNone(report["records"][0]["evidence"])
        self.assertEqual(report["records"][0]["contactPagesChecked"],0)

    def test_http_requires_fresh_https_crosscheck(self):
        rec = record(0)
        def fetch(url):
            if url.startswith("http://"):
                return "CAI Padova Via Gradenigo 10 Padova", url, []
            if url.startswith("https://"):
                return "CAI Padova Via Gradenigo 10 Padova", url, []
            raise AssertionError("Unexpected URL")
        report=process([rec],0,1,fetcher=fetch,delay=0)
        self.assertTrue(report["records"][0]["candidateG1Evidence"])
        self.assertTrue(report["records"][0]["evidence"]["sourceUrl"].startswith("https://"))

    def test_only_source_linked_same_host_contacts_are_followed(self):
        html=b'<a href="/contatti/">Contatti</a><a href="https://evil.test/contatti/">x</a><a href="/chi-siamo">Chi siamo</a><a href="/notizie/">Notizie</a><a href="/contatti/">Dup</a>'
        links=institutional_contact_links(html,"https://www.caipadova.it/")
        self.assertEqual(links,["https://www.caipadova.it/contatti/","https://www.caipadova.it/chi-siamo"])

    def test_national_previous_https_proofs_survive_transient_source_outage(self):
        g0={"organizations":[record(i) for i in range(533)]}
        shards=[{"schemaVersion":"CAI_G1_INDEPENDENT_SITE_SHARD_V1",
                 "publishAllowed":False, "sourceCount":min(50,533-offset),
                 "records":[{"organizationId":f"org:cai:sezione:{i}",
                             "evidence":None,"status":"site_unavailable_review"}
                            for i in range(offset,min(offset+50,533))]}
                for offset in range(0,533,50)]
        baseline={
            "organizations":[
                {"organizationId":"org:cai:sezione:0","identityVerified":True,
                 "headOfficeConfirmed":True,"officialSiteVerified":True,
                 "sourceUrl":"https://www.caipadova.it/"},
                {"organizationId":"org:cai:sezione:1","identityVerified":True,
                 "headOfficeConfirmed":True,"officialSiteVerified":True,
                 "sourceUrl":"http://www.caipadova.it/"}
            ]
        }
        result=aggregate(g0,shards,baseline)
        self.assertEqual(result["report"]["previousIndependentEvidenceRetained"],1)
        self.assertEqual(result["report"]["previousHttpWitnessesNotPromoted"],1)
        self.assertEqual(result["report"]["totalEvidenceRecords"],1)
        self.assertEqual(result["report"]["awaitingG1Review"],532)
        self.assertFalse(result["report"]["publishAllowed"])

    def test_missing_cai_website_can_be_verified_via_official_organization_network(self):
        rec=record(0)
        rec["websites"]=[]
        source=official_network_candidate(rec)
        self.assertEqual(source,"https://organizzazione.cai.it/sez-padova/")
        checked=[]
        def fetch(url):
            checked.append(url)
            return "Club Alpino Italiano Sezione di Padova Via Gradenigo 10 Padova",url,[]
        report=process([rec],0,1,fetcher=fetch,delay=0)
        self.assertEqual(checked,[source])
        self.assertTrue(report["records"][0]["candidateG1Evidence"])
        self.assertEqual(report["records"][0]["sourceWebsiteKind"],"institutional_network_candidate_verified")

    def test_official_slug_is_only_candidate_and_never_proof(self):
        rec=record(0)
        rec["websites"]=[]
        report=process([rec],0,1,
            fetcher=lambda url:("CAI Udine, Via Gradenigo 10 Padova",url,[]),delay=0)
        self.assertFalse(report["records"][0].get("candidateG1Evidence",False))
        self.assertIsNone(report["records"][0]["evidence"])

    def test_official_multisite_redirect_must_preserve_section_path(self):
        self.assertTrue(same_section_scope("https://organizzazione.cai.it/sez-padova/",
                                           "https://organizzazione.cai.it/sez-padova/contatti/"))
        self.assertFalse(same_section_scope("https://organizzazione.cai.it/sez-padova/",
                                            "https://organizzazione.cai.it/sez-udine/"))
        rec=record(0)
        rec["websites"]=[]
        report=process([rec],0,1,
            fetcher=lambda url:("Club Alpino Italiano Sezione di Padova Via Gradenigo 10 Padova",
                                "https://organizzazione.cai.it/sez-udine/",[]),delay=0)
        self.assertIsNone(report["records"][0]["evidence"])
        # Enforce section scope even when a fetch adapter is replaced.
        self.assertFalse(same_section_scope(official_network_candidate(rec),
                                            "https://organizzazione.cai.it/sez-udine/"))

    def test_official_address_presso_annotation_does_not_block_exact_civic(self):
        site="Club Alpino Italiano Sezione di Oggiono, Via Parini n. 76, Oggiono"
        row=record(0)
        row["name"]="OGGIONO"
        row["headOffice"]["addressLines"]=[
            "VIA PARINI 76 (presso Villa Sironi)", "OGGIONO - 23848 (LC)"]
        candidate=assess(row,site,AT,"https://organizzazione.cai.it/sez-oggiono/")
        self.assertTrue(candidate["candidateG1Evidence"])
        self.assertTrue(candidate["officeStreetCivicMatch"])

    def test_wrong_civic_and_road_never_passes_n_variation(self):
        self.assertFalse(legal_street_civic_match(
            "VIA PARINI 76 (presso Villa Sironi)","Via Parini n. 77, Oggiono"))
        self.assertFalse(legal_street_civic_match(
            "VIA PARINI 76","Via Garibaldi 76, Oggiono"))
        self.assertTrue(legal_street_civic_match(
            "PIAZZA VITTORIO EMANUELE 2/A","Piazza Vittorio Emanuele n. 2/A"))
        self.assertFalse(legal_street_civic_match(
            "VIA PARINI","Via Parini, Oggiono"))

    def test_only_specific_san_santa_name_abbreviation_accepted(self):
        self.assertTrue(exact_cai_name_match(
            "S. DONA DI PIAVE","Club Alpino Italiano Sezione di San Dona di Piave"))
        self.assertFalse(exact_cai_name_match(
            "S. DONA DI PIAVE","Club Alpino Italiano Sezione di Sanremo"))
        self.assertTrue(exact_cai_name_match(
            "VALDAGNO","CAI Sezione di Valdagno"))

    def test_second_declared_site_can_supply_verified_evidence(self):
        rec=record(0)
        rec["websites"]=[{"url":"https://old.example.org/"},{"url":"https://www.caipadova.it/"}]
        def fetch(url):
            if url=="https://www.caipadova.it/":
                return "CAI Padova Via Gradenigo 10 Padova",url,[]
            return "Pagina senza contatti",url,[]
        result=process([rec],0,1,fetcher=fetch,delay=0)
        self.assertTrue(result["records"][0]["candidateG1Evidence"])
        self.assertEqual(result["records"][0]["evidence"]["sourceUrl"],"https://www.caipadova.it/")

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
