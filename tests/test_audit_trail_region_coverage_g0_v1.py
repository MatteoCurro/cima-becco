import json
from pathlib import Path
import sqlite3
import sys
import unittest
import zlib

from shapely.geometry import box
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from audit_trail_region_coverage_g0_v1 import RegionIndex, archive_counts, compare

class RegionalCoverageTest(unittest.TestCase):
    def setUp(self):
        self.idx=RegionIndex([(1,"A"),(2,"B")],[box(0,0,1,1),box(1,0,2,1)])

    def test_intersects_line_not_bbox_or_single_point(self):
        self.assertEqual(self.idx.places([(-0.2,0.5),(2.2,0.5)]),{1,2})
        self.assertEqual(self.idx.places([(-1,1),(0,1)]),set())
        self.assertEqual(self.idx.places([(-1,0.8),(0.5,2)]),set())

    def test_deduplicates_by_region_but_keeps_cross_border_membership(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
        CREATE TABLE objects(kind TEXT,osm_id INTEGER,primary_category TEXT,geometry_zlib BLOB,geometry_complete INT);
        CREATE TABLE relation_members(relation_osm_id INT,member_kind TEXT,member_osm_id INT);
        """)
        db.execute("INSERT INTO objects VALUES ('relation',7,'hiking_route_relation',NULL,0)")
        db.executemany("INSERT INTO objects VALUES ('way',?,'trail_physical_candidate',?,?)",[
            (10,zlib.compress(json.dumps([[-0.2,0.5],[1.5,0.5]]).encode()),1),
            (11,zlib.compress(json.dumps([[0.2,0.5],[0.8,0.5]]).encode()),1),
            (12,None,0),
        ])
        db.executemany("INSERT INTO relation_members VALUES (?,?,?)",[(7,"w",10),(7,"w",11),(7,"w",12)])
        archive=archive_counts(db,self.idx)
        self.assertEqual(archive,{1:{7},2:{7}})
        both=compare(self.idx,archive,{1:{7,12},2:{14}})
        self.assertEqual([(r["archiveMappedRelations"],r["legacyMappedRelations"],r["commonOsmIds"]) for r in both],[(1,2,1),(1,1,0)])

if __name__=="__main__":unittest.main()
