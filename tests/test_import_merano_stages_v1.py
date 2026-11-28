"""Meranerland 9 stages: independently linked and fact-backed, no invented GPX."""
import sys
import unittest
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_merano_stages_v1 as imp
import assemble_treks as asm

PLACES=[
 ("Capanne di Fuori","Montaccio",["Ulvas","Cresta"]),
 ("Montaccio","Vernurio",[]),
 ("Vernurio","Masi della Muta",[]),
 ("Malga Leiter","Moncucco",[]),
 ("Moncucco","Unterstell",[]),
 ("Unterstell","Monte S. Caterina",[]),
 ("Monte S. Caterina","Casera di Fuori",[]),
 ("Casera di Fuori","Passo Gelato",[]),
 ("Rifugio Petrarca","Plan",[])
]

def index():
    items=[]
    for i,(fr,to,middle) in enumerate(PLACES,1):
        title=" - ".join([fr]+middle+[to])
        items.append(f'<a href="{imp.INDEX_PATH}tappa-{i}-place-{i}/">Tappa {i}: {title}</a>')
    return ("<html>"+"".join(items)+"</html>").encode()

def details(row):
    itinerary=" - ".join([row["from"]]+row["sourceIntermediateTitleParts"]+[row["to"]])
    return (f"<article><h1>Tappa {row['number']}: {row['sourceStageTitle']}</h1>"
            "<p>Punto di partenza:</p><p>"+row["from"]+"</p>"
            "<p>Tempo totale di percorrenza:</p><p>04:00 h</p>"
            "<p>Lunghezza totale:</p><p>12,7 km</p>"
            "<p>Dislivello complessivo (salite | discese):</p><p>+391 m | -787 m</p>"
            "<p>Itinerario:</p><p>"+itinerary+"</p>"
            "<p>Destinazione:</p><p>"+row["to"]+"</p>"
            f'<a href="/download/tappa-{row["number"]}.gpx">'
            "Scarica la traccia GPX: Alta Via di Merano</a>"
            "</article>").encode()

class MeranoStages(unittest.TestCase):
    def test_nine_source_links_and_title_midpoints(self):
        rows=imp.discover_index(index())
        self.assertEqual(len(rows),9)
        self.assertEqual(rows[0]["sourceStageId"],"MHW 01")
        self.assertEqual(rows[0]["from"],"Capanne di Fuori")
        self.assertEqual(rows[0]["to"],"Montaccio")
        self.assertEqual(rows[0]["sourceIntermediateTitleParts"],["Ulvas","Cresta"])
        self.assertEqual(rows[-1]["to"],"Plan")
        self.assertEqual(len({r["sourceUrl"] for r in rows}),9)
        with self.assertRaisesRegex(ValueError,"missing 9"):
            imp.discover_index(index().replace(b">Tappa 9:",b">Stage 9:"))

    def test_exact_page_details_only_source_metrics(self):
        first=imp.discover_index(index())[0]
        out=imp.parse_detail(first,details(first))
        self.assertTrue(out["detailVerified"])
        self.assertEqual(out["reportedDistanceKm"],12.7)
        self.assertEqual(out["reportedDurationMinutes"],240)
        self.assertEqual(out["reportedGainM"],391)
        self.assertEqual(out["reportedLossM"],787)
        self.assertEqual(out["gpxUrl"],
                         "https://www.meranerland.org/download/tappa-1.gpx")
        self.assertEqual(out["sourceFactsMethod"],
                         "publisher_individual_stage_metric_labels")
        self.assertNotIn("geometryPath",out)
        alternative=imp.parse_detail(first,details(first).replace(
            b"Capanne di Fuori - Ulvas - Cresta - Montaccio",
            b"Capanne di Fuori - Ulvas - Cresta - Nuova Destinazione").replace(
            b"<p>Montaccio</p>",b"<p>Nuova Destinazione</p>"))
        self.assertTrue(alternative["sourceIndexEndpointDifference"])
        self.assertEqual(alternative["sourceIndexTo"],"Montaccio")
        with self.assertRaisesRegex(ValueError,"destination/itinerary disagree"):
            imp.parse_detail(first,details(first).replace(
                b"<p>Montaccio</p>",b"<p>Nuova Destinazione</p>"))

    def test_live_source_outage_cannot_demote_previously_verified_dossier(self):
        first=imp.discover_index(index())[0]
        complete=imp.parse_detail(first,details(first))
        prior={"alta-via-merano":[complete]}
        def fetch(url):
            if url==imp.INDEX:return index()
            raise OSError("source unavailable")
        rows,errors=imp.run(fetch,prior=prior)
        self.assertEqual(len(rows["alta-via-merano"]),9)
        self.assertTrue(rows["alta-via-merano"][0]["detailVerified"])
        self.assertEqual(len(errors),8)

    def test_atlas_parent_and_separate_stage_pages(self):
        source=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        stages=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        parents=asm.build([],source,stages)
        entries=imp.discover_index(index())
        result=asm._attach_official_harvest(parents,{"schemaVersion":"1.0",
                 "projects":{"alta-via-merano":[imp.parse_detail(x,details(x)) for x in entries]},
                 "tracks":{}})
        merano=next(p for p in result if p["slug"]=="alta-via-merano")
        self.assertEqual(len(merano["documentedStages"]),9)
        self.assertEqual(merano["documentedStages"][0]["nextStageSlug"],"tappa-merano-02")
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"] for x in merano["documentedStages"]))

if __name__=="__main__":
    unittest.main()
