"""CAI 2025 official baseline is a dated checksum, not 2026 identity evidence."""
import json
from pathlib import Path
import unittest

from scripts.report_cai_census_coverage_v1 import audit, validate_baseline

REGISTRY = json.loads(Path("scripts/cai_census_2025_regional_baseline_v1.json").read_text(encoding="utf-8"))


class CensusCoverageTests(unittest.TestCase):
    def test_regional_and_national_totals_are_exact(self):
        rows = validate_baseline(REGISTRY)
        self.assertEqual(len(rows), 21)
        self.assertEqual(sum(r["sections"] for r in rows), 521)
        self.assertEqual(sum(r["subsections"] for r in rows), 291)
        self.assertEqual(REGISTRY["totals"]["sections"], 524)
        self.assertEqual(REGISTRY["totals"]["subsections"], 308)

    def test_historical_section_and_subsection_candidates_not_promoted(self):
        historical = {"schemaVersion": "CAI_HISTORICAL_SECTION_CODES_V1",
                      "sourceYear": 2023,
                      "candidates": [{"codice": "9220008", "regionHistorical": "VENETO",
                                       "currentIdentityVerified": False}]}
        sub = {"schemaVersion": "CAI_SUBSECTION_CANDIDATES_V1",
               "publishable": False,
               "subsections": [{"candidateId": "candidate1", "regionReported": "Veneto",
                                "parentOrganizationId": None,
                                "quality": {"publishable": False}}]}
        result = audit(REGISTRY, historical, sub)
        veneto = next(r for r in result["regionalAudit"] if r["region"] == "Veneto")
        self.assertEqual(veneto["published2023SectionCodeCandidates"], 1)
        self.assertEqual(veneto["officialSourceSubsectionCandidates"], 1)
        self.assertEqual(veneto["verifiedCurrentCaiSectionIdentities"], 0)
        self.assertEqual(veneto["verifiedCurrentCaiParentLinks"], 0)
        self.assertEqual(veneto["subsectionCandidateGapVs2025"], 10)
        self.assertFalse(result["nationalComplete"])
        self.assertFalse(result["publishAllowed"])

    def test_current_parent_must_have_proven_identity(self):
        current = {"organizations": [{"organizationId": "org:cai:sezione:9220008",
                    "subtype": "cai_section", "name": "Padova",
                    "facts": {"regionalNameReported": {"value": "Veneto"}},
                    "identityEvidence": {"crosscheck": "same_CAI_code+same_subtype+exact_name",
                                         "verifiedAgainstCurrentKeyedApiAt": "2026-11-29T00:00:00Z"}},
                   {"organizationId": "org:cai:sezione:fake",
                    "subtype": "cai_section",
                    "facts": {"regionalNameReported": {"value": "Veneto"}},
                    "identityEvidence": {}}]}
        r = audit(REGISTRY, current_verified=current)
        veneto = next(r for r in r["regionalAudit"] if r["region"] == "Veneto")
        self.assertEqual(veneto["verifiedCurrentCaiSectionIdentities"], 1)
        self.assertFalse(r["nationalComplete"])

    def test_bad_source_or_inconsistent_totals_fail(self):
        changed = dict(REGISTRY, totals={"sections": 999, "subsections": 308})
        with self.assertRaises(ValueError):
            validate_baseline(changed)
        bad = {"schemaVersion": "CAI_SUBSECTION_CANDIDATES_V1", "publishable": False,
               "subsections": [{"candidateId": "bad", "regionReported": "Trentino",
                                "quality": {"publishable": True}}]}
        with self.assertRaises(ValueError):
            audit(REGISTRY, subsections=bad)


if __name__ == "__main__":
    unittest.main()
