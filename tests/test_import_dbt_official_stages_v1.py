"""Official Brenta Trek G0/G1: independent source evidence and no invented geometry."""
import json
import sys
import unittest
from datetime import date
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_dbt_official_stages_v1 as dbt
import assemble_treks as asm

CONF=json.loads(dbt.MANIFEST.read_text(encoding="utf-8"))

def fake_detail(row,km="8.1",duration="03:40"):
    variant="Variante " if row["type"]=="documented_variant" else ""
    title=f"{variant}TAPPA {row['number']}: {row['from']} - {row['to']}"
    return (f"<html><h1>{title}</h1><section><h2>I numeri del percorso</h2>"
            f"<p>Partenza {row['from']}</p><p>Difficoltà medio</p>"
            f"<p>Lunghezza {km} km</p><p>Durata {duration} h</p>"
            "<p>Salita 548 m</p><p>Discesa 683 m</p></section></html>").encode()

class DbtOfficialTest(unittest.TestCase):
    def test_manifest_has_11_official_stages_plus_seven_typed_variants(self):
        self.assertEqual(len(CONF["stages"]),18)
        main=[r for r in CONF["stages"] if r["type"]=="source_published_stage"]
        variants=[r for r in CONF["stages"] if r["type"]=="documented_variant"]
        self.assertEqual([r["number"] for r in main],list(range(1,12)))
        self.assertEqual(len(variants),7)
        self.assertEqual(len({r["sourceStageId"] for r in CONF["stages"]}),18)
        self.assertEqual(len({r["sourceUrl"] for r in CONF["stages"]}),18)
        self.assertTrue(all(r["from"] and r["to"] and r["sourceUrl"].startswith("https://")
                            for r in CONF["stages"]))

    def test_source_metrics_are_not_calculated_or_fabricated(self):
        row=CONF["stages"][0]
        out=dbt.parse_detail(row,fake_detail(row))
        self.assertEqual(out["sourceStageId"],"DBT 01")
        self.assertEqual(out["reportedDistanceKm"],8.1)
        self.assertEqual(out["reportedDurationMinutes"],220)
        self.assertEqual(out["reportedGainM"],548)
        self.assertEqual(out["reportedLossM"],683)
        self.assertTrue(out["detailVerified"])
        self.assertNotIn("geometryPath",out)
        with self.assertRaisesRegex(ValueError,"technical"):
            dbt.parse_detail(row,b"<h1>TAPPA 1: Rifugio Peller - Bivacco Costanzi</h1>")
        with self.assertRaisesRegex(ValueError,"stage number"):
            dbt.parse_detail(row,fake_detail(row).replace(b"TAPPA 1",b"TAPPA 2"))
        with self.assertRaisesRegex(ValueError,"headline"):
            dbt.parse_detail(row,fake_detail(row).replace(b"Bivacco Costanzi",b"Rifugio Elsewhere"))
        with self.assertRaisesRegex(ValueError,"distance"):
            dbt.parse_detail(row,fake_detail(row,km="987.0"))

    def test_official_overview_row_not_conflated_with_individual_stage(self):
        row=next(x for x in CONF["stages"] if x["sourceStageId"]=="DBT 03A")
        html=("<main><a>Variante tappa 3: Rif. Graffer - Malga Spora</a>"
              "<p>Rifugio Graffer</p><p>7.4 km</p><p>03:15 h</p>"
              "<p>272 m</p><p>678 m</p></main>").encode()
        out=dbt.parse_overview_variant(row,html)
        self.assertEqual(out["reportedDistanceKm"],7.4)
        self.assertEqual(out["reportedDurationMinutes"],195)
        self.assertEqual(out["sourceFactsMethod"],"official_index_explicit_stage_row")

    def test_recovery_keeps_older_stages_on_source_outage(self):
        row=CONF["stages"][0]
        saved=dbt.parse_detail(row,fake_detail(row))
        def offline(url):
            raise OSError("temporary provider outage")
        rows,errors=dbt.run(offline,{"dolomiti-brenta-trek":[saved]})
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["reportedDistanceKm"],8.1)
        self.assertTrue(errors)

    def test_canonical_stage_join_is_not_a_fabricated_gpx(self):
        manifest=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        source=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        projects=asm.build([],manifest,source)
        rows=[dbt.parse_detail(row,fake_detail(row))
              for row in CONF["stages"] if row["type"]=="source_published_stage"]
        final=asm._attach_official_harvest(projects,{"schemaVersion":"1.0",
                  "projects":{"dolomiti-brenta-trek":rows},"tracks":{}})
        parent=next(p for p in final if p["slug"]=="dolomiti-brenta-trek")
        self.assertEqual(len(parent["documentedStages"]),11)
        self.assertEqual(parent["documentedStages"][0]["nextStageSlug"],"tappa-dbt-02")
        self.assertEqual(parent["documentedStages"][-1]["previousStageSlug"],"tappa-dbt-10")
        self.assertTrue(all(not x["quality"]["sourceGpxGeometryValidated"]
                            for x in parent["documentedStages"]))
        self.assertTrue(all(x["sourceStageId"].startswith("DBT ")
                            for x in parent["documentedStages"]))

if __name__=="__main__":
    unittest.main()
