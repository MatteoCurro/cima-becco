"""CAI Sentiero Italia source card, stage detail and publisher gate regression."""
import json
from html import escape
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_cai_sentiero_italia_v1 as cai
import assemble_treks as asm

def list_markup(count=210):
    return "<main>"+"".join(
        "<article><span>Escursionismo</span><h2>SI Z%03d</h2>"
        "<p>Paese %d → Rifugio %d</p>"
        '<a href="/track/si-z%03d/">Visualizza</a></article>'%(n,n,n+1,n)
        for n in range(1,count+1))+"</main>"

class CaiStagesTests(unittest.TestCase):
    def test_cai_public_index_accepts_only_verified_urls_and_source_ids(self):
        rows=cai.discover_index(list_markup().encode())
        self.assertEqual(len(rows),210)
        self.assertEqual(rows[0]["sourceStageId"],"SI Z001")
        self.assertEqual(rows[-1]["sourceOrder"],210)
        self.assertEqual(rows[0]["from"],"Paese 1")
        self.assertEqual(rows[0]["to"],"Rifugio 2")
        self.assertEqual(rows[0]["slug"],"tappa-si-z001")
        with self.assertRaisesRegex(ValueError,"too few"):
            cai.discover_index(list_markup(12).encode())

    def test_source_index_english_view_on_italian_url(self):
        # Live Actions runner reported 525 /track/ links, but the button is
        # 'View', not 'Visualizza', despite the URL being the Italian index.
        html=list_markup().replace("Visualizza","View")
        html=html.replace("<h2>SI Z001</h2>","<h2>SI Z001</h2>")
        self.assertEqual(len(cai.discover_index(html.encode())),210)
        # Cycling entries must never become footpath trekking stages.
        cycling=('<article><p>MTB</p><h2>SI Q77</h2>'
                 '<p>Partenza → Arrivo</p>'
                 '<a href="/track/si-q77/">View</a></article>')
        html=html.replace("</main>",cycling+"</main>")
        rows=cai.discover_index(html.encode())
        self.assertEqual(len(rows),210)
        self.assertNotIn("SI Q77",{r["sourceStageId"] for r in rows})

    def test_cai_italian_metrics_and_thousands_separators(self):
        row=cai.discover_index(list_markup().encode())[0]
        html=('''<section><div>Regione: Toscana</div><p>Città: Sansepolcro</p>
        <p>Da: Rifugio Alpino</p><p>A: Passo di Viamaggio</p>
        <p>Distanza: 33,5 km</p><p>Durata andata: 9 h 15 min</p>
        <p>Dislivello positivo: 1.222 m</p>
        <p>Dislivello negativo: 1.169 m</p>
        </section>''').encode()
        found=cai.enrich_detail(row,html)
        self.assertTrue(found["detailVerified"])
        self.assertEqual(found["reportedDistanceKm"],33.5)
        self.assertEqual(found["reportedGainM"],1222)
        self.assertEqual(found["reportedLossM"],1169)
        self.assertEqual(found["reportedDurationMinutes"],555)
        self.assertEqual(found["from"],"Rifugio Alpino")
        self.assertEqual(found["to"],"Passo di Viamaggio")
        self.assertEqual(found["sourceMunicipality"],"Sansepolcro")

    def test_cai_detail_parses_facts_without_copying_protected_prose(self):
        row=cai.discover_index(list_markup().encode())[0]
        detail=b'''<article>
          <a href="https://r3-it.storage.cloud.it/gpx/sicai-z001.gpx">Download GPX</a>
          <p>Region: Sardegna</p><p>City: Gallura</p>
          <p>From: Paese 1</p><p>To: Rifugio 2</p>
          <p>Distance: 13,5 km</p><p>Ascent: 505 m</p><p>Descent: 335 m</p>
          <p>Duration Forward: 5 h 15 min</p>
          <p>Original narrative remains on the official source page.</p>
          </article>'''
        result=cai.enrich_detail(row,detail)
        self.assertTrue(result["detailVerified"])
        self.assertEqual(result["reportedDistanceKm"],13.5)
        self.assertEqual(result["reportedDurationMinutes"],315)
        self.assertEqual(result["reportedGainM"],505)
        self.assertEqual(result["sourceRegion"],"Sardegna")
        self.assertTrue(result["gpxUrl"].endswith("sicai-z001.gpx"))
        self.assertNotIn("Original narrative",str(result))
        self.assertFalse(cai.enrich_detail(row,b"<p>From: Paese 1</p><p>To: Rifugio 2</p>")["detailVerified"])

    def test_official_download_button_provides_source_geojson(self):
        # CAI's real button uses href="#" with a data-track-feature JSON;
        # JavaScript converts this verified geometry into a GPX in browser.
        row=cai.discover_index(list_markup().encode())[0]
        feature={"type":"Feature","geometry":{"type":"MultiLineString","coordinates":[
            [[7.0,45.0,1000],[7.01,45.01,1040]],
            [[7.02,45.02,1040],[7.03,45.03,1050]]
        ]},"properties":{"name":"SI Z001"}}
        encoded=escape(json.dumps(feature),quote=True)
        html=('<a href="#" class="wm_download_link--generate" '
              'data-track-feature="'+encoded+'" data-track-name="SI Z001">'
              'Download GPX</a>').encode()
        result=cai.official_embedded_geojson(row,html)
        self.assertEqual(len(result["parts"]),2)
        self.assertTrue(result["elevationAvailable"])
        self.assertEqual(result["originalPointCount"],4)
        self.assertGreater(result["distanceKmDerived"],2.0)
        self.assertEqual(len(result["sha256OfficialGeojson"]),64)
        self.assertEqual(result["gainMDerived"],50)
        # Map height zero can be a placeholder: never display a fake flat hike.
        flat=json.loads(json.dumps(feature))
        for part in flat["geometry"]["coordinates"]:
            for coord in part:
                coord[2]=0
        nodata=('<a class="wm_download_link--generate" '
                'data-track-feature="'+escape(json.dumps(flat),quote=True)+
                '" data-track-name="SI Z001">Download GPX</a>').encode()
        low=cai.official_embedded_geojson(row,nodata)
        self.assertFalse(low["elevationAvailable"])
        self.assertIsNone(low["gainMDerived"])
        with self.assertRaisesRegex(ValueError,"unique matching"):
            cai.official_embedded_geojson(
                {**row,"sourceStageId":"SI Z002"},html)
        feature["geometry"]["coordinates"][0][1]=[112.0,45.01,1040]
        invalid=('<a href="#" class="wm_download_link--generate" '
                'data-track-feature="'+escape(json.dumps(feature),quote=True)+
                '" data-track-name="SI Z001">Download GPX</a>').encode()
        with self.assertRaises(ValueError):
            cai.official_embedded_geojson(row,invalid)

    def test_only_detailed_stages_become_pages_without_breaking_sat_sequence(self):
        reg=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        src=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        projects=asm.build([],reg,src)
        rows=cai.discover_index(list_markup().encode())
        ready=cai.enrich_detail(rows[0],b"<p>Distance: 14 km</p>")
        not_ready=rows[1]
        h={"schemaVersion":"1.0","tracks":{},"projects":{
            "sentiero-italia":[ready,not_ready]
        }}
        result=asm._attach_official_harvest(projects,h)
        sicai=next(p for p in result if p["slug"]=="sentiero-italia")
        self.assertEqual(len(sicai["documentedStages"]),19)
        self.assertEqual(len({r["slug"] for r in sicai["documentedStages"]}),19)
        s=next(x for x in sicai["documentedStages"] if x["sourceStageId"]=="SI Z001")
        self.assertTrue(s["quality"]["stageIdentitySourceDocumented"])
        self.assertEqual(s["previousStageSlug"],None)
        self.assertEqual(s["nextStageSlug"],None)
        # Existing SAT articles survive intact.
        sat=next(x for x in sicai["documentedStages"] if x["sourceStageId"]=="SI C01")
        self.assertEqual(sat["nextStageSlug"],"tappa-si-c02")

    def test_incomplete_source_backoff_allows_following_stage_next_batch(self):
        # Two independent batches must not waste requests on an undetailed
        # official variant, and should persist progress across invocations.
        from datetime import date
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as temporary:
            dest=Path(temporary)/"stages.json"
            calls=[]
            def fake_fetch(url, max_bytes=6_000_000):
                if url==cai.INDEX:
                    return list_markup().encode()
                calls.append(url)
                if url.endswith("/track/si-z001/"):
                    return b"<article>Source without distance or duration</article>"
                if url.endswith("/track/si-z002/"):
                    return b"<p>Distance: 14 km</p>"
                raise AssertionError("Unexpected stage fetch: "+url)

            first,_=cai.run(write=True,max_details=1,output=dest,
                            tracks_dir=Path(temporary)/"tracks",fetcher=fake_fetch)
            first_rows={s["sourceStageId"]:s
                        for s in first["projects"]["sentiero-italia"]}
            self.assertFalse(first_rows["SI Z001"]["detailVerified"])
            self.assertEqual(first_rows["SI Z001"]["sourceDetailMissingOn"],
                             date.today().isoformat())
            second,_=cai.run(write=True,max_details=1,output=dest,
                             tracks_dir=Path(temporary)/"tracks",fetcher=fake_fetch)
            second_rows={s["sourceStageId"]:s
                         for s in second["projects"]["sentiero-italia"]}
            self.assertTrue(second_rows["SI Z002"]["detailVerified"])
            self.assertEqual(calls,[
                "https://sentieroitalia.cai.it/track/si-z001/",
                "https://sentieroitalia.cai.it/track/si-z002/",
            ])

if __name__=="__main__":
    unittest.main()
