"""Offline gates for mapped GPX, without any service calls."""
import copy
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

    def test_source_reference_not_treated_as_ferrata_entry(self):
        self.reg["records"][0]["sourceReference"] = {"lat":45.93, "lng":10.8914, "role":"ferrata_entry"}
        with self.assertRaisesRegex(ValueError, "does not prove a cable entry"):
            module.stage(self.reg, self.doc)


if __name__ == "__main__":
    unittest.main()
