"""Regression coverage for the reviewed, fail-closed first photo-topo release."""
import unittest

from scripts.publish_climbing_photo_topos_verified_v1 import (
    APPROVED_PHOTOS, build_reviewed_topos, km, normalize, normalize_grade, LICENSE, AUTHOR
)


class CuratedPhotoReleaseTests(unittest.TestCase):
    def test_explicit_four_photos_reviewed_not_all_source_photos(self):
        self.assertEqual(len(APPROVED_PHOTOS), 4)
        self.assertEqual(sum(row[4] for row in APPROVED_PHOTOS.values()), 41)
        self.assertEqual(LICENSE, "CC0-1.0")
        self.assertEqual(AUTHOR, "Jvaclavik")

    def test_italian_german_accents_normalize_without_guessing_grades(self):
        self.assertEqual(normalize("Grashüpfer"), normalize("Grashupfer"))
        self.assertEqual(normalize("Diario di Sole"), normalize("diario di sole"))
        self.assertNotEqual(normalize_grade("6b+"), normalize_grade("6b"))
        self.assertNotEqual(normalize_grade("5a"), normalize_grade("6a"))

    def test_camera_distance_and_bad_source_fail_closed(self):
        self.assertLess(km({"lat": 46.6255, "lon": 12.2249}, 46.625747, 12.224947), .1)
        self.assertGreater(km({"lat": 37.0, "lon": 14.0}, 46.625747, 12.224947), 100)
        with self.assertRaises(ValueError):
            build_reviewed_topos({"photos": []}, {"records": []})

    def test_approval_uses_proven_g1_parent_and_positive_match_counts(self):
        expected_parents = set()
        for _, (site_id, lat, lon, parent_id, count) in APPROVED_PHOTOS.items():
            self.assertTrue(site_id.startswith("cragguide:/crags/"))
            self.assertTrue(35 < lat < 48 and 6 < lon < 19)
            self.assertGreater(parent_id, 1_000_000)
            self.assertGreater(count, 0)
            self.assertNotIn(parent_id, expected_parents)
            expected_parents.add(parent_id)


if __name__ == "__main__":
    unittest.main()
