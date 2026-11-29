"""35 stage tour cards of Sentiero della Pace: sources and no fabricated GPX."""
import json,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_sentiero_pace_35_v1 as pace
import import_pace_apt_gpx_v1 as apt
import assemble_treks as asm
DATA=json.loads(pace.REGISTRY.read_text(encoding="utf-8"))
APT=json.loads(apt.REGISTRY.read_text(encoding="utf-8"))
APT_BY_STAGE={r["sourceStageId"]:r for r in APT["records"]}
APT_BY_ROUTE={r["routeId"]:r for r in APT["records"]}

def article_html(a):
    links=[]
    for i in range(a["stageLinksExpected"]):
        n=a["startNumber"]+i
        audited=APT_BY_STAGE.get(f"SDP {n:02d}")
        ident=audited["routeId"] if audited else str(40000+n)
        links.append(f'<a href="https://www.visittrentino.info/it/guida/tour/sentiero-della-pace-{n}-dal-rifugio-uno-al-rifugio-due_tour_{ident}">Scopri il percorso</a>')
    return ("<article>"+"".join(links)+"</article>").encode()

def stage_html(stage):
    n=stage["number"]
    audited=APT_BY_STAGE.get(f"SDP {n:02d}")
    fr=(audited["from"] if audited else
        ("Rifugio Alfa" if 8<n<35 else "Passo Tonale"))
    to=(audited["to"] if audited else
        ("Rifugio Beta" if 8<n<35 else "Rifugio Mandron"))
    title=f"Sentiero della Pace {n}: da {fr} a {to}"
    body=("L'itinerario attraversa i rilievi montani, mantenendo il punto di partenza "
          "e il punto di arrivo descritti nella scheda originale. "
          "Lungo il sentiero incontriamo il Passo Presena, il Rifugio Mandron, "
          "il Monte Nero e altri luoghi documentati dalle guide territoriali. "
          "L'accesso richiede la verifica del meteo, delle restrizioni in vigore, "
          "dei passaggi attrezzati e delle condizioni del sentiero prima della partenza.")
    distance=APT_BY_STAGE.get(f"SDP {n:02d}",{}).get("reportedDistanceKm",14.2)
    return (f"<html><h1>{title}</h1>"
            f"<div>Il Sentiero della Pace attraversa più aree alpine trentine.</div>"
            f"<p>Distanza {str(distance).replace('.',',')} km</p><p>Salita 950 m</p>"
            "<p>Discesa 800 m</p><p>Durata 06:15 h</p>"
            f"<section>{body}</section></html>").encode()

def fake_fetch(url):
    for article in DATA["articles"]:
        if url==article["sourceUrl"]:return article_html(article)
    for r in APT["records"]:
        if url==r["portalUrl"]:
            return (f"<html><h1>Sentiero della Pace: da {r['from']} a {r['to']}</h1>"
                    f"<p>Lunghezza {str(r['reportedDistanceKm']).replace('.',',')} km</p>"
                    "<p>Durata 05:20 h</p><p>Salita 1.131 m</p>"
                    "<p>Discesa 570 m</p>"
                    f'<a href="{r["gpxUrl"]}">Download GPX</a></html>').encode()
    for r in DATA["firstStages"]+[DATA["finalStage"]]:
        if url==r["sourceUrl"]:return stage_html(r)
    import re
    m=re.search(r"sentiero-della-pace-(\d+)-dal-rifugio-uno",url)
    if m:return stage_html({"number":int(m.group(1))})
    m=re.search(r"_tour_(\d+)",url)
    if m and m.group(1) in APT_BY_ROUTE:
        n=int(APT_BY_ROUTE[m.group(1)]["sourceStageId"].split()[1])
        return stage_html({"number":n})
    raise AssertionError("Unidentified VisitTrentino source "+url)

