"""AV9 21-stage independent edition, 14-stage official DMO distinction, no GPX."""
import json,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_av9_independent_v1 as av
import assemble_treks as asm
DOC=json.loads(av.REGISTRY.read_text(encoding="utf-8"))

def fixture():
    out=["<article>"]
    for n in range(1,22):
        title=(f"Tappa {n}: Bolzano → Tires/Bagni di Lavina Bianca"
               if n==1 else
               f"Tappa {n}: Rifugio {n} → Forcella {n} → Rifugio {n+1}")
        out.append(f"<h4>{title}</h4>")
        metrics=("↑900 m · in bus/taxi/auto" if n==1 else
                 f"↑{300+n} m ↓{200+n} m · 3 ore 45 min · Grado EEA (UIAA II)")
        out.append(f"<p>{metrics}</p>")
        out.append("<p>Questo è un percorso originale di alta montagna, con un passaggio documentato.</p>")
    return ("".join(out)+"</article>").encode()

class AV9SourceEdition(unittest.TestCase):
    def test_twentyone_independent_stages_not_conflated_with_official14(self):
        data=av.parse_source(fixture(),DOC)
        self.assertEqual(len(data),21)
        self.assertEqual(len({x["sourceStageId"] for x in data}),21)
        self.assertEqual(sum(x["detailVerified"] for x in data),20)
        self.assertFalse(data[0]["detailVerified"])
        self.assertTrue(all(x["sourcePublisherIsOfficial"] is False for x in data))
        self.assertTrue(all("14 tappe" in x["sourceEditionDiscrepancy"] for x in data))
        self.assertEqual(data[1]["reportedDurationMinutes"],225)
        self.assertEqual(data[1]["reportedGainM"],302)
        self.assertEqual(data[1]["reportedLossM"],202)
        self.assertEqual(data[1]["sourceIntermediatePlaces"],["Forcella 2"])
        self.assertEqual(data[1]["reportedDifficulty"],"EEA (UIAA II)")
        self.assertIn("EEA",data[1]["sourceTechnicalHazard"])
        self.assertFalse(any(x.get("gpxUrl") for x in data))

    def test_original_mixed_difficulty_E_EE_and_explicit_UIAA_grade(self):
        first=fixture().replace(
            "Grado EEA (UIAA II)".encode("utf-8"),
            "Grado E/EE".encode("utf-8"),1)
        item=av.parse_source(first,DOC)
        self.assertEqual(item[1]["reportedDifficulty"],"E/EE")
        self.assertEqual(item[2]["reportedDifficulty"],"EEA (UIAA II)")
        # The 21 numbered headings are still original-source facts only,
        # without any inferred geometry from nearby local paths.
        self.assertFalse(any(x.get("gpxUrl") for x in item))

    def test_missing_or_duplicate_stage_number_fails_closed(self):
        with self.assertRaisesRegex(ValueError,"21"):
            av.parse_source(fixture().replace(b"Tappa 21:",b"Variante 21:"),DOC)
        with self.assertRaisesRegex(ValueError,"numbered"):
            av.parse_source(fixture().replace(b"Tappa 21:",b"Tappa 20:"),DOC)

    def test_wrong_technical_metric_stays_g0_without_guessed_gpx(self):
        raw=fixture().replace("↑302 m ↓202 m · 3 ore 45 min".encode("utf-8"),
                              "dislivello non disponibile · durata non disponibile".encode("utf-8"))
        items=av.parse_source(raw,DOC)
        self.assertFalse(items[1]["detailVerified"])
        self.assertTrue(items[1]["sourceReviewRequired"])
        self.assertIsNone(items[1]["reportedGainM"])
        self.assertIsNone(items[1]["reportedDurationMinutes"])

    def test_temporarily_blocked_provider_preserves_previous_cache(self):
        def error(url):raise OSError("provider rate limit")
        prior=av.parse_source(fixture(),DOC)
        result,issues=av.run(error,prior={"alta-via-dolomiti-9":prior})
        self.assertEqual(len(result["alta-via-dolomiti-9"]),21)
        self.assertFalse(issues)
        result,issues=av.run(error)
        self.assertFalse(result)
        self.assertTrue(issues)

    def test_previous_next_and_SEO_only_for_twenty_stage_facts(self):
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        rows=av.parse_source(fixture(),DOC)
        final=asm._attach_official_harvest(base,{
            "schemaVersion":"1.0","projects":{"alta-via-dolomiti-9":rows},"tracks":{}})
        trek=next(x for x in final if x["slug"]=="alta-via-dolomiti-9")
        self.assertEqual(len(trek["documentedStages"]),20)
        self.assertEqual(trek["documentedStages"][0]["slug"],"tappa-alta-via-9-02")
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"] for x in trek["documentedStages"]))
        self.assertIn("Rifugio 3",trek["documentedStages"][0]["editorial"]["description"])

if __name__=="__main__":
    unittest.main()
