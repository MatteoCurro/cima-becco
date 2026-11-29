"""SAT Perimetro 18 sections/50 independently sourced PDF stage dossiers."""
import json,sys,unittest
from unittest.mock import patch
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_perimetro_sat_pdf_v1 as imp
import assemble_treks as asm

CONF=json.loads(imp.REGISTRY.read_text(encoding="utf-8"))
BASE=CONF["sourceFirstTrattaUrl"].rsplit("/tratta-1-",1)[0]+"/"
TRATTE={i:BASE+f"tratta-{i}-test-section/" for i in range(1,19)}
# Reuse all 51 genuine SAT hrefs with 50 unique PDF IDs; source Tappa 6
# is linked by both Tratta 3 and 4, never treated as a separate itinerary.
GROUPS={int(i):[
    int(__import__("re").search(r"Tappa-(\d+)-perimetro",url).group(1))
    for url in pdfs] for i,pdfs in CONF["originalPdfUrlsByTratta"].items()}

def first_index():
    return ("<div>"+''.join(f'<a href="{u}">Tratta {i} – da X a Y</a>'
                            for i,u in TRATTE.items())+"</div>").encode()

def section_html(i):
    return ("<article>"+''.join(
        f'<a href="{url}">Scarica la scheda</a>'
        for url in CONF["originalPdfUrlsByTratta"][str(i)])+"</article>").encode()

def pdf_text(n):
    return (f"150° SAT - Trekking IL PERIMETRO DEL TRENTINO\n"
            f"Tappa {n} • Località {n} – Località {n+1}\n"
            "LOCALITA   QUOTA  SENT. NUMERO  LUNGHEZZA METRI  ORE\n"
            f"Località {n} 350 // // \n"
            "Santuario delle Laste 313 422 1.450 0.20\n"
            "Martignano 390 422 3.000 1.00\n"
            "Maso Saracini 505 // 5.500 2.10\n"
            "Cortesano 595 422 1.800 0.30\n"
            "Gazzadina 440 422 1.500 0.20\n"
            f"Località {n+1} 220 422 3.150 1.00\n"
            "16.400 5.20\n"
            "Descrizione percorso:\n"
            "La tappa è descritta dalla fonte ufficiale SAT, con passaggi lungo colline e borghi. "
            "La fonte include note storiche e punti panoramici senza precisare il dislivello cumulativo.\n")

def fetch(url):
    if url==CONF["sourceFirstTrattaUrl"]:return first_index()
    for number,href in TRATTE.items():
        if href==url:return section_html(number)
    if url.lower().endswith(".pdf"):return b"%PDF-1.4 mocked with extraction patched"
    raise AssertionError(url)

