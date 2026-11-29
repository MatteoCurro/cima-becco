"""Offline census regression: reuse legacy shards WITHOUT inferring ferrata safety."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from audit_ferrata_legacy_routes_g0_v1 import census, classify, CHANNEL


def route(rid, activity="hike", name="Sentiero normale", difficulty=None):
    slug = f"osm-{'ferrata' if activity == 'ferrata' else 'hiking'}-{rid}"
    record = {
        "slug": slug, "name": name, "activity": activity,
        "sourceUrl": f"https://www.openstreetmap.org/relation/{rid}",
        "sourceUpdatedAt": "2025-07-03T13:23:45Z",
        "trailRef": "E999" if rid == 1 else "E100",
        "coordinates": [[11.7, 46.4, 2000], [11.71, 46.41, 2100]],
    }
    if difficulty:
        record["viaFerrataScale"] = difficulty
    return record


def fixture(tmp, *, rows=None):
    rows = rows if rows is not None else [
        route(1, "ferrata", "Via ferrata fittizia", "3+"),
        route(2, "hike", "Klettersteig da verificare"),
        route(3, "hike", "Sentiero attrezzato EEA"),
    ]
    data = Path(tmp)
    part = data / "routes-tiles"
    part.mkdir(parents=True)
    rel = "routes-tiles/it_46_11_000.json"
    (data / rel).write_text(json.dumps({"routes": rows}), encoding="utf-8")
    lookup = {r["slug"]: "it_46_11" for r in rows}
    manifest = {"version": 1, "tiles": [
        {"id": "it_46_11", "files": [rel], "count": len(rows)}],
        "routeCount": len(rows), "lookup": lookup, "generatedAt": "2026-11-28T00:00:00Z"}
    return data, manifest


class LegacyFerrataCensusTests(unittest.TestCase):
    def test_explicit_legacy_and_name_are_candidates_not_official(self):
        with tempfile.TemporaryDirectory() as tmp:
            data, manifest = fixture(tmp)
            index = census(manifest, data, {
                "E999": [{"satTrailNumber": "E999",
                          "historicalOfficialCategory": "VF",
                          "categoryAsOf": "2025-11-30",
                          "historicalDifficultyAsPrinted": "EEA-D",
                          "sourceRow": 1}]})
        self.assertEqual(index["releaseChannel"], CHANNEL)
        self.assertEqual(index["qualityGate"], "G0")
        self.assertFalse(index["isPublished"])
        self.assertFalse(index["seoIndexable"])
        self.assertFalse(index["routeCatalogueModified"])
        self.assertEqual(index["counts"]["candidateRelations"], 2)
        self.assertEqual(index["counts"]["inputRouteRows"], 3)
        self.assertEqual(index["counts"]["verifiedOfficialFerratas"], 0)
        records = {r["legacyRouteSlug"]: r for r in index["records"]}
        self.assertEqual(set(records), {"osm-ferrata-1", "osm-hiking-2"})
        explicit = records["osm-ferrata-1"]
        self.assertEqual(explicit["evidence"], "legacy_importer_ferrata_activity")
        self.assertEqual(explicit["technicalScaleOriginal"]["value"], "3+")
        self.assertEqual(explicit["technicalScaleOriginal"]["licence"], "ODbL 1.0")
        self.assertEqual(explicit["historicalSatCodeCandidates"][0]["historicalOfficialCategory"], "VF")
        self.assertFalse(explicit["historicalSatCodeCandidates"][0]["identityVerified"])
        self.assertFalse(explicit["historicalSatCodeCandidates"][0]["currentCategoryVerified"])
        for record in index["records"]:
            self.assertIsNone(record["itineraryGeometry"])
            self.assertFalse(record["quality"]["routingAllowed"])
            self.assertFalse(record["quality"]["accessVerified"])
            self.assertFalse(record["quality"]["canonicalIdentityVerified"])
            self.assertTrue(record["legacyGeometryNotUsedForConnectivity"])

    def test_no_ferrata_from_eea_or_sentiero_attrezzato(self):
        self.assertIsNone(classify(route(10, "hike", "Sentiero attrezzato EEA")))
        self.assertIsNone(classify(route(11, "hike", "Svolta EE")))
        self.assertEqual(classify(route(12, "hike", "Ferrata da valutare"))["evidence"], "name_only")

    def test_manifest_identity_and_counts_cannot_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            data, manifest = fixture(tmp)
            bad = dict(manifest, routeCount=100)
            with self.assertRaises(ValueError):
                census(bad, data)
            bad = dict(manifest, lookup={})
            with self.assertRaises(ValueError):
                census(bad, data)
            bad = json.loads(json.dumps(manifest))
            bad["tiles"][0]["count"] = 10
            with self.assertRaises(ValueError):
                census(bad, data)
            bad = json.loads(json.dumps(manifest))
            bad["tiles"][0]["files"] = ["routes-tiles/../not-a-tile.json"]
            with self.assertRaises(ValueError):
                census(bad, data)

    def test_relation_uri_and_slug_must_agree(self):
        bad = route(12, "ferrata", "Ferrata")
        bad["sourceUrl"] = "https://www.openstreetmap.org/relation/44"
        with self.assertRaises(ValueError):
            classify(bad)
        bad = route(12, "ferrata", "Ferrata")
        bad["slug"] = "trekking/italia"
        with self.assertRaises(ValueError):
            classify(bad)

    def test_duplicate_slug_is_not_silently_merged(self):
        with tempfile.TemporaryDirectory() as tmp:
            data, manifest = fixture(tmp, rows=[
                route(1, "ferrata", "A"), route(1, "ferrata", "B")])
            with self.assertRaises(ValueError):
                census(manifest, data)

    def test_source_sha_and_deterministic_replay(self):
        with tempfile.TemporaryDirectory() as tmp:
            data, manifest = fixture(tmp)
            one = census(manifest, data)
            two = census(manifest, data)
            self.assertEqual(
                json.dumps(one, sort_keys=True), json.dumps(two, sort_keys=True))
            self.assertEqual(len(one["sourceShards"][0]["sha256"]), 64)


if __name__ == "__main__":
    unittest.main()
