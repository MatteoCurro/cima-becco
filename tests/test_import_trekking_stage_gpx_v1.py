"""Offline regression of source stage discovery, GPX gating and atlas joins."""
import json
import sys
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_trekking_stage_gpx_v1 as imp
import assemble_treks as asm

class OfficialStageGpxTests(unittest.TestCase):
    def test_cammino_index_must_have_exactly_24_original_gpx_links(self):
        markup="<html>"+''.join(
            '<h3>Tappa %d %s - %s</h3><a href="/allegato.aspx?pk=%d">File KML</a>'
            '<a href="/allegato.aspx?pk=%d">File GPX</a>' % (i,a,b,10000+i,20000+i)
            for i,(a,b) in enumerate(imp.CAMMINO_PAIRS,1))+"</html>"
        stages=imp.discover_cammino(markup.encode())
        self.assertEqual(len(stages),24)
        self.assertEqual(stages[0]["sourceStageId"],"CB 01")
        self.assertEqual(stages[-1]["to"],"Pont-Saint-Martin")
        self.assertEqual(stages[1]["gpxUrl"],
                         "https://www.regione.vda.it/allegato.aspx?pk=20002")
        self.assertNotEqual(stages[1]["gpxUrl"],stages[1]["sourceUrl"])
        with self.assertRaises(ValueError):
            imp.discover_cammino(markup.replace("File GPX","No GPX",1).encode())

    def test_gta_honors_source_identity_variants_and_gpx(self):
        link='https://www.piemonteoutdoor.it/it/attivita/escursionismo/'
        page="<html>"+''.join(
            '<a href="%sgta-tappa-%d-posto-a-posto-b">Scopri GTA: Tappa %d Posto A - Posto B</a>' %
            (link,i,i) for i in range(1,6))
        page+='<a href="/it/attivita/escursionismo/gta-tappa-5a-a-b">Scopri GTA: Tappa 5A Posto A - Posto C</a></html>'
        rows=imp.discover_gta(page.encode(),imp.GTA_INDEX[0])
        self.assertEqual(len(rows),6)
        variant=next(x for x in rows if x["sourceStageId"]=="GTA 5A")
        self.assertEqual(variant["slug"],"variante-gta-5a")
        self.assertEqual(variant["mainStageSlug"],"tappa-gta-5")
        detail=b'<p>Lunghezza</p><p>13.40 km</p><p>Tempo</p><p>6 ore 15 minuti</p><p>Dislivello salita</p><p>750 m</p><p>Difficolta</p><p>Escursionistico</p><a href="/sites/default/files/attivita/gpx/gta.gpx">Scarica GPX</a>'
        result=imp.enrich_gta(rows[0],detail)
        self.assertEqual(result["reportedDurationMinutes"],375)
        self.assertEqual(result["reportedDistanceKm"],13.4)
        self.assertTrue(result["gpxUrl"].endswith("gta.gpx"))

    def test_track_parts_are_not_joined_and_have_real_metrics(self):
        gpx=b'''<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>
          <trkpt lat="45.000" lon="7.000"><ele>1000</ele></trkpt>
          <trkpt lat="45.010" lon="7.010"><ele>1100</ele></trkpt>
          </trkseg><trkseg>
          <trkpt lat="45.020" lon="7.020"><ele>1100</ele></trkpt>
          <trkpt lat="45.030" lon="7.030"><ele>1200</ele></trkpt>
          </trkseg></trk></gpx>'''
        res=imp.parse_gpx(gpx)
        self.assertEqual(len(res["parts"]),2)
        self.assertEqual(res["gainMDerived"],200)
        self.assertTrue(res["distanceKmDerived"]>2)
        self.assertTrue(res["elevationAvailable"])
        with self.assertRaises(ValueError):
            imp.parse_gpx(b"<html>not gpx</html>")
        with self.assertRaises(ValueError):
            imp.parse_gpx(b'<gpx><wpt lat="45" lon="7"/></gpx>')
        with self.assertRaises(ValueError):
            imp.verified_url(imp.GTA_INDEX[0],"http://untrusted.example/track.gpx")

    def test_refuge_endpoints_are_not_assigned_by_proximity(self):
        stage={"from":"Rifugio Contrin","to":"Bivacco Alto",
               "sourceUrl":"https://example.org/official/stage"}
        candidates={"places":[
            {"name":"Rifugio Contrin","kind":"rifugio","slug":"osm-w-100"},
            {"name":"Rifugio Contrin Altro","kind":"rifugio","slug":"osm-w-101"},
            {"name":"Bivacco Alto","kind":"bivacco","slug":"osm-n-102"},
        ]}
        rows=asm._stage_endpoint_lodging(stage,candidates)
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]["verifiedAtlasPlaceLink"],
                         "/rifugi/rifugio-contrin-osm-w-100/")
        self.assertEqual(rows[1]["verifiedAtlasPlaceLink"],
                         "/bivacchi/bivacco-alto-osm-n-102/")
        self.assertFalse(all(x["overnightSuitabilityVerified"] for x in rows))
        duplicates={"places":candidates["places"]+[{
            "name":"Rifugio Contrin","kind":"rifugio","slug":"osm-w-103"}]}
        self.assertIsNone(asm._stage_endpoint_lodging(stage,duplicates)[0]["verifiedAtlasPlaceLink"])

    def test_attaching_new_stages_keeps_existing_sat_and_links(self):
        reg=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        src=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        projects=asm.build([],reg,src)
        h={"schemaVersion":"1.0","tracks":{},"projects":{"cammino-balteo":[
            {"sourceStageId":f"CB {n:02d}","slug":f"tappa-cb-{n:02d}",
             "number":n,"type":"source_published_stage","from":fr,"to":to,
             "sourceUrl":imp.CAMMINO_URL,"sourceProvider":"Regione autonoma Valle d'Aosta"}
            for n,(fr,to) in enumerate(imp.CAMMINO_PAIRS,1)
        ]}}
        result=asm._attach_official_harvest(projects,h)
        cb=next(p for p in result if p["slug"]=="cammino-balteo")
        self.assertEqual(len(cb["documentedStages"]),24)
        self.assertEqual(cb["documentedStages"][0]["nextStageSlug"],"tappa-cb-02")
        self.assertEqual(cb["documentedStages"][-1]["previousStageSlug"],"tappa-cb-23")
        self.assertTrue(all(len(s["editorial"]["description"])>=280 and
                            len(s["editorial"]["planning"])>=130 and
                            not s["quality"]["sourceGpxGeometryValidated"]
                            for s in cb["documentedStages"]))
        self.assertEqual(sum(len(p["documentedStages"])+len(p["documentedVariants"])
                             for p in result),52)
        self.assertEqual(len(next(p for p in result if p["slug"]=="sentiero-italia")
                             ["documentedStages"]),18)

if __name__=="__main__":
    unittest.main()
