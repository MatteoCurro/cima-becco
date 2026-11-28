"""TMB Regione Valle d'Aosta: 12 official pages, gaps, GPX and SEO gates."""
import sys,json,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_tmb_regional_v1 as tmb
import assemble_treks as asm

DOC=json.loads(tmb.REGISTRY.read_text(encoding="utf-8"))
def source_index():
    parts=["<html><table>"]
    for s in DOC["stages"]:
        n=s["number"]
        parts.append(f'<tr><td><a href="/en/database/7/tour-du-mont-blanc/valle-d-aosta/test-stage-{n}/{2200+n}">{n}</a></td>')
        parts.append(f'<td>{s["from"]}</td><td>{s["to"]}</td>')
        minutes=s["reportedDurationMinutes"]
        parts.append(f"<td>{minutes//60:02d}:{minutes%60:02d}</td></tr>")
    return ("".join(parts)+"</table></html>").encode()

def source_detail(s):
    return (f"<html><h1>{s['from']} - {s['to']}</h1>"
            f"<h2>Stage {s['number']}</h2>"
            f'<a href="/staticmap/percorsotracciato1/{1000+s["number"]}?estensione=gpx">File GPX</a>'
            "</html>").encode()

class TMBStages(unittest.TestCase):
    def test_twelve_independent_official_index_and_source_facts(self):
        rows=tmb.parse_index(source_index(),DOC)
        self.assertEqual(len(rows),12)
        self.assertEqual(len({s["sourceUrl"] for s in rows}),12)
        self.assertEqual(rows[0]["reportedDurationMinutes"],285)
        self.assertEqual(rows[9]["from"],"Nivorin")
        self.assertEqual(rows[9]["sourceEndpointsContinuousWithPrevious"],False)
        with self.assertRaisesRegex(ValueError,"missing independent"):
            tmb.parse_index(source_index().replace(b">12</a>",b">13</a>"),DOC)
        with self.assertRaisesRegex(ValueError,"forward duration"):
            tmb.parse_index(source_index().replace(b"04:45",b"03:45"),DOC)

    def test_each_original_stage_detail_and_exact_gpx_url(self):
        for row in tmb.parse_index(source_index(),DOC):
            result=tmb.parse_detail(row,source_detail(row))
            self.assertTrue(result["detailVerified"])
            self.assertTrue(result["gpxUrl"].startswith("https://www.lovevda.it/"))
            self.assertNotIn("geometryPath",result)
        example=tmb.parse_index(source_index(),DOC)[0]
        with self.assertRaisesRegex(ValueError,"stage number"):
            tmb.parse_detail(example,source_detail(example).replace(
                b"Stage 1",b"Stage 5"))
        with self.assertRaisesRegex(ValueError,"H1"):
            tmb.parse_detail(example,source_detail(example).replace(
                b"Rifugio Walter Bonatti",b"Rifugio Errore"))

    def test_g0_unavailable_detail_and_g1_existing_cache(self):
        rows=tmb.parse_index(source_index(),DOC)
        previous=tmb.parse_detail(rows[0],source_detail(rows[0]))
        def fetch(url):
            if url==DOC["sourceUrl"]:return source_index()
            raise OSError("provider temporary unavailable")
        projects,errors=tmb.run(fetch,prior={"tour-du-mont-blanc":[previous]})
        items=projects["tour-du-mont-blanc"]
        self.assertEqual(len(items),12)
        self.assertTrue(items[0]["detailVerified"])
        self.assertTrue(all(x["detailVerified"] is False for x in items[1:]))
        self.assertTrue(errors)

    def test_g1_can_be_joined_to_existing_atlas_without_stitching_segments(self):
        parents=asm.build([],json.loads(asm.REGISTRY.read_text()),
                          json.loads(asm.STAGES.read_text()))
        rows=tmb.parse_index(source_index(),DOC)
        detailed=[tmb.parse_detail(x,source_detail(x)) for x in rows]
        result=asm._attach_official_harvest(parents,{"schemaVersion":"1.0",
            "projects":{"tour-du-mont-blanc":detailed},"tracks":{}})
        tour=next(x for x in result if x["slug"]=="tour-du-mont-blanc")
        self.assertEqual(len(tour["documentedStages"]),12)
        self.assertEqual(tour["documentedStages"][9]["sourceEndpointsContinuousWithPrevious"],False)
        self.assertTrue(all(not x["quality"]["sourceGpxGeometryValidated"] for x in
                            tour["documentedStages"]))

if __name__=="__main__":
    unittest.main()