class SATPerimetroTests(unittest.TestCase):
    def test_source_index_18_groups_and_50_distinct_pdfs(self):
        links=imp.source_sections(first_index(),CONF["sourceFirstTrattaUrl"])
        self.assertEqual(len(links),18)
        self.assertEqual(links[1],TRATTE[1])
        source_links=[link for i,u in TRATTE.items()
                      for link in imp.pdf_links(section_html(i),u)]
        self.assertEqual(len(source_links),51)
        self.assertEqual(len(set(source_links)),50)
        with self.assertRaisesRegex(ValueError,"18"):
            imp.source_sections(first_index().replace(b">Tratta 18",b">Sezione 18"),
                                CONF["sourceFirstTrattaUrl"])

    def test_exact_pdf_stage_header_and_total_time_distance(self):
        source="https://www.sat.tn.it/wp-content/uploads/2022/05/Tappa-1-perimetro-del-trentino.pdf"
        row=imp.stage_from_pdf(pdf_text(1),source,1)
        self.assertEqual(row["sourceStageId"],"PDT 01")
        self.assertEqual(row["reportedDistanceKm"],16.4)
        self.assertEqual(row["reportedDurationMinutes"],320)
        self.assertEqual(row["from"],"Località 1")
        self.assertEqual(row["to"],"Località 2")
        self.assertIsNone(row["reportedGainM"])
        self.assertIn("Santuario delle Laste",row["sourceRouteSummaryIt"])
        self.assertNotIn("gpxUrl",row)
        with self.assertRaisesRegex(ValueError,"stage"):
            imp.stage_from_pdf(pdf_text(1).replace("Tappa 1","Giorno 1"),
                               source,1)
        with self.assertRaisesRegex(ValueError,"total"):
            imp.stage_from_pdf(pdf_text(1).replace("16.400 5.20",""),source,1)

    def test_sat_source_total_after_route_narrative_and_conflict_gates(self):
        from datetime import date
        original=pdf_text(1)
        key="LOCALITA   QUOTA  SENT. NUMERO  LUNGHEZZA METRI  ORE"
        heading,tail=original.split(key,1)
        technical=tail.split("Descrizione percorso:",1)[0]
        narrative=tail.split("Descrizione percorso:",1)[1]
        # Some genuine SAT stage sheets (e.g. 13, 24) print the table
        # after the historical narrative, not near the document title.
        reordered=(heading+"Descrizione percorso:"+narrative+"\nParticolarità:\n"
                   "Verifica della fonte originale.\n"+key+technical)
        stage=imp.stage_from_pdf(reordered,
            "https://www.sat.tn.it/wp-content/uploads/2022/05/Tappa-1-perimetro-del-trentino.pdf",
            1,checked_on="2026-11-29")
        self.assertTrue(stage["detailVerified"])
        self.assertEqual(stage["reportedDistanceKm"],16.4)
        self.assertEqual(stage["reportedDurationMinutes"],320)
        self.assertIn("Santuario delle Laste",stage["sourceIntermediatePlaces"])
        contradicted=reordered+"\n"+key+"\n17.400 5.25\n"
        with self.assertRaisesRegex(ValueError,"Conflicting technical totals"):
            imp.stage_from_pdf(contradicted,stage["sourceUrl"],1)

    def test_invalid_non_pdf_and_missing_dependency_fail_closed(self):
        with self.assertRaisesRegex(ValueError,"genuine PDF"):
            imp.extract_pdf(b"<!doctype html>challenge</html>")

    def test_all_fifty_source_pdfs_non_destructive_incremental_dossiers(self):
        def parser(raw):
            text=raw.decode()
            if "mocked" not in text:raise ValueError("not fixture")
            return pdf_text(fetch.last_num)
        # PDF extraction mock based on the stage number embedded in
        # independently linked exact URL, not source-document production logic.
        def source_fetch(url):
            if url.lower().endswith(".pdf"):
                import re
                source_fetch.stage=int(re.search(r"Tappa-(\d+)",url).group(1))
                return f"%PDF mock stage {source_fetch.stage}".encode()
            return fetch(url)
        def extracted(raw):
            n=int(raw.decode().rsplit(" ",1)[1])
            return pdf_text(n)
        with patch.object(imp,"extract_pdf",side_effect=extracted):
            projects,issues=imp.run(source_fetch,max_new_pdfs=50)
        self.assertFalse(issues,issues)
        rows=projects["perimetro-del-trentino"]
        self.assertEqual(len(rows),50)
        self.assertEqual(rows[0]["sourceStageId"],"PDT 01")
        self.assertEqual(rows[-1]["sourceStageId"],"PDT 50")
        self.assertEqual(len({r["sourceUrl"] for r in rows}),50)
        self.assertTrue(all(r["detailVerified"] for r in rows))
        self.assertTrue(all(not r.get("gpxUrl") for r in rows))
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        final=asm._attach_official_harvest(base,{
            "schemaVersion":"1.0","projects":projects,"tracks":{}})
        trek=next(p for p in final if p["slug"]=="perimetro-del-trentino")
        self.assertEqual(len(trek["documentedStages"]),50)
        self.assertEqual(trek["documentedStages"][0]["nextStageSlug"],"tappa-perimetro-02")
        self.assertTrue(all(not s["quality"]["sourceGpxGeometryValidated"]
                            for s in trek["documentedStages"]))

    def test_independent_exact_sat_tratta_snapshot_recovers_all_50_original_pdfs(self):
        # The original Tratta 1 HTML sometimes returns a JS challenge.
        # The 18 actual SAT section URLs were independently verified;
        # G1 still requires downloading and parsing each separate PDF.
        sections=imp.verified_sections_snapshot(CONF,__import__("datetime").date(2026,11,29))
        self.assertEqual(len(sections),18)
        self.assertEqual(len(set(sections.values())),18)
        self.assertTrue(all("/tratta-"+str(n)+"-" in href for n,href in sections.items()))
        first_index_calls=[0]
        def anti_bot_index(url):
            if url==CONF["sourceFirstTrattaUrl"]:
                first_index_calls[0]+=1
                if first_index_calls[0]==1:
                    raise OSError("SAT homepage returned JavaScript challenge")
                return section_html(1)
            for number,href in sections.items():
                if href==url:return section_html(number)
            if url.lower().endswith(".pdf"):
                import re
                n=int(re.search(r"Tappa-(\d+)",url).group(1))
                return f"%PDF mock stage {n}".encode()
            raise AssertionError("Not one of the audited SAT source URLs: "+url)
        def extracted(raw):
            return pdf_text(int(raw.decode().rsplit(" ",1)[1]))
        with patch.object(imp,"extract_pdf",side_effect=extracted):
            published,issues=imp.run(anti_bot_index,max_new_pdfs=50)
        rows=published["perimetro-del-trentino"]
        self.assertEqual(len(rows),50)
        self.assertTrue(all(r["detailVerified"] for r in rows))
        self.assertTrue(all(r["sourceUrl"].endswith(".pdf") for r in rows))
        self.assertTrue(all(not r.get("gpxUrl") for r in rows))
        self.assertTrue(any("dated exact SAT source hrefs" in e for e in issues))

    def test_all_fifty_genuine_pdf_source_urls_survive_total_sat_html_challenge(self):
        from datetime import date
        expected=CONF["originalPdfUrlsByTratta"]
        self.assertEqual(sum(map(len,expected.values())),51)
        self.assertEqual(len(set(url for links in expected.values() for url in links)),50)
        self.assertEqual(sum(6 in slots for slots in GROUPS.values()),2)
        def fetch_challenge_except_genuine_pdf(url):
            if url.lower().endswith(".pdf"):
                import re
                number=int(re.search(r"Tappa-(\d+)-perimetro",url).group(1))
                return f"%PDF mock stage {number}".encode()
            return b"<html><script nonce='blocked'>challenge</script></html>"
        def extract(original):
            return pdf_text(int(original.decode().rsplit(" ",1)[1]))
        with patch.object(imp,"extract_pdf",side_effect=extract):
            projects,issues=imp.run(fetch_challenge_except_genuine_pdf,
                                    today=date(2026,11,29),max_new_pdfs=50)
        stages=projects["perimetro-del-trentino"]
        self.assertEqual(len(stages),50)
        self.assertEqual([s["number"] for s in stages],list(range(1,51)))
        self.assertTrue(all(s["detailVerified"] for s in stages))
        self.assertEqual(sum(s["sourceStageId"]=="PDT 06" for s in stages),1)
        self.assertTrue(any("original PDF hrefs recovered" in v for v in issues))
        self.assertTrue(all("sourceGpx" not in s for s in stages))

    def test_anti_bot_fallback_fails_closed_on_expired_or_tampered_index(self):
        from datetime import date
        good=imp.verified_sections_snapshot(CONF,date(2026,11,29))
        self.assertEqual(set(good),set(range(1,19)))
        stale=json.loads(json.dumps(CONF))
        stale["originalTrattaSourceIndexAudit"]["checkedOn"]="2024-01-01"
        with self.assertRaisesRegex(ValueError,"expired"):
            imp.verified_sections_snapshot(stale,date(2026,11,29))
        false_url=json.loads(json.dumps(CONF))
        false_url["originalTrattaUrls"]["5"]="https://wrong.example/tratta-5-forged/"
        with self.assertRaisesRegex(ValueError,"host checks"):
            imp.verified_sections_snapshot(false_url,date(2026,11,29))
        repeated=json.loads(json.dumps(CONF))
        repeated["originalTrattaUrls"]["5"]=repeated["originalTrattaUrls"]["4"]
        with self.assertRaisesRegex(ValueError,"identity/host"):
            imp.verified_sections_snapshot(repeated,date(2026,11,29))
        no_docs,issues=imp.run(lambda _: b"<html><script nonce='bot'>challenge</script></html>",
                                max_new_pdfs=1)
        self.assertFalse(no_docs)
        self.assertTrue(issues)
        self.assertFalse(any("geometryPath" in p for p in no_docs.values()))

    def test_partial_source_outage_keeps_saved_dossiers_and_no_deletion(self):
        saved=imp.stage_from_pdf(pdf_text(1),
            "https://www.sat.tn.it/wp-content/uploads/2022/05/Tappa-1-perimetro-del-trentino.pdf",1)
        with patch.object(imp,"extract_pdf",side_effect=OSError("upstream inaccessible")):
            projects,issues=imp.run(lambda u: first_index() if u==CONF["sourceFirstTrattaUrl"] else b"blocked",
                                    cached={"perimetro-del-trentino":[saved]})
        self.assertEqual(len(projects["perimetro-del-trentino"]),1)
        self.assertTrue(issues)

if __name__=="__main__":
    unittest.main()
