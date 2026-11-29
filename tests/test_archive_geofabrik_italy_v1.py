"""Offline tests for national OSM release archive packaging."""
import hashlib
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from archive_geofabrik_italy_v1 import expected_md5, package


class TestGeofabrikArchive(unittest.TestCase):
    def test_split_and_reassemble_no_data_loss(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = b"abcdefg" * 400000  # > 2 MiB; multiple chunks
            original = root / "italy-latest.osm.pbf"
            original.write_bytes(data)
            checksum = root / "italy-latest.osm.pbf.md5"
            checksum.write_text(hashlib.md5(data).hexdigest() + "  italy-latest.osm.pbf\n")
            archive = root / "release"
            manifest = package(original, checksum, archive, "20261129", 1)
            self.assertEqual(len(manifest["parts"]), 3)
            self.assertEqual(manifest["sourceSizeBytes"], len(data))
            self.assertEqual(manifest["sha256"], hashlib.sha256(data).hexdigest())
            reconstructed = b"".join(
                (archive / part["file"]).read_bytes() for part in manifest["parts"])
            self.assertEqual(reconstructed, data)
            self.assertTrue((archive / "manifest.json").exists())
            self.assertEqual(manifest["publicationStatus"],
                             "raw_source_archive_not_atlas_publication")

    def test_wrong_checksum_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            original = root / "italy-latest.osm.pbf"
            original.write_bytes(b"fixture")
            checksum = root / "italy-latest.osm.pbf.md5"
            checksum.write_text("0" * 32 + "  italy-latest.osm.pbf\n")
            with self.assertRaisesRegex(ValueError, "MD5 mismatch"):
                package(original, checksum, root / "release", "20261129", 1)
            self.assertFalse((root / "release/manifest.json").exists())

    def test_invalid_metadata_and_output_fail_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            checksum = root / "data.md5"
            checksum.write_text("not an md5")
            with self.assertRaises(ValueError):
                expected_md5(checksum)
            checksum.write_text("a" * 32)
            pbf = root / "italy-latest.osm.pbf"
            pbf.write_bytes(b"123")
            with self.assertRaisesRegex(ValueError, "YYYYMMDD"):
                package(pbf, checksum, root / "out", "today")
            with self.assertRaises(ValueError):
                package(pbf, checksum, root / "out", "20261129", 1000)


if __name__ == "__main__":
    unittest.main()
