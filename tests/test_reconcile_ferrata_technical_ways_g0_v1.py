"""Original OSM ferrata source-line geometries: exact SHA and G0-only contract."""
from copy import deepcopy
import json
from pathlib import Path
import sqlite3
import sys
import unittest
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_ferrata_openclimbing_italy_g0_v1 as imported
import reconcile_ferrata_technical_ways_g0_v1 as g


def fixture():
    db=sqlite3.connect(":memory:")
    db.executescript("""CREATE TABLE climbing_features(
      type TEXT,osmType TEXT,osmId INTEGER,lat REAL,lon REAL,
      nameRaw TEXT,name TEXT,gradeTxt TEXT,parentId INTEGER,
      members TEXT,tags TEXT,countryCode TEXT,lengthMin REAL,
      lengthMax REAL,routeCount INTEGER,line TEXT);
    """)
    rows=[
      ("ferrata","way",110,46.5,11.7,"Via Ferrata Esempio",None,None,None,
        None,'{"highway":"via_ferrata","via_ferrata_scale":"2"}',"IT",None,None,None,
        '[[11.700,46.500],[11.701,46.501]]'),
      ("ferrata","way",111,46.5,11.7,"Sentiero accesso",None,None,None,
        None,'{"highway":"path"}',"IT",None,None,None,
        '[[11.701,46.501],[11.703,46.502]]'),
      ("ferrata","relation",112,46.5,11.7,"Via Ferrata Esempio",None,None,None,
        '[{"type":"way","ref":110},{"type":"way","ref":111}]',
        '{"type":"route","route":"via_ferrata"}',"IT",None,None,None,None),
      ("ferrata","way",113,46.6,11.8,"Altro tratto",None,None,None,
        None,'{"via_ferrata_scale":"3"}',"IT",None,None,None,
        '[[11.8,46.6],[11.801,46.601]]')
    ]
    db.executemany("INSERT INTO climbing_features VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",rows)
    db.commit()
    inventory=imported.extraction(db,"2026-11-29T00:00:00Z",minimum=2)
    return db,inventory


class PhysicalWayProofTests(unittest.TestCase):
    def setUp(self):
        self.db,self.inventory=fixture()
        self.addCleanup(self.db.close)
        self.geo,self.audit=g.build(self.db,self.inventory)
    def test_source_geojson_contains_exact_technical_original_ways(self):
        features=self.geo["features"]
        self.assertEqual([x["id"] for x in features],["osm:way:110","osm:way:113"])
        self.assertEqual(self.audit["counts"]["nationwideWayIdsVerified"],3)
        self.assertEqual(self.audit["counts"]["technicalWayLinesVerbatimVerified"],2)
        self.assertEqual(self.audit["counts"]["wayWithoutVerifiedLine"],1)
        self.assertEqual(self.audit["counts"]["lineVerticesVerified"],4)
        self.assertEqual(features[0]["geometry"]["coordinates"],
                         [[11.700,46.500],[11.701,46.501]])
        self.assertTrue(features[0]["properties"]["mappedLineLengthM"]>0)
        self.assertEqual(features[0]["properties"]["lengthMeaning"],
                         "2d_mapped_osm_way_length_not_cable_or_ferrata_development")
    def test_relation_members_are_not_walkable_route(self):
        self.assertFalse(self.geo["properties"]["routingAllowed"])
        for feature in self.geo["features"]:
            p=feature["properties"]
            self.assertFalse(p["atlasIdentityVerified"])
            self.assertFalse(p["technicalEntryExitVerified"])
            self.assertFalse(p["routingAllowed"])
            self.assertFalse(p["gpxDownloadAllowed"])
            self.assertFalse(p["safetyVerified"])
            self.assertEqual(p["sourceLicence"],"ODbL 1.0")
        self.assertEqual(self.audit["counts"]["routesReconstructed"],0)
        self.assertEqual(self.audit["counts"]["gpxReleased"],0)
    def test_wrong_sha_must_stop_full_batch(self):
        broken=deepcopy(self.inventory)
        target=next(x for x in broken["records"] if x["id"]=="osm:way:110")
        target["sourceLineSha256"]="0"*64
        with self.assertRaisesRegex(ValueError,"digest/vertex verification mismatch"):
            g.build(self.db,broken)
    def test_inventory_missing_way_is_not_silently_ignored(self):
        broken=deepcopy(self.inventory)
        broken["records"]=[x for x in broken["records"] if x["id"]!="osm:way:110"]
        broken["recordCount"]-=1
        with self.assertRaisesRegex(ValueError,"way count disagrees"):
            g.build(self.db,broken)
    def test_null_and_nontechnical_osm_way_never_drawn(self):
        bad=next(x for x in self.inventory["records"] if x["id"]=="osm:way:111")
        self.assertFalse(bad["sourceLinePresent"])
        self.assertNotIn("osm:way:111",[x["id"] for x in self.geo["features"]])
    def test_original_grade_no_conversion(self):
        p=self.geo["features"][0]["properties"]
        self.assertEqual(p["gradeOriginal"],"2")
        self.assertEqual(p["gradeSystemOriginal"],"OSM:via_ferrata_scale")
        self.assertNotIn("gradeConverted",p)
if __name__=="__main__":
    unittest.main()
