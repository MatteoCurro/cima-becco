"""SAT Ledro ALPIEDI: five authoritative metric panels and source GPX links."""
import json,sys,unittest
from pathlib import Path
from datetime import date
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_alpiedi_sat_v1 as alp
import assemble_treks as asm

DATA=json.loads(alp.REGISTRY.read_text(encoding="utf-8"))

def fixture():
    chunks=["<html>"]
    for row in DATA["stages"]:
        n=row["number"]
        km=str(row["reportedDistanceKm"]).replace(".",",")
        mins=row["reportedDurationMinutes"]
        chunks.append(f"<h4>TAPPA {n}</h4>")
        if n==1:
            chunks.append("<p>Tempo di percorrenza: ore 10 (ore 8 partendo dal bivacco Alpo)</p>")
        else:
            chunks.append(f"<p>Tempo di percorrenza: {mins//60} ore circa</p>")
        chunks.append(f"<p>Lunghezza: {km} km</p>")
        if n==5:
            chunks.append("<p>Dislivello: in salita 500 metri; in discesa 1800 metri</p>")
        else:
            chunks.append(f"<p>Dislivello in salita: {row['reportedGainM']} metri</p>")
            chunks.append(f"<p>Dislivello in discesa: {row['reportedLossM']} metri</p>")
    for row in DATA["stages"]:
        link=row["sourceGpxOriginalBrokenHref"] if row["number"]==1 else row["sourceGpxUrl"]
        chunks.append(f'<a href="{link}">SCARICA TRACCIATO TAPPA {row["number"]}</a>')
    return ("".join(chunks)+"</html>").encode()

class ALPIEDITests(unittest.TestCase):
    def test_five_sat_stage_panels_metrics_lodging_and_four_original_gpx(self):
        rows=alp.stages_from_source(fixture(),DATA)
        self.assertEqual(len(rows),5)
        self.assertAlmostEqual(sum(r["reportedDistanceKm"] for r in rows),101.8,places=2)
        self.assertEqual(sum(r["reportedGainM"] for r in rows),5600)
        self.assertEqual(sum(r["reportedLossM"] for r in rows),5600)
        self.assertEqual(rows[0]["from"],"Storo")
        self.assertEqual(rows[0]["to"],"Rifugio Garda")
        self.assertTrue(rows[0]["sourceGpxReviewRequired"])
        self.assertFalse(rows[0].get("gpxUrl"))
        self.assertEqual(sum(bool(x.get("gpxUrl")) for x in rows),4)
        self.assertTrue(all(x["detailVerified"] for x in rows))
        self.assertTrue(all("geometryPath" not in x for x in rows))
        self.assertIn("Cima Cadria",rows[3]["sourceReview"])

    def test_metric_or_original_gpx_mismatch_blocks_live_source(self):
        corrupted=fixture().replace(b"Lunghezza: 27 km",b"Lunghezza: 99 km")
        with self.assertRaisesRegex(ValueError,"technical panel differs"):
            alp.stages_from_source(corrupted,DATA)
        wrong_url=fixture().replace(b"tappa_2_Tremalzo_Arcioni_SRTM1.gpx",
                                    b"tappa_8_Perno_SRTM1.gpx")
        with self.assertRaisesRegex(ValueError,"source GPX href differs"):
            alp.stages_from_source(wrong_url,DATA)

    def test_broken_first_link_does_not_generate_fake_track(self):
        rows=alp.stages_from_source(fixture(),DATA)
        self.assertNotIn("gpxUrl",rows[0])
        self.assertIn("404",rows[0]["sourceGpxReview"])
        self.assertTrue(rows[0]["sourceGpxReviewRequired"])

    def test_provider_challenge_uses_dated_audited_facts_without_live_claim(self):
        html=b'<!DOCTYPE html><html lang="en"><script nonce="x">blocked</script></html>'
        result,issues=alp.run(lambda _:html,today=date(2026,11,29))
        rows=result["alpiedi-ledro-alps-trek"]
        self.assertEqual(len(rows),5)
        self.assertTrue(all(r["sourceFetchDegraded"] for r in rows))
        self.assertTrue(all(r["detailCheckedOn"]=="2026-11-29" for r in rows))
        self.assertTrue(issues)
        with self.assertRaisesRegex(ValueError,"expired"):
            alp.fallback_rows(DATA,date(2027,8,1))

    def test_build_stage_navigation_does_not_claim_unverified_geometry(self):
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        rows=alp.stages_from_source(fixture(),DATA)
        final=asm._attach_official_harvest(base,{"schemaVersion":"1.0",
          "projects":{"alpiedi-ledro-alps-trek":rows},"tracks":{}})
        parent=next(x for x in final if x["slug"]=="alpiedi-ledro-alps-trek")
        self.assertEqual(len(parent["documentedStages"]),5)
        self.assertEqual(parent["documentedStages"][0]["nextStageSlug"],"tappa-alpiedi-02")
        self.assertEqual(parent["documentedStages"][4]["previousStageSlug"],"tappa-alpiedi-04")
        self.assertTrue(all(not s["quality"]["sourceGpxGeometryValidated"]
                            for s in parent["documentedStages"]))

if __name__=="__main__":
    unittest.main()
