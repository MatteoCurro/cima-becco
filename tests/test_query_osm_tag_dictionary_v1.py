"""Test dictionary discovery and precise source-ID queries (no heuristics)."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from query_osm_tag_dictionary_v1 import (
    load_dictionary,dictionary_search,dictionary_key,exact_tag_records
)


class DictionaryQueryTests(unittest.TestCase):
    def test_source_descriptions_discovered_without_interpreting_unknown(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"dict.json"
            path.write_text(json.dumps({
                "schema":"cimabecco.osm-observed-tag-dictionary.wiki-enriched.g0.v1",
                "distinctObservedKeys":3,
                "keys":[
                    {"key":"access","frequency":100,"meaning":"Reported legal access",
                     "semanticStatus":"wiki_curated",
                     "wikiDocumentation":{"it":{"description":"Accesso legale"}}},
                    {"key":"parking","frequency":10,"meaning":None,
                     "semanticStatus":"wiki_documented_not_editorially_reviewed",
                     "wikiDocumentation":{"en":{"description":"Parking type"}}},
                    {"key":"custom:weird","frequency":1,"meaning":None,
                     "semanticStatus":"unreviewed"},
                ],
            }))
            doc=load_dictionary(path)
            self.assertEqual(dictionary_search(doc,"accesso")[0]["key"],"access")
            self.assertEqual(dictionary_search(doc,"Parking type")[0]["key"],"parking")
            self.assertEqual(dictionary_search(doc,"custom")[0]["key"],"custom:weird")
            self.assertIsNone(dictionary_key(doc,"unmapped"))
            self.assertEqual(dictionary_search(doc,"access")[0]["key"],"access")

    def test_safe_exact_tag_query_with_bbox(self):
        with tempfile.TemporaryDirectory() as temp:
            db=Path(temp)/"source.sqlite"
            conn=sqlite3.connect(db)
            conn.executescript("""
                CREATE TABLE metadata(key TEXT,value TEXT);
                CREATE TABLE objects(kind TEXT,osm_id INTEGER,name TEXT,tags_json TEXT);
                CREATE VIRTUAL TABLE object_rtree USING rtree(
                    id,minlon,maxlon,minlat,maxlat);
            """)
            conn.execute("INSERT INTO metadata VALUES (?,?)",(
                "schema",json.dumps("cimabecco.osm-national-source-index.g0.v1")))
            conn.execute("INSERT INTO objects VALUES (?,?,?,?)",
                         ("way",123,"P",json.dumps({"amenity":"parking","access":"no"})))
            conn.execute("INSERT INTO objects VALUES (?,?,?,?)",
                         ("node",124,"Q",json.dumps({"amenity":"parking_entrance"})))
            conn.execute("INSERT INTO object_rtree VALUES (?,?,?,?,?)",
                         (1,11.0,11.0,46.0,46.0))
            conn.execute("INSERT INTO object_rtree VALUES (?,?,?,?,?)",
                         (2,12.0,12.0,45.0,45.0))
            conn.commit();conn.close()
            out=exact_tag_records(db,"amenity","parking",bbox=(10.5,45.5,11.5,46.5))
            self.assertEqual(len(out),1)
            self.assertEqual(out[0]["sourceId"],"osm:way:123")
            self.assertEqual(out[0]["sourceUrl"],
                             "https://www.openstreetmap.org/way/123")
            self.assertEqual(exact_tag_records(
                db,"amenity","parking",bbox=(13.,46.,14.,47.)),[])
            with self.assertRaisesRegex(ValueError,"Invalid bbox"):
                exact_tag_records(db,"amenity","parking",bbox=(15.,46.,14.,47.))
            self.assertEqual(len(exact_tag_records(db,"amenity","parking")),1)


if __name__=="__main__":
    unittest.main()
