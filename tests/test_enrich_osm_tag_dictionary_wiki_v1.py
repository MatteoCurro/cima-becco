"""Wiki descriptions must originate from actual Taginfo Wiki pages."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from enrich_osm_tag_dictionary_wiki_v1 import enrich


class WikiTagEnrichment(unittest.TestCase):
    def test_no_invented_meaning_and_deprecated_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/"tags.json"
            src.write_text(json.dumps({
                "schema":"cimabecco.osm-observed-tag-dictionary.g0.v1",
                "sourceSnapshot":"20261129","sourcePbfSha256":"a"*64,
                "distinctObservedKeys":2,
                "keys":[
                  {"key":"parking","semanticStatus":"wiki_curated",
                   "observedValues":[{"value":"surface"}]},
                  {"key":"unknown_tag","semanticStatus":"unreviewed","observedValues":[]},
                ]
            }))
            db=root/"wiki.db"
            con=sqlite3.connect(db)
            con.execute("CREATE TABLE wikipages("
                        "key TEXT,value TEXT,lang TEXT,title TEXT,description TEXT,"
                        "status TEXT,approval_status TEXT,type TEXT)")
            con.executemany("INSERT INTO wikipages VALUES (?,?,?,?,?,?,?,?)",[
                ("parking",None,"it","IT:Key:parking","Tipo di parcheggio.",None,None,"page"),
                ("parking","surface","en","Tag:parking=surface",
                 "Surface-level designated parking.","approved",None,"page"),
                ("unknown_tag",None,"en","Key:unknown_tag",
                 "Documented but not editorially reviewed","deprecated",None,"page"),
            ])
            con.commit();con.close()
            result=enrich(src,db,root/"out.json",root/"report.json")
            doc=json.loads((root/"out.json").read_text())
            self.assertEqual(result["wikiDocumentedKeys"],2)
            self.assertEqual(result["wikiDocumentedValueSamples"],1)
            self.assertEqual(doc["keys"][1]["semanticStatus"],
                             "wiki_documented_not_editorially_reviewed")
            self.assertTrue(doc["keys"][1]["wikiStatusWarning"])
            self.assertEqual(doc["keys"][0]["wikiDocumentation"]["it"]["description"],
                             "Tipo di parcheggio.")
            self.assertEqual(doc["keys"][0]["observedValues"][0]
                             ["wikiDocumentation"]["en"]["url"],
                             "https://wiki.openstreetmap.org/wiki/Tag:parking%3Dsurface")

    def test_union_of_parking_only_keys_and_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/"tags.json"
            src.write_text(json.dumps({
                "schema":"cimabecco.osm-observed-tag-dictionary.g0.v1",
                "sourceSnapshot":"20261129","sourcePbfSha256":"a"*64,
                "distinctObservedKeys":1,
                "keys":[
                    {"key":"name","frequency":2,"objectsByKind":{"node":2},
                     "semanticStatus":"wiki_curated","observedValues":[],
                     "references":{}}
                ]
            }))
            parking=root/"parking.sqlite"
            p=sqlite3.connect(parking)
            p.execute("CREATE TABLE metadata (key TEXT,value TEXT)")
            p.executemany("INSERT INTO metadata VALUES (?,?)", [
                ("schema",json.dumps("cimabecco.osm-parking-source.g0.v1")),
                ("sourcePbfSha256",json.dumps("a"*64)),
            ])
            p.execute("CREATE TABLE parking(kind TEXT,tags_json TEXT)")
            p.execute("CREATE TABLE entrances(kind TEXT,tags_json TEXT)")
            p.executemany("INSERT INTO parking VALUES (?,?)", [
                ("way",json.dumps({"name":"Passo","amenity":"parking","fee":"no"})),
                ("node",json.dumps({"amenity":"parking","fee":"yes"})),
            ])
            p.execute("INSERT INTO entrances VALUES (?,?)",
                      ("node",json.dumps({"amenity":"parking_entrance"})))
            p.commit();p.close()
            wiki=root/"wiki.db"
            c=sqlite3.connect(wiki)
            c.execute("CREATE TABLE wikipages("
                      "key TEXT,value TEXT,lang TEXT,title TEXT,description TEXT,"
                      "status TEXT,approval_status TEXT,type TEXT)")
            c.executemany("INSERT INTO wikipages VALUES (?,?,?,?,?,?,?,?)",[
                ("amenity",None,"it","IT:Key:amenity","Servizi.",None,None,"page"),
                ("amenity","parking_entrance","en","Tag:amenity=parking_entrance",
                 "An entrance to a car park.",None,None,"page"),
                ("fee",None,"en","Key:fee","Whether access is subject to a fee.",
                 None,None,"page"),
            ])
            c.commit();c.close()
            report=enrich(src,wiki,root/"result.json",root/"report.json",parking)
            doc=json.loads((root/"result.json").read_text())
            self.assertEqual(doc["distinctObservedKeys"],3)
            self.assertEqual(doc["parkingOnlyKeyCount"],2)
            self.assertEqual(doc["parkingSourceObjectsIndexed"],3)
            by_key={row["key"]:row for row in doc["keys"]}
            self.assertEqual(by_key["name"]["frequencyOutdoorIndex"],2)
            self.assertEqual(by_key["name"]["frequencyParkingIndex"],1)
            self.assertEqual(by_key["name"]["frequency"],3)
            self.assertEqual(by_key["amenity"]["objectsByKind"],{"way":1,"node":2})
            self.assertEqual(by_key["amenity"]["frequency"],3)
            self.assertIn("it",by_key["amenity"]["wikiDocumentation"])
            entrance=next(v for v in by_key["amenity"]["parkingObservedValues"]
                          if v["value"]=="parking_entrance")
            self.assertIn("en",entrance["wikiDocumentation"])
            self.assertEqual(report["parkingOnlyKeyCount"],2)
            self.assertTrue(doc["frequencyCountsAcrossViewsMayOverlap"])

    def test_source_checksum_conflict_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/"tags.json"
            src.write_text(json.dumps({
                "schema":"cimabecco.osm-observed-tag-dictionary.g0.v1",
                "sourceSnapshot":"20261129","sourcePbfSha256":"a"*64,
                "distinctObservedKeys":1,
                "keys":[{"key":"name","frequency":1,"objectsByKind":{"node":1},
                         "semanticStatus":"unreviewed","observedValues":[]}]
            }))
            parking=root/"parking.sqlite"
            p=sqlite3.connect(parking)
            p.execute("CREATE TABLE metadata (key TEXT,value TEXT)")
            p.executemany("INSERT INTO metadata VALUES (?,?)", [
                ("schema",json.dumps("cimabecco.osm-parking-source.g0.v1")),
                ("sourcePbfSha256",json.dumps("b"*64)),
            ])
            p.commit();p.close()
            wiki=root/"wiki.db"
            w=sqlite3.connect(wiki)
            w.execute("CREATE TABLE wikipages("
                      "key TEXT,value TEXT,lang TEXT,title TEXT,description TEXT,"
                      "status TEXT,approval_status TEXT,type TEXT)")
            w.commit();w.close()
            with self.assertRaisesRegex(ValueError,"SHA mismatch"):
                enrich(src,wiki,root/"out.json",root/"report.json",parking)
            self.assertFalse((root/"out.json").exists())



if __name__=="__main__":
    unittest.main()
