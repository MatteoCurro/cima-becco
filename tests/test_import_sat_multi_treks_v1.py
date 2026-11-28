"""Conservative SAT source-table fact and individual GPX matching regression."""
import json,sys,unittest
from pathlib import Path
from html import escape

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_sat_multi_treks_v1 as sat
import assemble_treks as asm

DOC=json.loads(sat.REGISTRY.read_text(encoding="utf-8"))

def table(header,rows):
    return "<table><tr>"+''.join(f"<th>{escape(c)}</th>" for c in header)+"</tr>"+''.join(
        "<tr>"+''.join(f"<td>{escape(str(c))}</td>" for c in row)+"</tr>" for row in rows)+"</table>"

def stage_rows(project,items):
    rows=[]
    for stage in items:
        if stage["type"]=="documented_variant":
            continue
        label=f"Da {stage['from']} a {stage['to']}"
        if project=="itinerario-marchetti":
            gain=stage.get("reportedGainM")
            loss=stage.get("reportedLossM")
            displ=f"+{gain}"+(f"/-{loss}" if loss is not None else "")
            t=(f"{stage['reportedDurationMinMinutes']//60:02d}:00/"
                f"{stage['reportedDurationMaxMinutes']//60:02d}:00"
                if stage.get("reportedDurationMinMinutes") else
                f"{stage['reportedDurationMinutes']//60:02d}:00")
            rows.append([stage["number"],label,displ,t,stage["reportedDifficulty"]])
        else:
            k=stage["reportedDistanceKm"]
            m=stage["reportedDurationMinutes"]
            rows.append([stage["number"],label,"123-456",str(k).replace(".",","),
                         stage["reportedGainM"],stage["reportedLossM"],f"{m//60}.{m%60:02d}"])
    return rows

def fixture(project,conf):
    rows=conf["rows"]
    if project=="alta-via-del-porfido":
        doc=table(["Tappe","Descrizione Tappe","Quota","distanze km",
                   "disl +","disl -","tempi effettivi"],stage_rows(project,rows))
        doc+="<h4>TAPPA 4 - Variante Malga Prese-Val Portela</h4>"
        doc+="<p>17.230 | 7:00 | 7:05</p>"
        labels=[("AVP %02d"%i,f"SCARICA TRACCIATO TAPPA {i}") for i in range(1,5)]
        labels.append(("AVP 04V1","SCARICA TRACCIATO VARIANTE TAPPA 4"))
    elif project=="sentiero-san-vili":
        doc=table(["Tappa","Descrizione tappa","quota min-max","distanze",
            "disl +","disl -","tempi effettivi"],
            stage_rows(project,[x for x in rows if x.get("sourceSubroute")=="basso"]))
        doc+=table(["Tappa","Descrizione tappa","quota min-max","distanze",
            "disl +","disl -","tempi effettivi"],
            [[r["number"],"Da "+r["from"]+" a "+r["to"],"123-456",
              str(r["reportedDistanceKm"]).replace(".",","),
              r["reportedGainM"],r["reportedLossM"],
              f"{r['reportedDurationMinutes']//60}.{r['reportedDurationMinutes']%60:02d}"]
              for r in rows if r.get("sourceSubroute")=="alto"])
        doc+="<p>singole tappe del sentiero San Vili Basso:</p>"
        labels=[(f"SVB {i:02d}",f"SCARICA TRACCIATO {i}") for i in range(1,7)]
        labels.append(("","SEPARATOR"))
        labels.extend((f"SVA {i:02d}",f"SCARICA TRACCIATO {i}") for i in range(1,6))
    else:
        doc=table(["Tappa","Descrizione tappa","dislivello m","tempi effettivi",
                   "difficoltà"],stage_rows(project,rows))
        labels=[(f"MAR {i:02d}",f"SCARICA TRACCIATO TAPPA {i}") for i in range(1,5)]
    for sid,label in labels:
        if not sid:
            doc+="<p>singole tappe del sentiero San Vili Alto:</p>"
        else:
            doc+=f'<a href="https://sentieri.sat.tn.it/test/{sid.replace(" ","-")}.gpx">{label}</a>'
    return ("<html>"+doc+"</html>").encode()

