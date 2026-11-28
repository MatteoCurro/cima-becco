"""No imaginary GPX or SEO from weak index: AVDB/Vigilius/Frassati."""
import json,sys,unittest
from pathlib import Path
from html import escape

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_bellunesi_vigilius_frassati_v1 as imp
import assemble_treks as asm

REG=json.loads(imp.REGISTRY.read_text(encoding="utf-8"))["projects"]

def bellunesi_html(row):
    return (f"<html><h1>Tappa {row['number']}</h1><h2>"
            f"{escape(row['from'])} – {escape(row['to'])}</h2>"
            f"<div><li>{row['reportedDurationMinutes']//60}:"
            f"{row['reportedDurationMinutes']%60:02d}</li><span>ESTIMATED TIME</span></div>"
            f"<li>{row['reportedDistanceKm']} km</li><span>DISTANCE</span>"
            f"<li>{row['reportedGainM']} mt</li><span>TOTAL CLIMB</span>"
            f"<li>{row['reportedLossM']} mt</li><span>TOTAL DESCENT</span>"
            f'<a href="/wp-content/uploads/gpx/stage-{row["number"]}.gpx">Scarica la traccia</a>'
            "</html>").encode()

def vigilius_html():
    rows=REG["via-vigilius"]["stages"]
    doc="<html><table><tr><th>Tappa</th><th>Descrizione</th><th>Ore</th></tr>"
    for s in rows:
        lo=s.get("reportedDurationMinMinutes")
        hi=s.get("reportedDurationMaxMinutes")
        mins=s.get("reportedDurationMinutes")
        label=(f"{lo//60:02d}:{lo%60:02d}/{hi//60:02d}:{hi%60:02d}"
               if lo is not None else f"{mins//60:02d}:{mins%60:02d}")
        doc+=f"<tr><td>{s['number']}</td><td>{escape(s['from'])} – {escape(s['to'])}</td><td>{label}</td></tr>"
    doc+="</table>"
    for s in rows[2:]:
        doc+=(f'<a href="{s["sourceGpxUrl"]}">'
              f'SCARICA TRACCIATO TAPPA {s["number"]}</a>')
    return (doc+"</html>").encode()

def frassati_html():
    return ("<div><h3>Le 7 tappe del sentiero</h3>"+
            "".join(f"<p>Tappa {x['number']}: {x['from']} – {x['to']}</p>"
                    for x in REG["sentiero-frassati-trentino"]["stages"])+
            "<p>Scopri i sentieri a lunga percorrenza del Trentino sul nostro sito</p></div>").encode()

class OfficialTrekBranches(unittest.TestCase):
    def test_bellunesi_all_seven_pages_metrics_source_and_explicit_gpx(self):
        rows=REG["alta-via-dolomiti-bellunesi"]["stages"]
        self.assertEqual(len(rows),7)
        seen=set()
        for row in rows:
            result=imp.parse_bellunesi(row,bellunesi_html(row))
            self.assertTrue(result["detailVerified"])
            self.assertEqual(result["reportedDistanceKm"],row["reportedDistanceKm"])
            self.assertIn(".gpx",result["gpxUrl"])
            self.assertNotIn("geometryPath",result)
            seen.add(result["sourceStageId"])
        self.assertEqual(len(seen),7)

    def test_bellunesi_identity_facts_and_gpx_gates(self):
        row=REG["alta-via-dolomiti-bellunesi"]["stages"][0]
        with self.assertRaisesRegex(ValueError,"number"):
            imp.parse_bellunesi(row,bellunesi_html(row).replace(b"Tappa 1",b"Tappa 2"))
        with self.assertRaisesRegex(ValueError,"metric disagreement"):
            imp.parse_bellunesi(row,bellunesi_html(row).replace(b"9.3 km",b"19.3 km"))
        with self.assertRaisesRegex(ValueError,"GPX"):
            imp.parse_bellunesi(row,bellunesi_html(row).replace(b".gpx",b".kmz"))

    def test_vigilius_eight_stages_six_individual_gpx_and_intermodal_warning(self):
        rows=REG["via-vigilius"]["stages"]
        found=imp.parse_vigilius(rows,vigilius_html())
        self.assertEqual(len(found),8)
        self.assertEqual(sum("gpxUrl" in r for r in found),6)
        self.assertFalse(any("gpxUrl" in r for r in found[:2]))
        self.assertTrue(found[0]["sourceMultimodal"])
        self.assertTrue(found[1]["sourceMultimodal"])
        self.assertTrue(found[6]["sourceMultimodal"])
        self.assertEqual(found[1]["reportedDurationMinMinutes"],420)
        self.assertEqual(found[1]["reportedDurationMaxMinutes"],480)
        self.assertNotIn("geometryPath",found[2])
        self.assertNotIn("reportedDistanceKm",found[3])

    def test_frassati_seven_official_index_rows_remain_g0_not_seo(self):
        rows=REG["sentiero-frassati-trentino"]["stages"]
        records=imp.verify_frassati_index(rows,frassati_html())
        self.assertEqual(len(records),7)
        self.assertTrue(all(r["detailVerified"] is False for r in records))
        self.assertFalse(any(r.get("gpxUrl") for r in records))
        registry=json.loads(asm.REGISTRY.read_text())
        source=json.loads(asm.STAGES.read_text())
        base=asm.build([],registry,source)
        joined=asm._attach_official_harvest(base,{"schemaVersion":"1.0",
                  "projects":{"sentiero-frassati-trentino":records},
                  "tracks":{}})
        p=next(x for x in joined if x["slug"]=="sentiero-frassati-trentino")
        self.assertEqual(len(p["documentedStages"]),0)

    def test_partial_source_failure_preserves_verified_cache(self):
        rows=REG["alta-via-dolomiti-bellunesi"]["stages"]
        saved=imp.parse_bellunesi(rows[0],bellunesi_html(rows[0]))
        def fail(url):raise OSError("source temporarily down")
        records,issues=imp.run(fail,{"alta-via-dolomiti-bellunesi":[saved]})
        self.assertEqual(len(records["alta-via-dolomiti-bellunesi"]),1)
        self.assertTrue(records["alta-via-dolomiti-bellunesi"][0]["detailVerified"])
        self.assertTrue(issues)

if __name__=="__main__":
    unittest.main()
