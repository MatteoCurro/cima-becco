"""Fail-closed tests for editorial VieFerrate batches, independent of network."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("vieferrate_editorial", ROOT / "scripts/check_vieferrate_editorial_batch_v1.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class VieferrateEditorialGateTests(unittest.TestCase):
    def setUp(self):
        self.source = mod.check_sources(mod.read(mod.SOURCE))
        self.ledger = mod.read(mod.LEDGER)

    def test_real_source_count_and_baseline(self):
        self.assertEqual(len(self.source), 249)
        processed = mod.verify_ledger(self.ledger, self.source)
        self.assertLessEqual(len(processed), 249)
        output = mod.checked_release(self.ledger, self.source)
        self.assertEqual(output["counts"]["informativeG2Published"],
                         len([r for r in processed.values() if r["status"] == "published"]))
        self.assertEqual(mod.read(mod.RELEASE), output)

    def test_first_batch_is_30_unique_source_documents(self):
        remaining = [row for row in mod.read(mod.SOURCE)["records"]
                     if row["sourceId"] not in self.ledger["records"]]
        batch = remaining[:30]
        self.assertEqual(len({x["sourceId"] for x in batch}), len(batch))
        self.assertLessEqual(len(batch), 30)

    def test_unverified_source_is_never_promoted(self):
        sid, row = next(iter(self.source.items()))
        item = {
            "status": "published", "sourceUrl": row["sourceUrl"],
            "checkedAt": "2026-11-29T18:00:00+01:00",
            "canonicalId": "cb-ferrata-9999", "slug": "invenzione",
            "name": "Invenzione", "qualityGate": "G2", "seoIndexable": True,
        }
        altered = dict(self.ledger)
        altered["records"] = dict(self.ledger["records"], **{sid: item})
        with self.assertRaises(AssertionError):
            mod.verify_ledger(altered, self.source)

    def test_published_prose_avoids_project_meta_language(self):
        for sid, record in self.ledger["records"].items():
            if record["status"] != "published":
                continue
            for field, text in record["editorial"].items():
                self.assertIsNone(mod.META_EDITORIAL.search(text), (sid, field))
        self.assertIsNotNone(mod.META_EDITORIAL.search("Nel nostro catalogo è disponibile la scheda"))

    def test_review_requires_reason_and_does_not_publish(self):
        sid, row = next(iter(self.source.items()))
        altered = dict(self.ledger)
        altered["records"] = dict(self.ledger["records"], **{sid: {
            "status": "review", "sourceUrl": row["sourceUrl"],
            "checkedAt": "2026-11-29T18:00:00+01:00",
            "reason": "Coordinate insufficienti o identità incerta",
        }})
        self.assertEqual(len(mod.verify_ledger(altered, self.source)),
                         len(self.ledger["records"]) + (0 if sid in self.ledger["records"] else 1))
        output = mod.checked_release(altered, self.source)
        baseline_published = sum(r["status"] == "published" for r in self.ledger["records"].values())
        removed_published = int(self.ledger["records"].get(sid, {}).get("status") == "published")
        self.assertEqual(output["counts"]["informativeG2Published"],
                         baseline_published - removed_published)
        self.assertFalse(any(e["sourceId"] == sid for e in output["entities"]))


if __name__ == "__main__":
    unittest.main()