class PeaceTrailTests(unittest.TestCase):
    def test_five_source_articles_expose_26_distinct_original_tour_urls(self):
        count=0
        seen=set()
        for a in DATA["articles"]:
            stages=pace.official_article_links(article_html(a),a)
            self.assertEqual(len(stages),a["stageLinksExpected"])
            self.assertEqual(stages[0]["number"],a["startNumber"])
            seen.update(x["sourceUrl"] for x in stages)
            count+=len(stages)
        self.assertEqual(count,26)
        self.assertEqual(len(seen),26)

    def test_seventh_article_keeps_unique_original_stage34_with_alternative_link_text(self):
        article=next(a for a in DATA["articles"] if a["trattaNumber"]==7)
        special=article["sourceExceptionalTour"]["sourceUrl"]
        html=article_html(article).decode("utf-8")
        invalid=f"https://www.visittrentino.info/it/guida/tour/sentiero-della-pace-34-dal-rifugio-uno-al-rifugio-due_tour_40034"
        self.assertIn(invalid,html)
        html=html.replace(
            f'<a href="{invalid}">Scopri il percorso</a>',
            f'<a href="{special}">Scheda dell’itinerario</a>')
        sourced=pace.official_article_links(html.encode("utf-8"),article)
        self.assertEqual([r["number"] for r in sourced],[32,33,34])
        self.assertEqual(sourced[-1]["sourceUrl"],special)
        # The exact original stage-34 tour card was independently audited,
        # even if the source article stops exposing its anchor. Keep it G0
        # ONLY, with an explicit evidence/status field: the standalone page
        # must STILL pass its own H1/endpoint/narrative check before G1.
        missing=html.replace(f'href="{special}"',f'data-source="{special}"')
        g0=pace.official_article_links(missing.encode("utf-8"),article)
        self.assertEqual([r["number"] for r in g0],[32,33,34])
        self.assertEqual(g0[-1]["sourceUrl"],special)
        self.assertEqual(g0[-1]["sourceIndexQuality"],
                         "independently_audited_standalone_source_G0_pending_detail")
        with self.assertRaisesRegex(ValueError,"no original route headline"):
            pace.stage_facts(b"<html><p>Indice della tappa senza H1</p></html>",g0[-1])

    def test_tour_url_classification_accepts_only_documented_regional_alias(self):
        self.assertTrue(pace.TOUR.fullmatch(
            "/it/guida/attivita-outdoor/escursioni-a-tappe/"
            "sentiero-della-pace-32-da-capanna-cervino-a-paneveggio_tour_804517568"))
        self.assertTrue(pace.TOUR.fullmatch(
            "/it/guida/tour/sentiero-della-pace-33-da-paneveggio-al-rifugio-passo-alle-selle_tour_804030605"))
        self.assertFalse(pace.TOUR.fullmatch(
            "/it/guida/tour/archivio-generico"))
        article=next(a for a in DATA["articles"] if a["trattaNumber"]==7)
        raw=article_html(article).replace(
            b"/it/guida/tour/sentiero-della-pace-32-",
            b"/it/guida/attivita-outdoor/escursioni-a-tappe/sentiero-della-pace-32-")
        rows=pace.official_article_links(raw,article)
        self.assertEqual([r["number"] for r in rows],[32,33,34])

    def test_single_original_tour_detail_has_source_title_and_technical_facts(self):
        row=DATA["firstStages"][0]
        stage=pace.stage_facts(stage_html(row),row)
        self.assertEqual(stage["sourceStageId"],"SDP 01")
        self.assertEqual(stage["reportedDistanceKm"],11.9)
        self.assertEqual(stage["reportedGainM"],950)
        self.assertEqual(stage["reportedDurationMinutes"],375)
        self.assertTrue(stage["detailVerified"])
        self.assertFalse(stage.get("gpxUrl"))
        self.assertIn("Passo Presena",stage["sourceIntermediatePlaces"])
        with self.assertRaisesRegex(ValueError,"stage number"):
            pace.stage_facts(stage_html(row).replace(
                b"Pace 1:",b"Pace 9:"),row)
        with self.assertRaisesRegex(ValueError,"two endpoints"):
            pace.stage_facts(stage_html(row).replace(
                b"da Passo del Tonale a Rifugio Mandron",b"sentiero tecnico"),row)

    def test_five_articles_and_edge_sources_cover_35_independent_dossiers(self):
        records,issues=pace.run(fake_fetch)
        self.assertFalse(issues,issues)
        stages=records["sentiero-della-pace-trentino"]
        self.assertEqual(len(stages),35)
        self.assertEqual([x["number"] for x in stages],list(range(1,36)))
        self.assertEqual(len({x["sourceUrl"] for x in stages}),35)
        self.assertTrue(all(x["detailVerified"] for x in stages))
        sourced=[x for x in stages if x.get("gpxUrl")]
        self.assertEqual(len(sourced),4)
        self.assertEqual([x["number"] for x in sourced],[1,9,10,11])
        self.assertTrue(all(not x.get("geometryPath") for x in stages))
        self.assertIn("Va' Sentiero",stages[29]["sourceProvider"])
        self.assertTrue(stages[28]["sourceAlternateHistoricalAlignmentReview"])

    def test_missing_article_link_does_not_create_fabricated_G1(self):
        def unavailable(url):
            if "-quarto-tratto" in url:raise OSError("Upstream unavailable")
            return fake_fetch(url)
        records,issues=pace.run(unavailable)
        self.assertEqual(len(records["sentiero-della-pace-trentino"]),26)
        self.assertTrue(any("article 4" in x for x in issues))
        self.assertNotIn(12,[x["number"] for x in records["sentiero-della-pace-trentino"]])

    def test_seo_stage_pages_source_integrity_and_no_invented_geometry(self):
        rows,issues=pace.run(fake_fetch)
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        joined=asm._attach_official_harvest(base,{
            "schemaVersion":"1.0","projects":rows,"tracks":{}})
        project=next(x for x in joined if x["slug"]=="sentiero-della-pace-trentino")
        self.assertEqual(len(project["documentedStages"]),35)
        self.assertEqual(project["documentedStages"][1]["previousStageSlug"],
                         "tappa-sentiero-pace-01")
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"]
                            for x in project["documentedStages"]))
        self.assertIn("Passo Presena",project["documentedStages"][0]["editorial"]["description"])
        self.assertTrue(all("visittrentino.info" in x["sourceUrl"]
                            for x in project["documentedStages"]))

if __name__=="__main__":
    unittest.main()
