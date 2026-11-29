"""Complete Italian OSM climbing inventory and reversible source-only hierarchy."""
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts.import_openclimbing_inventory_g0_v1 import run,source_rows,build_inventory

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