class SatMultiTreksTest(unittest.TestCase):
    def test_all_three_official_table_scopes_source_urls_and_per_stage_gpx(self):
        def fetch(url):
            for project,conf in DOC["projects"].items():
                if url==conf["sourceUrl"]:return fixture(project,conf)
            raise AssertionError("Unexpected official source: "+url)
        projects,issues=sat.run(fetch)
        self.assertEqual(len(issues),1,issues)
        self.assertIn("SVA 04",issues[0])
        self.assertEqual(len(projects["alta-via-del-porfido"]),5)
        self.assertEqual(len(projects["sentiero-san-vili"]),11)
        self.assertEqual(len(projects["itinerario-marchetti"]),4)
        self.assertTrue(all(x.get("detailVerified") for slug,rows in projects.items()
              for x in rows if x["sourceStageId"]!="SVA 04"))
        alto4=next(x for x in projects["sentiero-san-vili"] if x["sourceStageId"]=="SVA 04")
        self.assertFalse(alto4["detailVerified"])
        self.assertTrue(alto4["reviewRequired"])
        self.assertFalse(alto4.get("gpxUrl"))
        self.assertTrue(all(x["gpxUrl"].startswith("https://sentieri.sat.tn.it/")
            for rows in projects.values() for x in rows if x.get("detailVerified")))
        self.assertEqual(projects["alta-via-del-porfido"][0]["reportedDurationMinutes"],210)

    def test_source_alias_and_porfido_variant_typography_are_verified_not_guessed(self):
        row=next(x for x in DOC["projects"]["sentiero-san-vili"]["rows"]
                 if x["sourceStageId"]=="SVB 03")
        table=[str(row["number"]),
               "da Due Laghi a S. Lorenzo in Banale",
               "250-730","15,2","764","282","5.10"]
        ok,reason=sat.verify_row(row,table,"sentiero-san-vili")
        self.assertTrue(ok,reason)
        self.assertTrue(sat.variant4("TAPPA 4 – Variante Malga Prese-Val Portela "
                                     "17.230 7:00"))
        self.assertFalse(sat.variant4("TAPPA 4 – Variante Malga Prese-Val Portela "
                                      "15.230 7:00"))

    def test_wrong_snapshot_metrics_block_a_source_stage_and_keep_prior(self):
        def fetch(url):
            for project,conf in DOC["projects"].items():
                if url==conf["sourceUrl"]:
                    html=fixture(project,conf)
                    if project=="alta-via-del-porfido":
                        html=html.replace(b"8,38",b"98,38")
                    return html
            raise AssertionError(url)
        projects,issues=sat.run(fetch)
        p=next(x for x in projects["alta-via-del-porfido"] if x["sourceStageId"]=="AVP 01")
        self.assertFalse(p["detailVerified"])
        self.assertFalse(p.get("gpxUrl"))
        self.assertTrue(any("AVP 01" in s for s in issues))

    def test_join_publishes_g1_only_and_keeps_alternative_sequence(self):
        def fetch(url):
            for project,conf in DOC["projects"].items():
                if url==conf["sourceUrl"]:return fixture(project,conf)
            raise AssertionError(url)
        harvested,_=sat.run(fetch)
        reg=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        stages=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        parents=asm.build([],reg,stages)
        result=asm._attach_official_harvest(parents,
                    {"schemaVersion":"1.0","projects":harvested,"tracks":{}})
        porf=next(p for p in result if p["slug"]=="alta-via-del-porfido")
        vili=next(p for p in result if p["slug"]=="sentiero-san-vili")
        march=next(p for p in result if p["slug"]=="itinerario-marchetti")
        self.assertEqual(len(porf["documentedStages"]),4)
        self.assertEqual(len(porf["documentedVariants"]),1)
        self.assertEqual(len(vili["documentedStages"]),6)
        self.assertEqual(len(vili["documentedVariants"]),4)
        self.assertEqual(len(march["documentedStages"]),4)
        self.assertEqual(vili["documentedVariants"][0]["nextStageSlug"],
                         vili["documentedVariants"][1]["slug"])
        self.assertTrue(all(not x["quality"]["sourceGpxGeometryValidated"]
           for x in march["documentedStages"]))
        self.assertEqual(march["documentedStages"][1]["reportedDifficulty"],"EEA")
        self.assertIn("ghiacciaio",march["documentedStages"][1]["sourceReview"])

    def test_audited_source_snapshot_survives_sat_js_challenge_without_fabricated_geometry(self):
        # Actual GitHub-hosted runners receive HTML anti-bot scripts instead of
        # SAT source tables. Exact links were audited separately on 28/11/2026.
        challenge=(b'<!DOCTYPE html><html lang="en"><head>'
                   b'<script nonce="example">challenge</script></head></html>')
        projects,issues=sat.run(lambda _:challenge)
        self.assertEqual(set(projects),set(DOC["projects"]))
        self.assertEqual(len(projects["alta-via-del-porfido"]),5)
        self.assertEqual(len(projects["sentiero-san-vili"]),11)
        self.assertEqual(len(projects["itinerario-marchetti"]),4)
        self.assertEqual(sum(bool(x.get("detailVerified")) for r in projects.values()
                             for x in r),19)
        self.assertTrue(all(x.get("sourceFactsMethod")==
                  "manual_official_SAT_source_row_review"
                  for r in projects.values() for x in r))
        self.assertTrue(all("geometryPath" not in x
                            for r in projects.values() for x in r))
        self.assertEqual(len(issues),3)
        self.assertTrue(all("JS challenge" in error for error in issues))
        conflict=next(x for x in projects["sentiero-san-vili"]
                      if x["sourceStageId"]=="SVA 04")
        self.assertFalse(conflict["detailVerified"])
        self.assertNotIn("gpxUrl", conflict)

    def test_uncached_failure_does_not_erase_verified_source_metadata(self):
        sample=DOC["projects"]["itinerario-marchetti"]["rows"][0]
        stored={**sample,"detailVerified":True,"detailCheckedOn":"2026-01-01",
                "gpxUrl":"https://sentieri.sat.tn.it/test/MAR-01.gpx"}
        def fail(url):raise OSError("network unavailable")
        results,issues=sat.run(fail,{"itinerario-marchetti":[stored]})
        self.assertEqual(results["itinerario-marchetti"][0]["gpxUrl"],stored["gpxUrl"])
        self.assertTrue(issues)

if __name__=="__main__":
    unittest.main()
