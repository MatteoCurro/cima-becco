"""Official climbing crag / OSM crosswalk remains review-only and deterministic."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scripts.import_gardatrentino_climbing_g0_v1 import SEEDS, SOURCE
from scripts.reconcile_climbing_official_osm_g0_v1 import (
    exact_page_url, review_crosswalk, website_matches,
)


def official(sid="8631", status="temporarily_closed"):
    slug, name = SEEDS[sid]
    url = SOURCE + slug
    return {"id": "gardatrentino:crag:" + sid, "kind": "climbing_crag",
            "name": name, "sourceIds": {"gardatrentino": sid},
            "source": {"sourceId": "gardatrentino:crag:" + sid,
                       "url": url, "retrievedAt": "2026-11-29T09:00:00+00:00"},
            "facts": {"openingStatusReported": {"value": status}},
            "quality": {"gate": "G0", "publishable": False, "seoIndexable": False}}


def osm(n, *, name="Placche di Baone", kind="crag", tags=None):
    return {"id": "osm:node:" + str(n), "sourceKind": kind, "name": name,
            "sourceUrl": "https://www.openstreetmap.org/node/" + str(n),
            "originalSourceTags": tags or {},
            "qualityGate": "G0", "seoIndexable": False}


def docs(records=None, sources=None):
    rows = records if records is not None else [official()]
    source_rows = sources if sources is not None else []
    return ({"schemaVersion": 1, "records": rows},
            {"releaseChannel": "CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
             "seoIndexable": False, "isPublishedG1": False, "isPublishedG2": False,
             "recordCount": len(source_rows), "records": source_rows})


class CrosswalkTests(unittest.TestCase):
    def test_exact_official_page_reference_is_review_only(self):
        a, b = docs(sources=[osm(1, tags={"website": SOURCE + SEEDS["8631"][0]})])
        results, report = review_crosswalk(a, b)
        entry = results["records"][0]
        self.assertEqual(entry["status"], "explicit_url_same_name_review")
        self.assertEqual(entry["candidates"][0]["osmWebsiteTagKeys"], ["website"])
        self.assertFalse(entry["candidates"][0]["sameAsApproved"])
        self.assertFalse(entry["g1IdentityVerified"])
        self.assertFalse(entry["openingStatusAppliedToOsm"])
        self.assertEqual(entry["officialOpeningStatusReported"], "temporarily_closed")
        self.assertEqual(report["explicitUrlCandidatePairs"], 1)
        self.assertEqual(report["publishedG1"], 0)
        self.assertEqual(report["seoPagesCreated"], 0)

    def test_www_http_trailing_slash_supported_but_homepage_not_identifying(self):
        target = SOURCE + SEEDS["8631"][0]
        self.assertEqual(exact_page_url(target), exact_page_url(
            "http://gardatrentino.it/it/info/falesia-placche-di-baone_8631/"))
        self.assertEqual(website_matches({"contact:website":
                         "https://gardatrentino.it/;http://gardatrentino.it/it/info/falesia-placche-di-baone_8631/"},
                         target), ["contact:website"])
        self.assertEqual(website_matches({"website": "https://www.gardatrentino.it/"}, target), [])
        self.assertEqual(website_matches({"website": target + "?foo=bar"}, target), [])
        self.assertIsNone(exact_page_url("javascript:alert(1)"))
        self.assertIsNone(exact_page_url("https://gardatrentino.it.evil.com/it/info/falesia-X"))

    def test_name_is_only_an_unverified_discovery_lead(self):
        a, b = docs(sources=[osm(1)])
        results, report = review_crosswalk(a, b)
        entry = results["records"][0]
        self.assertEqual(entry["status"], "name_only_lead")
        self.assertEqual(entry["candidates"][0]["evidence"], "name_only_discovery")
        self.assertFalse(entry["candidates"][0]["sameAsApproved"])
        self.assertEqual(report["explicitUrlCandidatePairs"], 0)

    def test_homonyms_and_multiple_exact_links_are_ambiguous(self):
        link = SOURCE + SEEDS["8631"][0]
        a, b = docs(sources=[osm(1, tags={"website": link}), osm(2, tags={"website": link})])
        results, _ = review_crosswalk(a, b)
        self.assertEqual(results["records"][0]["status"], "ambiguous_explicit_url")
        a, b = docs(sources=[osm(1), osm(2)])
        results, _ = review_crosswalk(a, b)
        self.assertEqual(results["records"][0]["status"], "multiple_name_only_leads")

    def test_link_name_conflict_never_approves_identity(self):
        link = SOURCE + SEEDS["8631"][0]
        a, b = docs(sources=[osm(1, name="Altro sito", tags={"website": link})])
        results, _ = review_crosswalk(a, b)
        self.assertEqual(results["records"][0]["status"], "explicit_url_name_conflict")
        self.assertFalse(results["records"][0]["candidates"][0]["nameMatches"])

    def test_no_candidate_and_exclude_route_as_crag(self):
        link = SOURCE + SEEDS["8631"][0]
        a, b = docs(sources=[osm(1, kind="route", tags={"website": link}),
                             osm(2, name="Falesia distinta")])
        results, report = review_crosswalk(a, b)
        self.assertEqual(results["records"][0]["status"], "no_candidate")
        self.assertEqual(report["osmCragRecordsExamined"], 1)

    def test_invalid_official_id_or_changed_gate_fails_closed(self):
        a, b = docs(sources=[osm(1)])
        bad = deepcopy(a)
        bad["records"][0]["sourceIds"]["gardatrentino"] = "9999"
        with self.assertRaises(ValueError):
            review_crosswalk(bad, b)
        bad = deepcopy(a)
        bad["records"][0]["quality"]["seoIndexable"] = True
        with self.assertRaises(ValueError):
            review_crosswalk(bad, b)
        bad = deepcopy(a)
        bad["records"] *= 2
        with self.assertRaises(ValueError):
            review_crosswalk(bad, b)

    def test_inventory_qa_gate_and_duplicate_sources(self):
        a, b = docs(sources=[osm(1)])
        bad = deepcopy(b)
        bad["isPublishedG1"] = True
        with self.assertRaises(ValueError):
            review_crosswalk(a, bad)
        bad = deepcopy(b)
        bad["records"] *= 2
        bad["recordCount"] = 2
        with self.assertRaises(ValueError):
            review_crosswalk(a, bad)

    def test_cli_is_idempotent_and_never_writes_public(self):
        with tempfile.TemporaryDirectory() as root_dir:
            root = Path(root_dir)
            a, b = docs(sources=[osm(1, tags={"website": SOURCE + SEEDS["8631"][0]})])
            (root / "official.json").write_text(json.dumps(a))
            (root / "inventory.json").write_text(json.dumps(b))
            output = root / "review"
            cmd = [sys.executable, "scripts/reconcile_climbing_official_osm_g0_v1.py",
                   "--official", str(root / "official.json"),
                   "--inventory", str(root / "inventory.json"), "--output", str(output)]
            one = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(one.returncode, 0, one.stderr)
            files = {p.name: p.read_bytes() for p in output.iterdir()}
            two = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(two.returncode, 0, two.stderr)
            self.assertEqual(files, {p.name: p.read_bytes() for p in output.iterdir()})
            self.assertEqual(set(files), {"report.json", "review-candidates.json"})
            report = json.loads(files["report.json"])
            self.assertEqual(report["crossSourceMerges"], 0)


if __name__ == "__main__":
    unittest.main()
