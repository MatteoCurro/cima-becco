"""Reproducible, attributed FVG crag metadata without map/SEO promotion."""
import json
from pathlib import Path
import tempfile
import unittest

from scripts.import_fvg_climbing_g0_v1 import (
    SEEDS, official_url, parse_one, run,
)

TS = "2026-11-29T07:00:00+00:00"


def fixture(name, *, elevation="750", include_season=True,
            direction="Sud", content_after=""):
    return (
        "<html><body><nav>Vie percorsi 999</nav>"
        f"<h1>{name}</h1>"
        "<p>Accesso: descrizione che NON va archiviata.</p>"
        "<h2>Informazioni generali:</h2>"
        f"<div>Orientamento: {direction}</div>"
        f"<div>Quota: {elevation} m</div>"
        + ("<p>Periodo consigliato: da maggio a settembre</p>" if include_season else "")
        + "<div>Inclinazione della parete: muro e placca</div>"
        "<p>Avvicinamento: 1 minuto</p>"
        "<p>Difficoltà degli itinerari della falesia: 4 5 6a 6b 7a 8a</p>"
        "6 23 17 5 1 0 0 0"
        "<h2>Avvertenze!</h2> Il materiale va verificato sul posto."
        + content_after + "</body></html>"
    )


class FVGSourceContractTests(unittest.TestCase):
    def test_extracts_only_specific_labelled_facts(self):
        rec, reason = parse_one(fixture(SEEDS["erto-no-big"][1]), "erto-no-big", TS)
        self.assertIsNone(reason)
        self.assertEqual(rec["name"], "Erto - settore No Big")
        self.assertEqual(rec["facts"]["orientationReported"]["value"], "sud")
        self.assertEqual(rec["facts"]["baseAltitudeReportedM"]["value"], 750)
        self.assertEqual(rec["facts"]["recommendedSeasonReported"]["value"],
                         {"fromMonth": "maggio", "toMonth": "settembre"})
        self.assertEqual(rec["facts"]["approachDurationReportedText"]["value"], "1 minuto")
        self.assertEqual(rec["source"]["licence"], None)
        self.assertEqual(rec["quality"]["gate"], "G0")
        self.assertIsNone(rec["geo"]["point"])
        self.assertIsNone(rec["slug"])
        self.assertFalse(rec["quality"]["publishable"])
        self.assertFalse(rec["quality"]["seoIndexable"])
        self.assertFalse(rec["openingStatusVerified"])
        self.assertEqual(rec["routes"], [])
        self.assertNotIn("routesCountReported", rec["facts"])
        self.assertNotIn("descrizione", json.dumps(rec, ensure_ascii=False).lower())

    def test_source_heading_must_be_exact_not_neighbour_or_menu(self):
        rec, reason = parse_one(fixture("Erto - settore No Big"),
                                "avostanis-placche", TS)
        self.assertIsNone(rec)
        self.assertEqual(reason, "official_heading_missing_or_different")

    def test_no_facts_from_menu_before_target_h1(self):
        html = "<header>Orientamento: Ovest Quota: 3200 m</header>"
        html += fixture(SEEDS["erto-no-big"][1], elevation="750", direction="Sud")
        rec, _ = parse_one(html, "erto-no-big", TS)
        self.assertEqual(rec["facts"]["baseAltitudeReportedM"]["value"], 750)
        self.assertEqual(rec["facts"]["orientationReported"]["value"], "sud")

    def test_unreasonable_elevation_fails_closed(self):
        rec, reason = parse_one(
            fixture(SEEDS["erto-no-big"][1], elevation="9000"), "erto-no-big", TS)
        self.assertIsNone(rec)
        self.assertEqual(reason, "invalid_reported_altitude")

    def test_sparse_page_remains_review_not_route_inference(self):
        rec, reason = parse_one(
            fixture(SEEDS["erto-no-big"][1], include_season=False,
                    content_after="altro testo"), "erto-no-big", TS)
        self.assertIsNotNone(rec)  # orientation, altitude and approach remain.
        self.assertIsNone(reason)
        rec, reason = parse_one(
            "<h1>Erto - settore No Big</h1><p>Nessuna tabella dati</p>",
            "erto-no-big", TS)
        self.assertIsNone(rec)
        self.assertEqual(reason, "technical_section_missing")

    def test_bounded_registry_and_url(self):
        self.assertEqual(len(SEEDS), 4)
        self.assertIn("LangSetCMS=it", official_url("erto-no-big"))
        with self.assertRaises(ValueError):
            run(["unknown"], retrieved_at=TS)
        with self.assertRaises(ValueError):
            run(["erto-no-big", "erto-no-big"], retrieved_at=TS)

    def test_three_independent_official_pages_staging_only(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            fixtures = p / "fixtures"
            fixtures.mkdir()
            ids = ["erto-no-big", "avostanis-placche", "val-romana-bassa"]
            for key in ids:
                (fixtures / (key + ".html")).write_text(
                    fixture(SEEDS[key][1], elevation="1.950" if key=="avostanis-placche" else "750"),
                    encoding="utf-8")
            report = run(ids, fixture_dir=fixtures, retrieved_at=TS, output=p/"stage")
            self.assertEqual(report["normalizedG0"], 3)
            self.assertEqual(report["publishedG1"], 0)
            self.assertEqual(report["publishedG2"], 0)
            self.assertEqual(report["seoPagesCreated"], 0)
            self.assertFalse(report["isPublished"])
            data=json.loads((p/"stage"/"normalized.json").read_text())
            self.assertEqual(len(data["records"]),3)
            self.assertTrue(all(r["sourceCrosswalk"] is None and
                                not r["accessVerified"] for r in data["records"]))
            avostanis=next(x for x in data["records"] if x["sourceIds"]["turismofvg"]=="avostanis-placche")
            self.assertEqual(avostanis["facts"]["baseAltitudeReportedM"]["value"],1950)
            self.assertNotIn("Descrizioni", json.dumps(data))

    def test_missing_official_record_does_not_silently_publish_others(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            fixtures=p/"fixtures"
            fixtures.mkdir()
            (fixtures/"erto-no-big.html").write_text(fixture(SEEDS["erto-no-big"][1]))
            with self.assertRaises(RuntimeError):
                run(["erto-no-big","val-romana-bassa"],
                    fixture_dir=fixtures,retrieved_at=TS,
                    output=p/"stage",require_complete=True)
            report=json.loads((p/"stage"/"report.json").read_text())
            self.assertEqual(report["normalizedG0"],1)
            self.assertEqual(len(report["sourceFailures"]),1)
            self.assertFalse(report["isPublished"])


if __name__ == "__main__":
    unittest.main()
