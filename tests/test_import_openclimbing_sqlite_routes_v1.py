"""Bibbia-safe source only route import: no synthetic children or unsafe grades."""
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.import_openclimbing_sqlite_routes_v1 import (
    extract, grade_field, italy_rows, merge_previous, run,
)

TS="2026-11-29T07:00:00+00:00"


def fixture(path, *, number=12, changed=False):
    db=sqlite3.connect(path)
    db.executescript('''
       CREATE TABLE climbing_features (
         id INTEGER PRIMARY KEY, type TEXT, "osmType" TEXT, "osmId" INTEGER,
         name TEXT, "nameRaw" TEXT, lat REAL, lon REAL, "gradeTxt" TEXT,
         "parentId" INTEGER, members TEXT, tags TEXT, "countryCode" TEXT,
         "lengthMin" REAL, "lengthMax" REAL, "routeCount" INTEGER
       );
    ''')
    members=json.dumps([{"type":"node","ref":2000+i,"role":"route"} for i in range(number)])
    db.execute('''INSERT INTO climbing_features
      (id,type,osmType,osmId,nameRaw,lat,lon,members,countryCode,routeCount)
      VALUES (1,'crag','relation',800,'Falesia di test',46.23,11.1,?,'it',90)''',(members,))
    db.execute('''INSERT INTO climbing_features
      (id,type,osmType,osmId,nameRaw,lat,lon,countryCode)
      VALUES (2,'area','relation',999,'Distretto di test',46.2,11.12,'it')''')
    for i in range(number):
        grade="6c" if changed and i==0 else ("6a" if i%2 else "5c+")
        tags=json.dumps({"climbing":"route","name":f"Via {i}",
                         "climbing:grade:french":grade})
        db.execute('''INSERT INTO climbing_features
            (id,type,osmType,osmId,nameRaw,lat,lon,gradeTxt,parentId,tags,countryCode,
             lengthMin,lengthMax)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (i+3,'route','node',2000+i,f"Via {i}",46.2+i/1000,11.1,
             grade,800,tags,'it',20.0,20.0))
    db.execute('''INSERT INTO climbing_features
        (id,type,osmType,osmId,nameRaw,lat,lon,gradeTxt,parentId,tags,countryCode)
        VALUES (200,'route','node',9876,'Orfana',46.1,11.1,'7a',999,
         '{"climbing:grade:french":"7a"}','it')''')
    db.execute('''INSERT INTO climbing_features
        (id,type,osmType,osmId,nameRaw,lat,lon,gradeTxt,parentId,tags,countryCode)
        VALUES (201,'route','node',9877,'Estera',48.1,13.1,'8a',800,
         '{"climbing:grade:french":"8a"}','at')''')
    db.commit()
    db.close()


class ClimbingSqliteImportTests(unittest.TestCase):
    def test_bulk_import_captures_all_grade_rows_and_explicit_parent(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)
            fixture(p/"db.sqlite")
            release,audit=run(p/"db.sqlite",output=p/"out.json",audit_output=p/"audit.json",
                              review_output=p/"review.json",checked_at=TS,min_records=1)
            self.assertEqual(release["sourceTypeCounts"]["route"],13)
            self.assertEqual(release["sourceRoutesWithGrade"],13)
            self.assertEqual(len(release["routes"]),12)
            self.assertEqual(release["richCragCount"],1)
            crag=release["crags"][0]
            self.assertEqual(crag["id"],"osm:relation:800")
            self.assertEqual(crag["routesCensusedCount"],12)
            self.assertEqual(crag["routeCountReported"],90)
            self.assertEqual(crag["gradeRangeOfCensusedRoutes"]["min"],"5c+")
            self.assertEqual(crag["gradeRangeOfCensusedRoutes"]["max"],"6a")
            self.assertTrue(crag["gradeRangeOfCensusedRoutes"]["allRoutesCovered"])
            self.assertEqual(crag["gradeDistributionOfCensusedRoutes"],
                             {"french:5c+":6,"french:6a":6})
            self.assertTrue(all(r["qualityGate"]=="G0" and not r["seoIndexable"] and
                                r["individualPageAllowed"] is False and
                                r["quickdrawsRecommended"] is None and
                                r["boltsCountReported"] is None and
                                r["anchorType"] is None for r in release["routes"]))
            self.assertEqual(audit["routesHeldForReview"],1)
            self.assertIn("no_explicit_crag_parent",audit["reviewReasons"])
            self.assertNotIn("Estera",str(release))

    def test_grade_is_not_guessed_from_ambiguous_source_field(self):
        example={"gradeTxt":"5","tags":None}
        self.assertEqual(grade_field(example,{}),("5",None,None))
        example={"gradeTxt":"6a","tags":None}
        self.assertEqual(grade_field(example,{"climbing:grade:french":"6a"}),
                         ("6a","french","climbing:grade:french"))

    def test_invalid_duplicate_osm_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)
            fixture(p/"db.sqlite")
            db=sqlite3.connect(p/"db.sqlite")
            db.row_factory=sqlite3.Row
            rows=italy_rows(db,min_records=1)
            with self.assertRaises(ValueError):
                extract(rows+rows[0:1],TS)
            db.close()

    def test_changed_source_facts_held_not_silently_replaced(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)
            fixture(p/"db1.sqlite")
            fixture(p/"db2.sqlite",changed=True)
            r1,_=run(p/"db1.sqlite",output=p/"out1.json",audit_output=p/"a1.json",checked_at=TS,min_records=1)
            after,audit=run(p/"db2.sqlite",output=p/"out2.json",audit_output=p/"a2.json",
                checked_at=TS,previous_path=p/"out1.json",min_records=1)
            self.assertEqual(len(after["routes"]),12)
            self.assertEqual(after["routes"],r1["routes"])
            self.assertGreaterEqual(len(audit["changedHeldForReview"]),1)

    def test_new_route_waits_when_existing_crag_children_are_held(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)
            fixture(p/"v1.sqlite",number=12)
            fixture(p/"v2.sqlite",number=13)
            old,_=run(p/"v1.sqlite",output=p/"old.json",audit_output=p/"a1.json",
                      checked_at=TS,min_records=1)
            new,audit=run(p/"v2.sqlite",output=p/"new.json",audit_output=p/"a2.json",
                          checked_at=TS,min_records=1,previous_path=p/"old.json")
            self.assertEqual(new["routes"],old["routes"])
            self.assertEqual(new["crags"],old["crags"])
            self.assertEqual(new["crags"][0]["routesCensusedCount"],12)
            self.assertTrue(any(x["reason"]=="route_not_in_reviewed_crag_children"
                                for x in audit["changedHeldForReview"]))

    def test_no_publication_if_input_is_incomplete(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)
            fixture(p/"tiny.sqlite",number=2)
            with self.assertRaises(ValueError):
                run(p/"tiny.sqlite",output=p/"out.json",audit_output=p/"audit.json",checked_at=TS)
            self.assertFalse((p/"out.json").exists())


if __name__=="__main__":
    unittest.main()
