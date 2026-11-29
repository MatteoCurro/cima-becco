"""AV9 source-edition quality: 21 publisher legs, 23 IDM/14 DMO provenance."""
import sys,json,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_alta_via_9_independent_v1 as av9
import assemble_treks as asm
DOC=json.loads(av9.MANIFEST.read_text(encoding="utf-8"))

def fixture():
    html="<main>"
    for n in range(1,22):
        if n==1:
            from_,to="Bolzano","Tiers / Weißlahnbad"
            facts="↑900 m · by bus/taxi/car"
        elif n==21:
            from_,to="Danta","Santo Stefano di Cadore"
            facts="↓500 m · 45 min · Grade E"
        else:
            from_,to=f"Rifugio {n}",f"Rifugio {n+1}"
            facts="↑1,250 m ↓800 m · 5 hrs 30 min · Grade EE / EEA"
        html+=f"<h4>Stage {n}: {from_} → Passo {n} → {to}</h4>"
        html+=f"<p>Report an Issue</p><p>{facts}</p><p>A source itinerary paragraph only.</p>"
    return (html+"</main>").encode()

class AltaVia9Test(unittest.TestCase):
    def test_official_edition_discrepancies_and_publication_gates(self):
        self.assertEqual(DOC["expectedSourceStages"],21)
        self.assertEqual(DOC["officialIndependentEdition"]["publishedSegments"],23)
        self.assertEqual(DOC["regionalEdition"]["publishedStages"],14)
        rows=av9.parse_edition(fixture(),DOC)
        self.assertEqual(len(rows),21)
        self.assertEqual([r["number"] for r in rows],list(range(1,22)))
        self.assertFalse(rows[0]["detailVerified"])
        self.assertTrue(rows[0]["sourceTransferRequired"])
        self.assertEqual(sum(r["detailVerified"] for r in rows),20)
        self.assertEqual(rows[1]["reportedDurationMinutes"],330)
        self.assertEqual(rows[1]["reportedGainM"],1250)
        self.assertEqual(rows[1]["reportedLossM"],800)
        self.assertEqual(rows[1]["reportedDifficulty"],"EE / EEA")
        self.assertEqual(rows[-1]["reportedDurationMinutes"],45)
        self.assertEqual(rows[-1]["reportedLossM"],500)
        self.assertTrue(all(not r.get("gpxUrl") and not r.get("geometryPath") for r in rows))
        self.assertTrue(all("independent_publisher" in r["sourceRouteClaim"] for r in rows))

    def test_missing_duplicate_or_non_bounded_technical_facts_are_not_promoted(self):
        bad=fixture().replace(b"Stage 21:",b"Stage 20:")
        with self.assertRaisesRegex(ValueError,"ordered"):
            av9.parse_edition(bad,DOC)
        bad=fixture().replace(b"5 hrs 30 min",b"unknown time",1)
        stage=av9.parse_edition(bad,DOC)[1]
        self.assertFalse(stage["detailVerified"])
        self.assertTrue(stage["sourceReviewRequired"])
        self.assertNotIn("gpxUrl",stage)

    def test_parent_has_twenty_independently_documented_dossiers_without_geometry(self):
        rows=av9.parse_edition(fixture(),DOC)
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        joined=asm._attach_official_harvest(base,{"schemaVersion":"1.0",
             "projects":{"alta-via-dolomiti-9":rows},"tracks":{}})
        parent=next(x for x in joined if x["slug"]=="alta-via-dolomiti-9")
        self.assertEqual(len(parent["documentedStages"]),20)
        self.assertNotIn("tappa-av9-at-01",[r["slug"] for r in parent["documentedStages"]])
        self.assertTrue(all(not r["quality"]["sourceGpxGeometryValidated"] for r in parent["documentedStages"]))
        self.assertTrue(all(r["sourceEditionPublishedStages"]==21 for r in parent["documentedStages"]))

    def test_realistic_nested_headings_and_adjacent_variants_do_not_contaminate_metrics(self):
        html=fixture().replace(
          b"<h4>Stage 2: Rifugio 2 - Rifugio 3</h4>",
          b"<h4><span>Stage 2:</span> <strong>Rifugio 2 - Rifugio 3</strong></h4>"
        )
        # Keep original unrelated photo captions; do not let Variant 2 become
        # the section's ascent/duration instead of the actual main stage.
        html=html.replace(
            b"<p>Report an Issue</p><p>",
            b"<h5>Report an Issue</h5><p>",1
        )
        html=html.replace(
            b"<h4>Stage 3:",
            b"<h4>Variant 2: Rifugio 2 - Rifugio alternativo</h4>"
            b"<p>\xe2\x86\x911300 m \xc2\xb7 6 hrs \xc2\xb7 Grade EEA</p>"
            b"<h4>Stage 3:",1
        )
        rows=av9.parse_edition(html,DOC)
        self.assertEqual(len(rows),21)
        self.assertEqual(rows[1]["reportedGainM"],1250)
        self.assertEqual(rows[1]["reportedDurationMinutes"],330)
        self.assertTrue(rows[1]["detailVerified"])

    def test_source_outage_cannot_erase_previous_verified_rows(self):
        rows=av9.parse_edition(fixture(),DOC)
        stale=[{**r,"sourceLastVerifiedOn":"2025-01-01"} for r in rows]
        def blocked(url):raise OSError("rate limited")
        saved,errors=av9.run(blocked,{"alta-via-dolomiti-9":stale})
        self.assertEqual(len(saved["alta-via-dolomiti-9"]),21)
        self.assertTrue(errors)

if __name__=="__main__":
    unittest.main()
