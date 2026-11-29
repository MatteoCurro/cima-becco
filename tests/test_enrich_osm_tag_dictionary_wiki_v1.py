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


if __name__=="__main__":
    unittest.main()
