"""VisitTrentino's Sentiero della Pace: 35 individual cards, no invented GPX."""
import sys,unittest,json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_sentiero_pace_visittrentino_v1 as imp
import assemble_treks as asm

DOC=json.loads(imp.REGISTRY.read_text(encoding="utf-8"))

def index_page(group):
    count=group["expectedCardLinks"]
    body="<main>"
    for n in range(1,count+1):
        description=f"Dal Rifugio Area-{group['groupId']}-{n} al Rifugio Area-{group['groupId']}-{n+1}"
        url=f"/it/guida/tour/sentiero-della-pace-{group['groupId'].replace('+','-')}-stage-{n}_tour_{88000+n}"
        if group["groupId"]=="1+2":
            body+=f'<a href="{url}">{description}</a>'
        else:
            body+=f"<h2>Tappa {n}</h2><p>{description}</p><a href=\"{url}\">scopri il percorso</a>"
    return (body+"</main>").encode()

def detail(row,km="18,3",duration="5:50"):
    title=f"Sentiero della Pace {row['number']}: Dal {row['from']} al {row['to']}"
    # Exact identity does not depend on global-number typography
    return (f"<html><h1>{title}</h1><h2>Sintesi</h2>"
            f"<div>Distanza {km} km</div><div>Durata {duration} h</div>"
            "<div>Salita 192 m</div><div>Discesa 1.720 m</div>"
            "<h2>Indicazioni sulla sicurezza</h2></html>").encode()

def indexed():
    result=[]
    for group in DOC["stageGroups"]:
        result+=imp.parse_area_page(index_page(group),group)
    return result

