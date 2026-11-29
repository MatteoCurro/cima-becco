"""Frassati 7+1 SAT summary metrics and GPX, Pastori 6 narrative stage facts."""
import json,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_frassati_pastori_v1 as imp
import assemble_treks as asm
REG=json.loads(imp.REGISTRY.read_text(encoding="utf-8"))
FR=REG["projects"]["sentiero-frassati-trentino"]
PA=REG["projects"]["alta-via-dei-pastori"]

def frassati_html():
    body="<html>"
    for variant in (False,True):
        head=["Tappa","Descrizione tappa","quota min-max","distanze",
              "disl +","disl -","tempi effettivi"]
        body+="<table><tr>"+''.join(f"<th>{h}</th>" for h in head)+"</tr>"
        for r in FR["rows"][:7]:
            a=FR["rows"][-1] if variant and r["number"]==7 else r
            ascent=a.get("reportedGainM")
            if ascent is None:ascent=250
            m=a["reportedDurationMinutes"]
            body+=("<tr>"+''.join(f"<td>{v}</td>" for v in (
                a["number"],a["sourceSummaryDescription"],"100-200",
                a["reportedDistanceKm"],ascent,a["reportedLossM"],
                f"{m//60:02d}:{m%60:02d}"))+"</tr>")
        body+="</table>"
    for r in FR["rows"]:
        label=("SCARICA TRACCIATO VARIANTE TAPPA 7"
               if r["type"]=="documented_variant" else
               f"SCARICA TRACCIATO TAPPA {r['number']}")
        body+=f'<a href="{r["sourceGpxUrl"]}">{label}</a>'
    return (body+"</html>").encode()

def pastori_html():
    body="<html>"
    for row in PA["rows"]:
        body+=f"<h4>{row['sourcePublishedHeading']}</h4>"
        for waypoint in row["sourceIntermediatePlaces"]:
            body+=f"<p>Si attraversa {waypoint} lungo l'Alta Via dei Pastori</p>"
        for cai in row["sourceCaiSentieri"]:
            body+=f"<p>Sentiero CAI {cai}</p>"
    return (body+"</html>").encode()

class TrekBranchTests(unittest.TestCase):
    def test_frassati_main_seven_and_eighth_alternative_with_exact_original_gpx(self):
        records=imp.verify_frassati(frassati_html(),FR)
        self.assertEqual(len(records),8)
        self.assertEqual(sum(r["type"]=="source_published_stage" for r in records),7)
        self.assertEqual(sum(r["type"]=="documented_variant" for r in records),1)
        self.assertEqual(len({r["gpxUrl"] for r in records}),8)
        self.assertTrue(all(r["detailVerified"] for r in records))
        self.assertTrue(all("geometryPath" not in r for r in records))
        variant=records[-1]
        self.assertEqual(variant["mainStageSlug"],"tappa-frassati-07")
        self.assertIsNone(variant["reportedGainM"])
        self.assertEqual(variant["sourceGainConflicting"],[250,280])
        self.assertEqual(records[0]["reportedDistanceKm"],5.9)
        self.assertEqual(records[1]["reportedDurationMinutes"],520)

    def test_changed_source_stage_metrics_or_gpx_must_fail_closed(self):
        with self.assertRaisesRegex(ValueError,"technical metrics disagree"):
            imp.verify_frassati(frassati_html().replace(b"5.9</td>",b"9.9</td>"),FR)
        with self.assertRaisesRegex(ValueError,"GPX URL changed"):
            imp.verify_frassati(frassati_html().replace(b"sf01.gpx",b"sf08.gpx"),FR)

    def test_pastori_six_narratives_waypoints_and_cai_references(self):
        rows=imp.verify_pastori(pastori_html(),PA)
        self.assertEqual(len(rows),6)
        self.assertEqual(rows[0]["from"],"Bogo")
        self.assertEqual(rows[5]["to"],"Chiesa di San Simon")
        self.assertEqual(rows[3]["sourceAlternativeEnd"],"Baita dei Cacciatori")
        self.assertTrue(all(r["sourceWaypointNamesVerified"]>=2 for r in rows))
        self.assertTrue(all(r["sourceCaiRefsVerified"]>=1 for r in rows))
        self.assertFalse(any(r.get("gpxUrl") for r in rows))
        self.assertTrue(all(r["reportedDistanceKm"] is None for r in rows))

    def test_pastori_bad_heading_or_missing_waypoints_do_not_become_g1(self):
        with self.assertRaisesRegex(ValueError,"headline"):
            imp.verify_pastori(pastori_html().replace(
                b"Tappa 5 Baita Col Mont",b"Tappa 5 Baita Errore"),PA)
        with self.assertRaisesRegex(ValueError,"waypoints"):
            imp.verify_pastori(pastori_html().replace(
                b"<p>Si attraversa Malga Campigat lungo l'Alta Via dei Pastori</p>",b"")
                .replace(b"<p>Si attraversa Malga dei Caoz lungo l'Alta Via dei Pastori</p>",b"")
                .replace(b"<p>Si attraversa Casera Rudefin Alta lungo l'Alta Via dei Pastori</p>",b""),PA)

    def test_source_challenge_uses_dated_independent_snapshot(self):
        html=b'<!DOCTYPE html><html lang="en"><script nonce="x"></script></html>'
        projects,errors=imp.run(lambda _:html)
        self.assertEqual(set(projects),{"alta-via-dei-pastori","sentiero-frassati-trentino"})
        self.assertEqual(len(projects["alta-via-dei-pastori"]),6)
        self.assertEqual(len(projects["sentiero-frassati-trentino"]),8)
        self.assertTrue(all(x.get("sourceFetchDegraded") for xs in projects.values() for x in xs))
        self.assertEqual(len(errors),2)

    def test_atlas_7_plus_one_frassati_and_6_pastori_with_real_seo_passages(self):
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        rows={"sentiero-frassati-trentino":imp.verify_frassati(frassati_html(),FR),
              "alta-via-dei-pastori":imp.verify_pastori(pastori_html(),PA)}
        result=asm._attach_official_harvest(base,{
            "schemaVersion":"1.0","projects":rows,"tracks":{}})
        fr=next(x for x in result if x["slug"]=="sentiero-frassati-trentino")
        pa=next(x for x in result if x["slug"]=="alta-via-dei-pastori")
        self.assertEqual(len(fr["documentedStages"]),7)
        self.assertEqual(len(fr["documentedVariants"]),1)
        self.assertEqual(len(pa["documentedStages"]),6)
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"]
                 for x in fr["documentedStages"]+pa["documentedStages"]))
        self.assertIn("Casera Rudefin Alta",pa["documentedStages"][0]["editorial"]["description"])
        self.assertIn("Malga Campigat",pa["documentedStages"][0]["editorial"]["passages"])
        self.assertEqual(pa["documentedStages"][0]["nextStageSlug"],"tappa-pastori-02")

if __name__=="__main__":
    unittest.main()
