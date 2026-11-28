"""SAT historical nominal catalogue is dated 2025, NOT 2026 verified categories."""
import json
from hashlib import sha256
from pathlib import Path
import tempfile
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from audit_sat_nominal_categories_v1 import (
    parse_catalogue_text, parse_catalogue_bbox, build_audit, match_with_kml, CHANNEL, PDF_URL, AS_OF,
)

SOURCE = b"%PDF-1.4\noriginal SAT fixture only\n"
FIXTURE = """CATASTO SAT al 30.11.2025
N.   nuovo      denominazione                 Difficoltà    ed PAT     Località di Partenza           Località di Arrivo          Lunghezza (m) Attrezzature (m)
E105              SENTIERO DI PROVA          E              SAA        RIFUGIO X                     PASSO Y                  8140           32
E141              VIA FERRATA TEST           EEA-D          VF         QUOTA 1545                    PUNTO Z                  3450           130
E200                                         E              SA         BASE                         CIMA                     1300           0
E222          NON TIPIZZATO                 EE             XXX        PUNTO A                       PUNTO B                 2500           0
E999              AMBIGUO                    EE             SAA        MISSING COLUMNS
"""


def live_row(number, grade="E", length=8140, review=False):
    return {
        "sourceIds": {"satTrailNumberReported": number},
        "originalDifficulty": {"value": grade},
        "facts": {"lengthInclinedReportedM": {"value": length}},
        "quality": {"requiresReview": review},
    }


def live(rows=None):
    return {
        "releaseChannel": "SAT_TRAILS_TYPED_SOURCE_G0_V1",
        "isPublished": False,
        "sourceArchiveSha256": "a" * 64,
        "records": rows or [live_row("E105"),
                            live_row("E141", "EEA-D", 3455),
                            live_row("E200", "EE", 1300),
                            live_row("O500", "E", 9000)],
    }


