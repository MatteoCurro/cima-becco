"""Regression tests for exact OSM photo topo extraction and gated publication."""
import sqlite3
import unittest

from scripts.import_openclimbing_photo_topos_v1 import parse_path, extract, FILE_TAG
from scripts.materialize_climbing_photo_topos_v1 import materialize


def sample_db():
    conn = sqlite3.connect(":memory:")
    conn.executescript("""
    CREATE TABLE climbing_features (
        type TEXT, osmType TEXT, osmId INTEGER, name TEXT, nameRaw TEXT,
        gradeTxt TEXT, countryCode TEXT, tags TEXT, parentId INTEGER
    );
    """)
    return conn


class ClimbingToposTest(unittest.TestCase):
    def test_all_legal_numbered_photo_slots(self):
        self.assertIsNotNone(FILE_TAG.fullmatch('wikimedia_commons'))
        self.assertIsNotNone(FILE_TAG.fullmatch('wikimedia_commons:2'))
        self.assertIsNotNone(FILE_TAG.fullmatch('wikimedia_commons:10'))
        self.assertIsNotNone(FILE_TAG.fullmatch('wikimedia_commons:125'))
        self.assertIsNone(FILE_TAG.fullmatch('wikimedia_commons:1'))

    def test_path_uses_original_normalized_coordinates_and_markers(self):
        points = parse_path("0.682,0.823:|0.642,0.453B|0.557,0.177A")
        self.assertEqual(len(points), 3)
        self.assertTrue(points[0]["dottedNext"])
        self.assertEqual(points[1]["marker"], "B")
        self.assertEqual(points[2]["marker"], "A")
        self.assertIsNone(parse_path("-0.2,0.1|0.8,0.9"))
        self.assertIsNone(parse_path("0.1,0.1|1.1,0.9"))
        self.assertIsNone(parse_path("0.1,0.1|0.1,0.1"))

    def test_extraction_dedupes_photos_and_preserves_osm_ids(self):
        conn = sample_db()
        tag1 = '{"wikimedia_commons":"File:Rock_Face.jpg","wikimedia_commons:path":"0.1,0.9|0.5,0.1A"}'
        tag2 = '{"wikimedia_commons":"File:Rock Face.jpg","wikimedia_commons:path":"0.8,0.9|0.4,0.2B"}'
        conn.execute("INSERT INTO climbing_features VALUES(?,?,?,?,?,?,?,?,?)",
                     ("route","node",123,"La via","La via","6a","it",tag1,456))
        conn.execute("INSERT INTO climbing_features VALUES(?,?,?,?,?,?,?,?,?)",
                     ("route","node",124,"Altra","Altra","5c","it",tag2,456))
        conn.execute("INSERT INTO climbing_features VALUES(?,?,?,?,?,?,?,?,?)",
                     ("route","node",125,"Estera","Estera","6b","fr",tag1,456))
        result, audit = extract(conn, minimum=2, now="2026-11-30T10:00:00+00:00")
        self.assertEqual(audit["distinctPhotos"], 1)
        self.assertEqual(audit["routesWithTopo"], 2)
        self.assertEqual({r["sourceRouteId"] for r in result["photos"][0]["routes"]},
                         {"osm:node:123","osm:node:124"})
        self.assertFalse(result["approvedForPublic"])

    def test_materialization_requires_curated_identity_and_commons_license(self):
        candidates = {"schema":"cimabecco.climbing-photo-topos-source.v1",
                      "approvedForPublic":False,
                      "photos":[{"commonsFile":"Rock.jpg","routes":[{
                          "sourceRouteId":"osm:node:12","name":"Route","gradeReported":"6a",
                          "points":[{"x":0.2,"y":0.9,"marker":None,"dottedNext":False},
                                    {"x":0.4,"y":0.1,"marker":"A","dottedNext":False}]}]}]}
        curated = {"schema":"cimabecco.climbing-curated-public.v1","qualityGate":"G1",
                   "records":[{"id":"cragguide:example","kind":"route"}]}
        media = {"author":"Example contributor","license":"CC-BY-SA-4.0",
                 "licenseUrl":"https://creativecommons.org/licenses/by-sa/4.0/",
                 "sourcePageUrl":"https://commons.wikimedia.org/wiki/File:Rock.jpg",
                 "reviewedAt":"2026-11-30"}
        accepted = {"schema":"cimabecco.climbing-photo-topos-crosswalk.v1",
                    "approvals":[{"curatedRouteId":"cragguide:example",
                                  "osmRouteId":"osm:node:12","commonsFile":"Rock.jpg",
                                  "matchedBy":"manual-review",
                                  "evidenceUrl":"https://www.openstreetmap.org/node/12",
                                  "reviewedAt":"2026-11-30","media":media}]}
        output = materialize(candidates,accepted,curated)
        self.assertEqual(output["photoCount"],1)
        self.assertEqual(output["routeLinksCount"],1)
        accepted["approvals"][0]["osmRouteId"] = "osm:node:13"
        with self.assertRaises(ValueError):
            materialize(candidates,accepted,curated)
        accepted["approvals"][0]["osmRouteId"] = "osm:node:12"
        accepted["approvals"][0]["media"]["license"] = "All rights reserved"
        with self.assertRaises(ValueError):
            materialize(candidates,accepted,curated)


if __name__ == "__main__":
    unittest.main()