class SentieroPaceTests(unittest.TestCase):
    def test_all_six_group_pages_exactly_34_verified_independent_tours(self):
        rows=indexed()
        self.assertEqual(len(rows),34)
        self.assertEqual(len({url for _,url in rows}),34)
        self.assertEqual(DOC["publisherClaimedStages"],35)
        self.assertEqual(DOC["expectedPublishedTourCards"],34)
        self.assertEqual(imp.tour_url("https://www.visittrentino.info/it/articoli/pagina",
          "/it/guida/attivita-outdoor/escursioni-a-tappe/sentiero-della-pace-31-da-caoria-a-capanna-cervino_tour_804517269"),
          "https://www.visittrentino.info/it/guida/attivita-outdoor/escursioni-a-tappe/sentiero-della-pace-31-da-caoria-a-capanna-cervino_tour_804517269")
        self.assertEqual(imp.split_endpoints("Dal Rifugio Pernici a Riva del Garda"),
                         ("Rifugio Pernici","Riva del Garda"))
        self.assertEqual(imp.split_endpoints("Dall'albergo Monterovere a Caldonazzo"),
                         ("albergo Monterovere","Caldonazzo"))
        self.assertEqual(imp.split_endpoints("Da Caoria all'Albergo Rifugio"),
                         ("Caoria","Albergo Rifugio"))
        self.assertEqual(imp.split_endpoints("Da Lavarone e Luserna"),(None,None))
        altered=DOC["stageGroups"][2]
        html=index_page(altered).replace(b"scopri il percorso",b"altro testo",1)
        with self.assertRaisesRegex(ValueError,"expected"):
            imp.parse_area_page(html,altered)

    def test_tour_identity_metrics_provenance_and_no_invented_gpx(self):
        url=indexed()[0][1]
        row={"sourceStageId":"SDP-VT 01","number":1,"slug":"tappa-sdp-vt-01",
             "type":"source_published_stage","sourceUrl":url,"from":"Rifugio A","to":"Rifugio B"}
        checked=imp.parse_detail(row,detail(row))
        self.assertTrue(checked["detailVerified"])
        self.assertEqual(checked["reportedDistanceKm"],18.3)
        self.assertEqual(checked["reportedDurationMinutes"],350)
        self.assertEqual(checked["reportedGainM"],192)
        self.assertEqual(checked["reportedLossM"],1720)
        self.assertNotIn("gpxUrl",checked)
        self.assertNotIn("geometryPath",checked)
        with self.assertRaisesRegex(ValueError,"H1"):
            imp.parse_detail(row,detail(row).replace(b"Rifugio B",b"Rifugio Q"))
        with self.assertRaisesRegex(ValueError,"distance and duration"):
            imp.parse_detail(row,detail(row,km="non noto"))
        self.assertIsNone(imp.tour_url(url,"http://other.example/route.gpx"))

    def test_official_apt_external_gpx_matches_independent_visittrentino_route_id(self):
        row={"sourceStageId":"SDP-VT 01","number":1,
             "slug":"tappa-sdp-vt-01","type":"source_published_stage",
             "sourceUrl":"https://www.visittrentino.info/it/guida/tour/sentiero-della-pace-da-passo-tonale-a-rifugio-mandron_tour_804074470",
             "from":"Passo del Tonale","to":"Rifugio Mandron"}
        expected="https://www.outdooractive.com/download.tour.gpx?i=804074470&key=IW9HPSGZ-EMWGKNJI-4OSSYGHH&project=api-valdisole"
        self.assertEqual(imp.audited_external_gpx(row,11.9),expected)
        out=imp.parse_detail(row,detail(row,km="11,9",duration="5:20"))
        self.assertEqual(out["gpxUrl"],expected)
        self.assertEqual(out["sourceGeometryCandidateMethod"],
                         "apt_original_download_gpx_outdooractive_id_matched")
        self.assertFalse(bool(out.get("geometryPath")))
        row2={**row,"sourceUrl":row["sourceUrl"].replace("804074470","804074471")}
        with self.assertRaisesRegex(ValueError,"route ID"):
            imp.audited_external_gpx(row2,11.9)
        with self.assertRaisesRegex(ValueError,"source route ID"):
            imp.validate_public_outdooractive_gpx(row,
                    expected.replace("i=804074470","i=804079386"))
        self.assertIsNone(imp.audited_external_gpx(
           {**row,"sourceStageId":"SDP-VT 18"},11.9))

    def test_independent_apt_stage_h1_metrics_and_original_download_act_as_g1_fallback(self):
        doc=json.loads(imp.APT_GPXS.read_text(encoding="utf-8"))
        source=doc["records"][0]
        row={"sourceStageId":"SDP-VT 01","number":1,
             "sourceUrl":"https://www.visittrentino.info/it/guida/tour/sentiero-della-pace-da-passo-tonale-a-rifugio-mandron_tour_804074470",
             "from":"Passo del Tonale","to":"Rifugio Mandron"}
        def partner(distance="11,9"):
            return (f"<html><h1>Sentiero della Pace - da Passo Tonale a Rifugio Mandron</h1>"
                    f"<section><p>Lunghezza</p><p>{distance} km</p>"
                    "<p>Durata</p><p>5:20 h.</p><p>Salita</p><p>1131 m</p>"
                    "<p>Discesa</p><p>570 m</p></section>"
                    f'<a href="{source["gpxUrl"]}">Download GPX</a></html>').encode()
        detailed=imp.parse_official_apt_partner(row,partner(),source)
        self.assertTrue(detailed["detailVerified"])
        self.assertEqual(detailed["reportedDurationMinutes"],320)
        self.assertEqual(detailed["reportedGainM"],1131)
        self.assertEqual(detailed["reportedLossM"],570)
        self.assertEqual(detailed["reportedDistanceKm"],11.9)
        self.assertEqual(detailed["gpxUrl"],source["gpxUrl"])
        self.assertIn("cabinovia",detailed["sourceSafetyReview"])
        self.assertTrue(detailed["sourceIntermodalVariant"])
        with self.assertRaisesRegex(ValueError,"contradict"):
            imp.parse_official_apt_partner(row,partner("25,3"),source)
        with self.assertRaisesRegex(ValueError,"H1"):
            imp.parse_official_apt_partner(row,partner().replace(
                b"Rifugio Mandron",b"Rifugio Improbabile"),source)
        with self.assertRaisesRegex(ValueError,"Download GPX"):
            imp.parse_official_apt_partner(row,partner().replace(
                b"Download GPX",b"Download PDF"),source)

    def test_failed_source_group_keeps_prior_stage_id_unchanged(self):
        previous={"sourceStageId":"SDP-VT 01","number":1,"slug":"tappa-sdp-vt-01",
                  "sourceUrl":"https://www.visittrentino.info/it/guida/tour/a_tour_1",
                  "detailVerified":True}
        out,errors=imp.run(lambda _:b"site temporarily unavailable",
                           cached={imp.SOURCE_ID:[previous]})
        self.assertEqual(out[imp.SOURCE_ID],[previous])
        self.assertTrue(errors)

    def test_dossiers_only_when_each_stage_passes_source_detail_gate(self):
        groups=DOC["stageGroups"]
        source={g["sourceUrl"]:index_page(g) for g in groups}
        # Build the exact source-based rows with the same bounded indexing logic.
        inputs=[]
        for group in groups:
            inputs.extend(imp.parse_area_page(source[group["sourceUrl"]],group))
        for i,(title,url) in enumerate(inputs,1):
            fr,to=imp.split_endpoints(title)
            source[url]=detail({"from":fr,"to":to,"number":i})
        def fetch(url):
            if url not in source:raise AssertionError(url)
            return source[url]
        found,errors=imp.run(fetch)
        self.assertFalse(errors,errors)
        rows=found[imp.SOURCE_ID]
        self.assertEqual(len(rows),34)
        self.assertEqual(sum(x["detailVerified"] is True for x in rows),34)
        parent=asm.build([],
             json.loads(asm.REGISTRY.read_text(encoding="utf-8")),
             json.loads(asm.STAGES.read_text(encoding="utf-8")))
        result=asm._attach_official_harvest(parent,{"schemaVersion":"1.0",
                   "projects":found,"tracks":{}})
        pace=next(p for p in result if p["slug"]==imp.SOURCE_ID)
        self.assertEqual(len(pace["documentedStages"]),34)
        self.assertTrue(all(not x["quality"]["sourceGpxGeometryValidated"]
                            for x in pace["documentedStages"]))

if __name__=="__main__":
    unittest.main()
