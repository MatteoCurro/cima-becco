import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from audit_refuges_pilot_drift_v1 import audit


def snapshot(*features):
    return {"places": [{"kind": typ, "osmUrl": "https://www.openstreetmap.org/" + object_id, "lat": 46, "lng": 11}
                       for object_id, typ in features]}


def staging(*ids):
    return ({"status": "staging_only", "sourceSnapshotSha256": "fixture",
             "entities": [{"sourceIds": {"osm": ident}, "quality": {"seoIndexable": False, "gate": "G0"},
                           "sources": [{"url": "https://www.openstreetmap.org/" + ident,
                                        "licence": "ODbL-1.0"}]} for ident in ids]},
            {"status": "staging_only", "snapshotSha256": "fixture", "refuges": len(ids)})


class RefugePilotDriftTest(unittest.TestCase):
    def setUp(self):
        self.past = snapshot(("way/148898617", "rifugio"), ("node/42", "bivacco"), ("node/43", "rifugio"))
        self.latest = snapshot(("way/148898617", "bivacco"), ("node/42", "bivacco"), ("node/43", "rifugio"))
        self.stage, self.report = staging("node/43")

    def test_exact_documented_move_is_not_a_lost_shelter(self):
        result = audit(self.past, self.latest, self.stage, self.report)
        self.assertEqual(result["baselineShelters"], result["currentShelters"])
        self.assertEqual(result["documentedOsmTransitions"], {"way/148898617": ("rifugio", "bivacco")})

    def test_replayed_wilderness_hut_exception_is_directional(self):
        before = snapshot(("way/199054410", "rifugio"), ("node/43", "rifugio"))
        after = snapshot(("way/199054410", "bivacco"), ("node/43", "rifugio"))
        staged, report = staging("node/43")
        reviewed = audit(before, after, staged, report)
        self.assertEqual(reviewed["documentedOsmTransitions"]["way/199054410"], ("rifugio", "bivacco"))
        with self.assertRaisesRegex(ValueError, "Riclassificazione OSM non documentata.*way/199054410"):
            audit(after, before, staged, report)

    def test_equal_counts_cannot_hide_a_lost_osm_identity(self):
        different = snapshot(("way/148898617", "bivacco"), ("node/44", "bivacco"), ("node/43", "rifugio"))
        with self.assertRaisesRegex(ValueError, "node/42"):
            audit(self.past, different, self.stage, self.report)

    def test_unexplained_flip_is_not_accepted(self):
        self.latest["places"][1]["kind"] = "rifugio"
        with self.assertRaisesRegex(ValueError, "Riclassificazione OSM non documentata.*node/42"):
            audit(self.past, self.latest, self.stage, self.report)

    def test_import_must_keep_exact_refuge_ids_and_noindex(self):
        stage, misleading_tally = staging("node/42")
        with self.assertRaisesRegex(ValueError, "non conserva esattamente"):
            audit(self.past, self.latest, stage, misleading_tally)
        self.stage["entities"][0]["quality"]["seoIndexable"] = True
        with self.assertRaisesRegex(ValueError, "indicizzabile"):
            audit(self.past, self.latest, self.stage, self.report)

    def test_valid_novel_shelter_is_reported_but_invalid_novelty_is_rejected(self):
        new = {"kind": "bivacco", "osmUrl": "https://www.openstreetmap.org/node/44", "lat": 46, "lng": 11}
        self.latest["places"].append(new)
        data = audit(self.past, self.latest, self.stage, self.report)
        self.assertEqual(data["newShelters"], ["node/44"])
        new["lat"] = 100
        with self.assertRaisesRegex(ValueError, "Coordinate OSM"):
            audit(self.past, self.latest, self.stage, self.report)

    def test_stage_rejects_missing_or_relabelled_osm_licence(self):
        self.stage["entities"][0]["sources"][0]["licence"] = "CC-BY-4.0"
        with self.assertRaisesRegex(ValueError, "Provenienza ODbL"):
            audit(self.past, self.latest, self.stage, self.report)

    def test_duplicate_osm_crosses_neither_category(self):
        self.latest["places"].append({"kind": "rifugio", "osmUrl": "https://www.openstreetmap.org/node/42", "lat": 46, "lng": 11})
        with self.assertRaisesRegex(ValueError, "duplicato"):
            audit(self.past, self.latest, self.stage, self.report)


if __name__ == "__main__":
    unittest.main()
