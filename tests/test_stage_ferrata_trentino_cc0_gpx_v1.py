"""Offline gates for mapped GPX, without any service calls."""
import copy
import hashlib
import json
import importlib.util
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

PATH = Path(__file__).resolve().parents[1] / "scripts/stage_ferrata_trentino_cc0_gpx_v1.py"
spec = importlib.util.spec_from_file_location("pat_gpx_stage", PATH)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
g = {"g": "http://www.topografix.com/GPX/1/1"}


class TestPatGpxStage(unittest.TestCase):
    def setUp(self):
        item = {"number":"O431B", "objectId":39372, "classId":"tur006_O431B",
                "sourceName":"Via ferrata dei Colodri & sentiero", "grade":"EEA-PD",
                "sourceStartLabel":"Prabi", "sourceEndLabel":"Pressi Cima Colodri",
                "targetId":"cb-ferrata-0014", "targetSlugOrCandidate":"colodri-colt"}
        self.reg = {"records":[item], "crs":"EPSG:25832", "license":"CC0-1.0", "accuracyM":50,
                    "revision":"2026-06-04", "source":"Provincia autonoma di Trento",
                    "sourceMetadataUrl":"https://example.test/metadata?one=1&two=2"}
        self.f = {"properties":{"objectid":39372,"classid":"tur006_O431B","numero":"O431B",
                               "denominaz":item["sourceName"],"difficolta":"EEA-PD","loc_inizio":"Prabi",
                               "loc_fine":"Pressi Cima Colodri","dataagg":"2026-06-04 00:00:00","datafine":None},
                  "geometry":{"type":"LineString","coordinates":[[10.8914,45.9272],[10.891,45.9275],
                               [10.8906,45.9278],[10.8903,45.9281]]}}
        self.doc = {"type":"FeatureCollection","features":[self.f]}

    def test_exact_connected_mapped_gpx_has_no_times_or_elevations(self):
        artifacts, report = module.stage(self.reg, self.doc)
        raw = artifacts["colodri-colt-o431b.gpx"]
        parsed = ET.fromstring(raw)
        self.assertIn("PAT", parsed.attrib["creator"])
        self.assertIn("non registrazione GPS", parsed.find(".//g:desc", g).text)
        self.assertEqual(len(parsed.findall(".//g:trkseg", g)), 1)
        self.assertEqual(len(parsed.findall(".//g:trkpt", g)), 4)
        self.assertFalse(parsed.findall(".//g:time", g) or parsed.findall(".//g:ele", g))
        self.assertTrue(all(report[0][key] is False for key in
            ("isPublished", "isGpsRecording", "routingAllowed", "thirdPartyApproachOrReturnInferred")))

    def test_rejects_duplicate_or_archived_versions(self):
        self.doc["features"].append(copy.deepcopy(self.f))
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            module.stage(self.reg, self.doc)
        self.doc["features"].pop()
        self.f["properties"]["datafine"] = "2026-06-04"
        with self.assertRaisesRegex(ValueError, "Archived"):
            module.stage(self.reg, self.doc)

    def test_no_jumps_multilines_unknown_crs_or_same_name_without_id(self):
        variants = [("geo","coordinates",[[10.9,45.9],[11.3,46.2]]),
                    ("geo","type","MultiLineString"), ("prop","objectid",39373),
                    ("prop","denominaz","Omonimo")]
        for which,key,value in variants:
            with self.subTest(key=key):
                altered=copy.deepcopy(self.doc)
                altered["features"][0]["geometry" if which=="geo" else "properties"][key]=value
                with self.assertRaises(ValueError):
                    module.stage(self.reg, altered)
        self.reg["crs"] = "EPSG:3857"
        with self.assertRaisesRegex(ValueError, "CRS"):
            module.stage(self.reg, self.doc)

    def test_reviewed_dossier_downloads_have_exact_immutable_source_bytes(self):
        def read(path):
            return json.loads((PATH.parents[1] / path).read_text(encoding="utf-8"))

        root = PATH.parents[1]
        snapshot = root / "data/snapshots/ferrata-trentino-cc0-gpx-v1"
        manifest = read("src/data/ferrataPatMappedGpxV1.json")
        dossiers = read("public/data/atlas/ferrata-vieferrate-reviewed-v1.json")
        published = {(d["canonicalId"], d["slug"]): d for d in dossiers["entities"]
                     if d["status"] == "published" and d["qualityGate"] == "G2"}
        seen_ids = set()
        seen_hashes = set()
        for row in manifest["entries"]:
            self.assertNotIn(row["id"], seen_ids)
            seen_ids.add(row["id"])
            self.assertNotIn(row["sha256"], seen_hashes)
            seen_hashes.add(row["sha256"])
            asset = root / "public/data/ferrata-gpx/pat-trentino-v1" / row["filename"]
            data = asset.read_bytes()
            self.assertEqual(data, (snapshot / row["filename"]).read_bytes())
            self.assertEqual(row["sha256"], hashlib.sha256(data).hexdigest())
            if row.get("channel") != "reviewed-vieferrate":
                continue
            dossier = published[(row["id"], row["slug"])]
            tree = ET.fromstring(data)
            self.assertEqual(len(tree.findall(".//g:trkseg", g)), 1)
            pts = tree.findall(".//g:trkpt", g)
            self.assertEqual(row["pointCount"], len(pts))
            self.assertFalse(tree.findall(".//g:time", g) or tree.findall(".//g:ele", g))
            ref = dossier["geo"]
            if row["number"] == "E01":
                self.assertEqual(ref["role"], "ferrata_entry")
                self.assertEqual(row["pointCount"], 24)
                offsets = (0, 50)
            elif row["number"] == "E747":
                self.assertEqual(ref["role"], "ferrata_reference")
                self.assertEqual(row["pointCount"], 241)
                offsets = (700, 800)  # Known non-technical reference, not a cable location.
            else:
                self.fail("A new reviewed mapping needs its own role/offset review")
            closest = min(module.distance((float(p.get("lon")), float(p.get("lat"))),
                                          (ref["lng"], ref["lat"])) for p in pts)
            self.assertTrue(offsets[0] <= closest <= offsets[1])
        self.assertIn("cb-ferrata-vf-0115", seen_ids)
        self.assertIn("cb-ferrata-vf-0114", seen_ids)
        self.assertNotIn("cb-ferrata-vf-0110", seen_ids)  # R31 entry-point conflict.
        self.assertNotIn("vieferrate:article:7ebaf04c3ad464c54ce5", seen_ids)

    def test_source_reference_not_treated_as_ferrata_entry(self):
        self.reg["records"][0]["sourceReference"] = {"lat":45.93, "lng":10.8914, "role":"ferrata_entry"}
        with self.assertRaisesRegex(ValueError, "does not prove a cable entry"):
            module.stage(self.reg, self.doc)


if __name__ == "__main__":
    unittest.main()
