"""Official Garda Trentino crags: facts only, no crosswalk or publication."""
import json
from pathlib import Path
import tempfile
import unittest

from scripts.import_gardatrentino_climbing_g0_v1 import (
    SEEDS, parse_one, run,
)

TS = "2026-11-29T05:45:00+00:00"


def html(name, count=11, low="5a", high="6a", length="24/75 mt",
         status="Chiuso temporaneamente", exposure="sud"):
    return f"""<!doctype html><html lang="it"><head>
    <script>let data='NON DISPONIBILE';</script></head><body><header>Menu</header>
    <main><h1>Falesia {name}</h1><div class="content">
      <p>{count} vie d'arrampicata dal {low} al {high}</p>
      <p>Esposizione: {exposure}</p><p>Lunghezza vie: {length}</p>
      <p>COME ARRIVARE: parcheggio 40.000 N, 10.000 E</p>
      <div>Periodo d'apertura</div><div>{status}</div>
      <div>Potrebbe interessarti anche...</div><div>sempre aperto</div>
    </div></main></body></html>"""


class GardaTrentinoTests(unittest.TestCase):
    def test_closed_source_fact_preserved_no_safety_or_identity(self):
        rec, reason = parse_one(html("Placche di Baone"),"8631",TS)
        self.assertIsNone(reason)
        self.assertEqual(rec["source"]["url"],
                         "https://www.gardatrentino.it/it/info/falesia-placche-di-baone_8631")
        self.assertEqual(rec["facts"]["openingStatusReported"]["value"], "temporarily_closed")
        self.assertEqual(rec["facts"]["routesCountReported"]["value"], 11)
        self.assertEqual(rec["facts"]["gradeMinReported"]["value"], "5a")
        self.assertEqual(rec["facts"]["gradeMaxReported"]["value"], "6a")
        self.assertEqual(rec["facts"]["routeLengthMaxReportedM"]["value"], 75)
        self.assertEqual(rec["geo"]["point"], None)
        self.assertEqual(rec["quality"]["gate"], "G0")
        self.assertFalse(rec["quality"]["seoIndexable"])
        self.assertFalse(rec["quality"]["publishable"])
        self.assertEqual(rec["relations"], [])
        self.assertEqual(rec["routes"], [])
        self.assertIsNone(rec["facts"]["routesCountReported"]["licence"])

    def test_compound_grade_is_not_truncated_or_rescaled(self):
        rec, reason = parse_one(html("San Siro",count=85,low="5b",
                                     high="8b+/c",length="8/63 m",
                                     status="sempre aperto"),"57261",TS)
        self.assertIsNone(reason)
        self.assertEqual(rec["facts"]["gradeMaxReported"]["value"],"8b+/c")
        self.assertEqual(rec["facts"]["openingStatusReported"]["value"],"always_open_reported")
        self.assertFalse(rec["quality"]["noAccessOrSafetyInference"] is False)

    def test_earlier_seo_title_is_not_used_as_fact_source(self):
        doc=html("Placche di Baone").replace(
            "<script>", "<title>Falesia Placche di Baone 999 vie dal 8a al 9c</title><script>")
        rec, reason=parse_one(doc,"8631",TS)
        self.assertIsNone(reason)
        self.assertEqual(rec["facts"]["routesCountReported"]["value"],11)

    def test_name_mismatch_fails_closed(self):
        rec, reason = parse_one(html("Un'altra falesia"),"8631",TS)
        self.assertIsNone(rec)
        self.assertEqual(reason,"official_name_mismatch")

    def test_id_not_observed_is_not_enumerated(self):
        with self.assertRaises(ValueError):
            parse_one(html("Placche di Baone"),"8632",TS)

    def test_missing_status_not_interpreted_from_suggested_card(self):
        payload=html("Placche di Baone").replace("Periodo d'apertura",
                                                 "Servizi e galleria")
        rec, reason = parse_one(payload,"8631",TS)
        self.assertIsNone(rec)
        self.assertEqual(reason,"missing_official_status")

    def test_unexpected_status_never_inferred_open(self):
        rec, reason = parse_one(html("Segrom",count=128,status="Da verificare"),"8885",TS)
        self.assertIsNone(rec)
        self.assertEqual(reason,"unrecognized_official_status")

    def test_ambiguous_route_counts_held_for_review(self):
        rec, reason = parse_one(html("Abissi",count=40).replace("vie d'arrampicata dal 5a al 6a","vie disponibili"),
                                "8880",TS)
        self.assertIsNone(rec)
        self.assertEqual(reason,"ambiguous_route_count")

    def test_status_field_is_not_parking_or_access_coordinates(self):
        rec,reason=parse_one(html("Belvedere",count=54),"8676",TS)
        self.assertIsNone(reason)
        self.assertIsNone(rec["geo"]["point"])
        self.assertFalse(rec["accessPointVerified"])
        self.assertNotIn("parking",rec)

    def test_invalid_length_range_rejected(self):
        rec,reason=parse_one(html("Piazzole",length="85/12 mt"),"8894",TS)
        self.assertIsNone(rec)
        self.assertEqual(reason,"invalid_route_length_range")

    def test_snapshot_and_replay_idempotent_offline(self):
        with tempfile.TemporaryDirectory() as directory:
            tmp=Path(directory)
            fixture=tmp/"fixtures"
            output=tmp/"build"
            fixture.mkdir()
            (fixture/"8631.html").write_text(html("Placche di Baone"),encoding="utf-8")
            (fixture/"8885.html").write_text(html("Segrom",count=128,low="4b",high="8a"),
                                             encoding="utf-8")
            ids=["8631","8885"]
            one=run(ids,fixture,TS,output=output)
            first=(output/"normalized.json").read_bytes()
            two=run(ids,fixture,TS,output=output)
            self.assertEqual(one,two)
            self.assertEqual(first,(output/"normalized.json").read_bytes())
            self.assertEqual(one["normalizedG0"],2)
            self.assertEqual(one["temporarilyClosedReported"],2)
            self.assertFalse(one["isPublished"])
            rows=json.loads(first)["records"]
            self.assertEqual(len(rows),2)
            self.assertTrue(all(row["quality"]["gate"]=="G0" for row in rows))
            self.assertEqual(len(json.loads((output/"source-manifest.json").read_text())["sources"]),2)

    def test_missing_one_fixture_cannot_pass_complete_gate(self):
        with tempfile.TemporaryDirectory() as directory:
            tmp=Path(directory)
            (tmp/"8631.html").write_text(html("Placche di Baone"))
            with self.assertRaises(RuntimeError):
                run(["8631","8885"],tmp,TS,output=tmp/"build")
            report=json.loads((tmp/"build"/"report.json").read_text())
            self.assertEqual(report["failureCount"],1)
            self.assertEqual(report["normalizedG0"],1)

    def test_invalid_scope_rejected_without_network(self):
        with self.assertRaises(ValueError):
            run(["8631","8631"],Path("/missing"),TS)
        with self.assertRaises(ValueError):
            run(["9988"],Path("/missing"),TS)
        with self.assertRaises(ValueError):
            run(list(SEEDS)+["9988"],Path("/missing"),TS)


if __name__ == "__main__":
    unittest.main()
