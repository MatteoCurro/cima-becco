"""Official APT-derived GPX links augment, never replace, 35-day Pace facts."""
import sys,unittest,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_pace_apt_gpx_v1 as apt
from import_trekking_stage_gpx_v1 import download_track

DOC=json.loads(apt.REGISTRY.read_text(encoding="utf-8"))
def original_stage(n):
    r=next(x for x in DOC["records"] if x["sourceStageId"]==f"SDP {n:02d}")
    return {"number":n,"sourceStageId":f"SDP {n:02d}",
            "sourceUrl":f"https://www.visittrentino.info/it/guida/tour/original-route_tour_{r['routeId']}",
            "from":r["from"],"to":r["to"],
            "reportedDistanceKm":r["reportedDistanceKm"]}

def partner_page(record,km=None):
    fr,to=record["from"],record["to"]
    km=record["reportedDistanceKm"] if km is None else km
    # Identical facts published as direct blocks or as inline content must
    # be parsed identically and cannot be borrowed from nearby routes.
    return (f"<html><h1>Sentiero della Pace: Da {fr} a {to}</h1>"
            f"<p>Lunghezza {str(km).replace('.',',')} km</p>"
            "<p>Durata 5:20 h</p><p>Salita 1.131 m</p>"
            "<p>Discesa 570 m</p>"
            f'<a href="{record["gpxUrl"]}">Download GPX</a>'
            "</html>").encode()

class OfficialAPTTests(unittest.TestCase):
    def test_four_original_sources_match_exact_tour_ids(self):
        self.assertEqual(len(DOC["records"]),4)
        self.assertTrue(apt.same_place("Torbole-Nago","Nago"))
        self.assertTrue(apt.same_place("Nago","Torbole-Nago"))
        self.assertFalse(apt.same_place("Arco","Nago"))
        for rec in DOC["records"]:
            n=int(rec["sourceStageId"].split()[1])
            stage=original_stage(n)
            self.assertEqual(apt.match_record(stage),rec)
            parsed=apt.parse_apt_card(stage,rec,partner_page(rec))
            self.assertTrue(parsed["detailVerified"])
            self.assertEqual(parsed["gpxUrl"],rec["gpxUrl"])
            self.assertEqual(parsed["reportedGainM"],1131)
            self.assertEqual(parsed["reportedLossM"],570)
            self.assertEqual(parsed["reportedDistanceKm"],rec["reportedDistanceKm"])
            self.assertEqual(parsed["sourceG1AlternateUrl"],rec["portalUrl"])
            self.assertFalse(parsed.get("geometryPath"))
        first=apt.parse_apt_card(original_stage(1),DOC["records"][0],partner_page(DOC["records"][0]))
        self.assertTrue(first["sourceIntermodalVariant"])
        self.assertIn("cabinovia",first["sourceSafetyReview"])

    def test_canonical_apt_valdisole_original_stage_url_is_not_stale(self):
        first=DOC["records"][0]
        self.assertEqual(first["portalUrl"],
             "https://www.visitvaldisole.it/it/activity/"
             "sentierodellapace_dapassotonalearifugiomandron-34582")
        self.assertIn("sourcePageEvidence",first)
        self.assertEqual(first["routeId"],"804074470")
        self.assertEqual(first["reportedDistanceKm"],11.9)
        self.assertEqual(first["gpxUrl"],
             "https://www.outdooractive.com/download.tour.gpx?"
             "i=804074470&key=IW9HPSGZ-EMWGKNJI-4OSSYGHH&project=api-valdisole")

    def test_original_download_absent_or_mismatched_provider_route_is_rejected(self):
        first=DOC["records"][0]
        stage=original_stage(1)
        wrong={**stage,"sourceUrl":stage["sourceUrl"].replace(first["routeId"],"999999")}
        with self.assertRaisesRegex(ValueError,"does not match"):
            apt.match_record(wrong)
        with self.assertRaisesRegex(ValueError,"anchor"):
            apt.parse_apt_card(stage,first,
                partner_page(first).replace(b"Download GPX",b"Download PDF"))
        with self.assertRaisesRegex(ValueError,"technical"):
            apt.parse_apt_card(stage,first,partner_page(first,km="40,0"))
        with self.assertRaisesRegex(ValueError,"heading"):
            apt.parse_apt_card(stage,first,partner_page(first).replace(
               b"Rifugio Mandron</h1>",b"Rifugio Falso</h1>"))

    def test_unknown_pace_stage_never_gets_a_guessed_gpx(self):
        row={"number":35,"sourceStageId":"SDP 35",
             "sourceUrl":"https://www.visittrentino.info/it/guida/tour/pace_tour_804030767",
             "from":"Rifugio Contrin","to":"Malga Ciapela"}
        self.assertIsNone(apt.match_record(row))
        accepted,issue=apt.augment(row,lambda _:(_ for _ in ()).throw(
                              AssertionError("No APT source exists")))
        self.assertEqual(accepted,row)
        self.assertIsNone(issue)

    def test_bad_apt_provider_response_preserves_original_g1(self):
        first=DOC["records"][0]
        stage=original_stage(1)
        stage["detailVerified"]=True
        stage["reportedDurationMinutes"]=320
        accepted,issue=apt.augment(stage,lambda _:b"<html>upstream challenge</html>")
        self.assertEqual(accepted,stage)
        self.assertIn("pending",issue)
        self.assertTrue(accepted["detailVerified"])

if __name__=="__main__":
    unittest.main()
