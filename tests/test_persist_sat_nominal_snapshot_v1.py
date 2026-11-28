"""Persistent SAT nominal G0 snapshot must never assert VF/SAA current safety."""
from copy import deepcopy
from pathlib import Path
import json
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from persist_sat_nominal_snapshot_v1 import (
    snapshot_from_audit, AUDIT_CHANNEL, SNAPSHOT_CHANNEL, SHA, AS_OF,
)


def valid_audit():
    rows, comparisons = [], []
    counts = {"SA":870, "SAA":142, "VF":69}
    numbers = ["E" + str(n) for n in range(100, 1000)] + [
        "O" + str(n) for n in range(100, 281)]
    assert len(numbers) == 1081
    numbers[-1] = "E731"  # real PDF has one original duplicate number
    classes = ["SA"] * 870 + ["SAA"] * 142 + ["VF"] * 69
    for i, (code, cat) in enumerate(zip(numbers, classes), 1):
        rows.append({
            "satTrailNumber":code,
            "historicalOfficialCategory":cat,
            "originalDifficulty2025":"E" if i % 7 else None,
            "historicalLengthInclinedM":1500+i,
            "historicalEquippedLengthM":300 if cat=="VF" else 0,
            "sourceDate":AS_OF,
            "sourcePdfPage":1+i//100,
            "quality":{"current2026CategoryVerified":False},
        })
        comparisons.append({
            "satTrailNumber":code,
            "status":"historical_consistent_review_only" if i % 9 else "historical_current_conflict",
        })
    return {
        "releaseChannel":AUDIT_CHANNEL,"isPublished":False,
        "current2026CategoriesVerified":False,
        "quality":{"publicationAllowed":False,"automaticFerrataClassificationAllowed":False},
        "source":{"originalPdfSha256":SHA,"historicalAsOf":AS_OF,
                  "currentKmlSourceSha256":"a"*64,
                  "historicalCategoryExtractionMethod":"fixed_source_pdf_column_bbox_v1",
                  "nominalCatalogueUrl":"https://www.sat.tn.it/wp-content/uploads/2026/03/7.-Catasto-SAT-al-30.11.2025.pdf",
                  "overviewUrl":"https://www.sat.tn.it/sentieri/catasto/"},
        "counts":{"historicalCategoryDistribution":counts,"pdfRowsWithCode":1081,
                  "historicalCategoryRecordsParsed":1081,
                  "historicalCategoriesNumericallyEqualPublic2026Summary":True},
        "historicalSourceRecords":rows,
        "historicalComparisonsOnly":comparisons,
    }


class SATSnapshotG0Tests(unittest.TestCase):
    def test_1081_source_rows_survive_with_original_pdf_and_date(self):
        source = valid_audit()
        result = snapshot_from_audit(source)
        self.assertEqual(result["releaseChannel"], SNAPSHOT_CHANNEL)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["seoIndexable"])
        self.assertFalse(result["quality"]["current2026CategoriesVerified"])
        self.assertFalse(result["quality"]["routingAllowed"])
        self.assertEqual(result["counts"]["historicalSourceRows"], 1081)
        self.assertEqual(result["counts"]["historicalCategoryDistribution"],
                         {"SA":870, "SAA":142, "VF":69})
        self.assertEqual(result["source"]["originalPdfSha256"], SHA)
        self.assertEqual(result["source"]["sourceDate"], AS_OF)
        self.assertEqual(result["counts"]["historicalCodeGroupsDuplicated"], 1)

    def test_preserves_historical_ferrata_without_current_or_physical_ferrata_claim(self):
        item = snapshot_from_audit(valid_audit())["historicalSourceRecords"][-1]
        self.assertEqual(item["historicalOfficialCategory"], "VF")
        self.assertFalse(item["quality"]["currentCategoryVerified"])
        self.assertFalse(item["quality"]["physicalFerrataSegmentVerified"])
        self.assertFalse(item["quality"]["routeTraversabilityVerified"])
        self.assertFalse(item["sourceNumberUniqueInPdf"])

    def test_incomplete_or_temporally_invalid_source_fails_closed(self):
        for change in ("wrong_sha", "not_historical", "fewer_rows",
                       "wrong_distribution", "claimed_published",
                       "wrong_pdf_extraction"):
            doc = valid_audit()
            if change=="wrong_sha":doc["source"]["originalPdfSha256"]="0"*64
            elif change=="not_historical":doc["source"]["historicalAsOf"]="2026-11-28"
            elif change=="fewer_rows":doc["historicalSourceRecords"].pop()
            elif change=="wrong_distribution":doc["counts"]["historicalCategoryDistribution"]["VF"]=70
            elif change=="claimed_published":doc["isPublished"]=True
            else:doc["source"]["historicalCategoryExtractionMethod"]="guessed_from_name"
            with self.subTest(change=change), self.assertRaises(ValueError):
                snapshot_from_audit(doc)

    def test_row_number_mismatch_cannot_be_matched_by_nearby_code(self):
        doc=valid_audit()
        doc["historicalComparisonsOnly"][3]["satTrailNumber"]="E999"
        with self.assertRaises(ValueError):
            snapshot_from_audit(doc)

    def test_stable_output_and_cli_no_public_files(self):
        d=valid_audit()
        self.assertEqual(snapshot_from_audit(d),snapshot_from_audit(deepcopy(d)))
        with tempfile.TemporaryDirectory() as td:
            base=Path(td)
            path=base/"input.json"
            output=base/"source-snapshot.json"
            path.write_text(json.dumps(d),encoding="utf-8")
            script=Path(__file__).resolve().parents[1]/"scripts/persist_sat_nominal_snapshot_v1.py"
            cp=subprocess.run([sys.executable,str(script),"--audit",str(path),
                               "--out",str(output)],capture_output=True,text=True)
            self.assertEqual(cp.returncode,0,cp.stderr)
            doc=json.loads(output.read_text())
            self.assertEqual(doc["counts"]["historicalSourceRows"],1081)
            self.assertFalse(doc["quality"]["automaticSubtypePromotionAllowed"])


if __name__=="__main__":
    unittest.main()