class SATNominalHistoricalG0Tests(unittest.TestCase):
    def test_pdf_bbox_recovers_categories_despite_name_overlap(self):
        bbox = """<html xmlns="http://www.w3.org/1999/xhtml"><body><doc>
        <page width="841.920040" height="1190.520020">
          <word xMin="18.960001" yMin="89.432868">E211</word>
          <word xMin="229.100001" yMin="89.432868">TRAEE</word>
          <word xMin="239.519989" yMin="89.432868">EE</word>
          <word xMin="289.080002" yMin="89.432868">SAA</word>
          <word xMin="735.119980" yMin="89.432868">6030</word>
          <word xMin="805.199982" yMin="89.432868">125</word>
          <word xMin="18.960001" yMin="100.832868">O336</word>
          <word xMin="214.400000" yMin="100.832868">OVERPRINTED</word>
          <word xMin="289.080002" yMin="100.832868">VF</word>
          <word xMin="735.119980" yMin="100.832868">1590</word>
          <word xMin="805.199982" yMin="100.832868">245</word>
        </page></doc></body></html>"""
        rows, issues, total = parse_catalogue_bbox(bbox)
        self.assertEqual(total, 2)
        self.assertEqual([r["historicalOfficialCategory"] for r in rows], ["SAA", "VF"])
        self.assertEqual(rows[0]["originalDifficulty2025"], "EE")
        self.assertIsNone(rows[1]["originalDifficulty2025"])
        self.assertTrue(rows[0]["quality"]["historicalDifficultyCellReadable"])
        self.assertFalse(rows[1]["quality"]["historicalDifficultyCellReadable"])
        self.assertEqual(len(issues), 1)
        doc = build_audit(SOURCE, bbox, live(), "2026-11-28T16:00:00Z")
        self.assertFalse(doc["current2026CategoriesVerified"])
        self.assertEqual(doc["source"]["historicalCategoryExtractionMethod"],
                         "fixed_source_pdf_column_bbox_v1")

    def test_four_digit_equipment_length_is_not_rejected_or_dropped(self):
        bbox = """<html xmlns="http://www.w3.org/1999/xhtml"><body><doc>
        <page width="841.920040" height="1190.520020">
          <word xMin="18.960001" yMin="66.632865">O305A</word>
          <word xMin="239.519989" yMin="66.632865">EEA-D</word>
          <word xMin="289.080002" yMin="66.632865">VF</word>
          <word xMin="735.119980" yMin="66.632865">3560</word>
          <word xMin="801.000000" yMin="66.632865">1065</word>
        </page></doc></body></html>"""
        parsed, held, code_count = parse_catalogue_bbox(bbox)
        self.assertEqual(code_count, 1)
        self.assertEqual(held, [])
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0]["satTrailNumber"], "O305A")
        self.assertEqual(parsed[0]["historicalOfficialCategory"], "VF")
        self.assertEqual(parsed[0]["historicalEquippedLengthM"], 1065)
        self.assertEqual(parsed[0]["historicalLengthInclinedM"], 3560)

    def test_changed_source_pdf_column_geometry_fails_closed(self):
        bbox = """<html xmlns="http://www.w3.org/1999/xhtml"><body><doc>
        <page width="700" height="1000"><word xMin="18.96" yMin="89.43">E211</word>
        </page></doc></body></html>"""
        with self.assertRaisesRegex(ValueError, "layout"):
            parse_catalogue_bbox(bbox)

    def test_parse_original_column_category_not_technical_difficulty(self):
        records, held, source_lines = parse_catalogue_text(FIXTURE)
        self.assertEqual(source_lines, 5)
        self.assertEqual(len(records), 3)
        self.assertEqual([r["historicalOfficialCategory"] for r in records], ["SAA", "VF", "SA"])
        self.assertEqual(records[1]["historicalEquippedLengthM"], 130)
        self.assertEqual(records[0]["historicalLengthInclinedM"], 8140)
        self.assertEqual(records[1]["sourceDate"], AS_OF)
        self.assertFalse(records[1]["quality"]["current2026CategoryVerified"])
        self.assertEqual(len(held), 2)

    def test_reconcile_names_only_by_unique_code_and_report_grade_deltas(self):
        records, _, _ = parse_catalogue_text(FIXTURE)
        rows, count = match_with_kml(records, live())
        self.assertEqual(count["historical_consistent_review_only"], 2)
        self.assertEqual(count["historical_current_conflict"], 1)
        self.assertEqual(count["currentCodesAbsentInHistoricalPdf"], 1)
        self.assertEqual({r["satTrailNumber"]: r["status"] for r in rows}, {
            "E105": "historical_consistent_review_only",
            "E141": "historical_consistent_review_only",
            "E200": "historical_current_conflict",
        })
        self.assertTrue(all(r["quality"]["classificationCanBePublished"] is False for r in rows))

    def test_duplicates_not_merged_even_if_source_codes_match(self):
        records, _, _ = parse_catalogue_text(FIXTURE)
        dup = live([live_row("E105"), live_row("E105")])
        rows, c = match_with_kml(records, dup)
        self.assertEqual(rows[0]["status"], "current_duplicate")
        self.assertEqual(c["current_duplicate"], 1)
        records.append(dict(records[0]))
        rows, c = match_with_kml(records, live())
        self.assertEqual(c["historicalDuplicateCodes"], 2)

    def test_negative_revisions_and_source_anomalies_held(self):
        records, _, _ = parse_catalogue_text(FIXTURE)
        x = live([live_row("E105", length=2500, review=True)])
        rows, _ = match_with_kml(records, x)
        self.assertEqual(rows[0]["status"], "historical_current_conflict")

    def test_g0_report_has_provenance_and_no_publication(self):
        report = build_audit(SOURCE, FIXTURE, live(), "2026-11-28T16:20:00Z")
        self.assertEqual(report["releaseChannel"], CHANNEL)
        self.assertFalse(report["isPublished"])
        self.assertFalse(report["seoIndexable"])
        self.assertFalse(report["quality"]["automaticFerrataClassificationAllowed"])
        self.assertFalse(report["quality"]["publicationAllowed"])
        self.assertFalse(report["quality"]["routingAllowed"])
        self.assertEqual(report["source"]["nominalCatalogueUrl"], PDF_URL)
        self.assertEqual(report["source"]["originalPdfSha256"], sha256(SOURCE).hexdigest())
        self.assertEqual(report["source"]["historicalAsOf"], AS_OF)
        self.assertEqual(report["counts"]["historicalCategoryDistribution"],
                         {"SA": 1, "SAA": 1, "VF": 1})

    def test_archive_fails_closed_when_not_original_pdf(self):
        with self.assertRaisesRegex(ValueError, "PDF"):
            build_audit(b"html page", FIXTURE, live(), "now")

    def test_kml_requires_correct_staging_contract(self):
        rows, _, _ = parse_catalogue_text(FIXTURE)
        x = live()
        x["isPublished"] = True
        with self.assertRaises(ValueError):
            match_with_kml(rows, x)
        x = live()
        x["releaseChannel"] = "SAT_G2"
        with self.assertRaises(ValueError):
            match_with_kml(rows, x)

    def test_nonzero_historical_counts_dont_certify_current_year(self):
        report = build_audit(SOURCE, FIXTURE, live(), "now")
        self.assertEqual(report["counts"]["public2026OverviewOnlyNotRowVerified"],
                         {"SA": 870, "SAA": 142, "VF": 69})
        self.assertFalse(report["current2026CategoriesVerified"])
        self.assertTrue(all(r["quality"]["gate"] == "G0" for r in report["historicalSourceRecords"]))


if __name__ == "__main__":
    unittest.main()
