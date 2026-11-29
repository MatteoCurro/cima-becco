"""Complete Italian OSM climbing inventory and reversible source-only hierarchy."""
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.import_openclimbing_inventory_g0_v1 import (
    run,source_rows,build_inventory,source_geometry_line,source_label_tokens)

TS="2026-11-29T07:00:00+00:00"


def seed(path, *,changed=False):
    db=sqlite3.connect(path)
    db.executescript("""
    CREATE TABLE climbing_features (
      id INTEGER PRIMARY KEY, type TEXT, "osmType" TEXT, "osmId" INTEGER,
      name TEXT, "nameRaw" TEXT, lat REAL, lon REAL, "gradeTxt" TEXT,
      "parentId" INTEGER, members TEXT, tags TEXT, "countryCode" TEXT,
      "lengthMin" REAL, "lengthMax" REAL, "routeCount" INTEGER
    );
    """)
    def add(i,kind,osm_type,osm_id,name,grade=None,parent=None,members=None,country="it"):
        db.execute("""INSERT INTO climbing_features
          (id,type,osmType,osmId,nameRaw,lat,lon,gradeTxt,parentId,members,tags,countryCode)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
          (i,kind,osm_type,osm_id,name,46.1,11.1,grade,parent,
           json.dumps(members) if members is not None else None,
           json.dumps({"climbing":"route","climbing:grade:french":grade})
                  if kind=="route" and grade else None,country))
    add(1,"area","relation",10,"Area principale",members=[
        {"type":"relation","ref":20,"role":"subarea"}])
    add(2,"crag","relation",20,"Parete",parent=10,members=[
        {"type":"relation","ref":30,"role":"sector"},
        {"type":"node","ref":1001,"role":"route"},
        {"type":"node","ref":1002,"role":"route"},
        {"type":"node","ref":1003,"role":"route"}])
    add(3,"crag","relation",30,"Settore fonte",parent=20,members=[
        {"type":"node","ref":1001,"role":"route"}])
    add(4,"route","node",1001,"Bella via",grade="7a" if changed else "6c",parent=30)
    add(5,"route","node",1002,None,grade="7b",parent=20)
    add(6,"route","node",1003,"Senza grado",parent=20)
    add(7,"route","node",1004,"Via orfana",grade="5c")
    add(8,"route_top","node",1005,None)
    add(9,"crag","node",777,None)
    add(10,"route","node",1006,"Route Austria",grade="6c",country="at")
    add(11,"ferrata","way",123,"Ferrata estranea")
    db.commit()
    db.close()


class CompleteInventoryTests(unittest.TestCase):
    def test_every_italian_source_row_survives_including_gaps(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            seed(root/"source.sqlite")
            release,audit=run(root/"source.sqlite",output=root/"full.json",
                              audit_output=root/"audit.json",checked_at=TS,minimum=1)
            self.assertEqual(release["recordCount"],9)
            self.assertEqual(release["sourceSnapshotCount"],9)
            self.assertEqual(release["sourceTypeCounts"],
                             {"area":1,"crag":3,"route":4,"route_top":1})
            self.assertEqual(len({r["id"] for r in release["records"]}),9)
            by_id={r["id"]:r for r in release["records"]}
            self.assertIsNone(by_id["osm:node:1002"]["name"])
            self.assertEqual(by_id["osm:node:1002"]["gradeReported"],"7b")
            self.assertIsNone(by_id["osm:node:1003"]["gradeReported"])
            self.assertEqual(by_id["osm:node:1004"]["uniqueParentSourceIds"],[])
            self.assertEqual(by_id["osm:node:1005"]["sourceKind"],"route_top")
            self.assertEqual(by_id["osm:node:777"]["sourceKind"],"crag")
            self.assertIsNone(by_id["osm:node:777"]["name"])
            self.assertNotIn("osm:node:1006",by_id) # outside country
            self.assertNotIn("osm:way:123",by_id) # other vertical
            self.assertEqual(audit["routesWithoutName"],1)
            self.assertEqual(audit["routesWithoutGrade"],1)
            self.assertEqual(audit["routesWithGrade"],3)
            self.assertEqual(audit["routesWithNoResolvedParent"],1)
            self.assertFalse(release["isPublishedG2"])
            self.assertTrue(all(not r["seoIndexable"] and
                                not r["sectorIdentityVerified"] and
                                not r["individualPageAllowed"]
                                for r in release["records"]))

    def test_relation_memberships_remain_evidence_not_verified_sectors(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            seed(root/"source.sqlite")
            release,audit=run(root/"source.sqlite",output=root/"full.json",
                              audit_output=root/"audit.json",checked_at=TS,minimum=1)
            node={r["id"]:r for r in release["records"]}
            nested=node["osm:relation:30"]
            self.assertTrue(nested["nestedCragSectorCandidate"])
            self.assertFalse(nested["sectorIdentityVerified"])
            self.assertEqual(nested["uniqueCragParentSourceIds"],["osm:relation:20"])
            self.assertEqual(nested["relationStatus"],"single_crag_parent_source_only")
            ambiguous=node["osm:node:1001"]
            self.assertEqual(ambiguous["relationStatus"],"multiple_crag_parents_pending_review")
            self.assertEqual(ambiguous["uniqueCragParentSourceIds"],
                             ["osm:relation:20","osm:relation:30"])
            self.assertTrue(any(e["memberRoleReported"]=="route" for e in ambiguous["parentEvidence"]))
            self.assertEqual(audit["routesWithMultipleCragParents"],1)
            self.assertEqual(audit["nestedCragsPossibleSectorsNotVerified"],1)
            self.assertTrue(audit["noSpatialOrNameBasedParentLinks"])

    def test_existing_values_and_parent_links_hold_for_review(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            seed(root/"a.sqlite")
            seed(root/"b.sqlite",changed=True)
            first,_=run(root/"a.sqlite",output=root/"first.json",
                        audit_output=root/"first-audit.json",checked_at=TS,minimum=1)
            updated,audit=run(root/"b.sqlite",output=root/"second.json",
                              audit_output=root/"second-audit.json",checked_at=TS,
                              previous_path=root/"first.json",minimum=1)
            self.assertEqual(updated["records"],first["records"])
            self.assertTrue(any(e["id"]=="osm:node:1001"
                                for e in audit["changedHeldForReview"]))
            self.assertEqual(audit["previousRetained"],9)

    def test_full_sqlite_public_columns_are_normalized_without_wiping_g0(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            seed(root/"full.sqlite")
            old,_=run(root/"full.sqlite",output=root/"old.json",
                      audit_output=root/"old-audit.json",checked_at=TS,minimum=1)
            with sqlite3.connect(root/"full.sqlite") as db:
                db.executescript("""
                ALTER TABLE climbing_features ADD COLUMN line TEXT;
                ALTER TABLE climbing_features ADD COLUMN materials TEXT;
                ALTER TABLE climbing_features ADD COLUMN climbingTypes TEXT;
                ALTER TABLE climbing_features ADD COLUMN inclinations TEXT;
                ALTER TABLE climbing_features ADD COLUMN familyFriendly INTEGER;
                ALTER TABLE climbing_features ADD COLUMN routesWithPhoto INTEGER;
                ALTER TABLE climbing_features ADD COLUMN hasImages INTEGER;
                """)
                db.execute("""UPDATE climbing_features
                  SET line=?,materials='limestone, granite',
                      climbingTypes='sport, trad',
                      inclinations='vertical, slab',
                      familyFriendly=1,routesWithPhoto=3,hasImages=1
                  WHERE "osmId"=1001""",
                  (json.dumps([[11.10,46.10],[11.11,46.12]]),))
            new,audit=run(root/"full.sqlite",output=root/"new.json",
                          audit_output=root/"new-audit.json",checked_at=TS,
                          previous_path=root/"old.json",minimum=1)
            self.assertEqual(new["recordCount"],old["recordCount"])
            old_by={r["id"]:r for r in old["records"]}
            new_by={r["id"]:r for r in new["records"]}
            changed=new_by["osm:node:1001"]
            self.assertEqual(changed["sourceGeometryLineCoordinates"],
                             [[11.10,46.10],[11.11,46.12]])
            self.assertEqual(changed["sourceMaterialsReported"],["limestone","granite"])
            self.assertEqual(changed["sourceClimbingTypesReported"],["sport","trad"])
            self.assertEqual(changed["sourceInclinationsReported"],["vertical","slab"])
            self.assertTrue(changed["sourceFamilyFriendlyReported"])
            self.assertTrue(changed["sourceHasImagesReported"])
            self.assertEqual(changed["sourceRoutesWithPhotoReported"],3)
            self.assertEqual(old_by["osm:node:1001"]["uniqueCragParentSourceIds"],
                             changed["uniqueCragParentSourceIds"])
            self.assertEqual(audit["sourceTagsSafelyExtended"],1)
            self.assertEqual(audit["changedHeldForReview"],[])

    def test_source_line_validation_never_makes_up_pitch_geometry(self):
        self.assertIsNone(source_geometry_line(None))
        self.assertIsNone(source_geometry_line("[[0,0],[1,1]]"))
        self.assertIsNone(source_geometry_line("[[11,46]]"))
        self.assertIsNone(source_geometry_line("[[11,46],[11,46]]"))
        self.assertIsNone(source_geometry_line("[[11,46],[11.1,46.1,99]]"))
        self.assertIsNone(source_geometry_line('{"type":"LineString"}'))
        self.assertIsNone(source_geometry_line('[["11",46],[11,46]]'))
        self.assertEqual(source_geometry_line("[[11,46],[12,47]]"),[[11,46],[12,47]])
        self.assertIsNone(source_label_tokens("illegal<script>"))
        self.assertEqual(source_label_tokens("limestone, granite"),
                         ["limestone","granite"])

    def test_source_query_uses_only_relevant_climbing_kinds(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            seed(root/"source.sqlite")
            db=sqlite3.connect(root/"source.sqlite")
            rows=source_rows(db,minimum=1)
            self.assertEqual(len(rows),9)
            db.close()


if __name__=="__main__":
    unittest.main()
