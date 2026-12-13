import gzip
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
import zlib

from shapely.geometry import box
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from audit_trail_region_coverage_g0_v1 import RegionIndex
from stage_trail_region_network_g0_v1 import build,candidate_cells,local_fragments

class RegionalPackageTest(unittest.TestCase):
    def test_selects_crossing_and_excludes_bbox_only_overlap(self):
        hit=set(candidate_cells((0.01,0.06),(0.37,0.06)))
        self.assertEqual(hit,{(0,0),(1,0),(2,0)})
        miss=set(candidate_cells((0.01,0.01),(0.36,0.37)))
        self.assertNotIn((0,2),miss)

    def test_separate_parts_never_fill_the_gap(self):
        a,b=((0.01,0.03),(0.02,0.03)),((0.09,0.09),(0.10,0.09))
        self.assertEqual(local_fragments([a,b])[(0,0)],[list(a),list(b)])

    def test_exact_slice_deterministic_and_no_promotion(self):
        db=sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.executescript("""
        CREATE TABLE metadata(key TEXT,value TEXT);
        CREATE TABLE objects(kind TEXT,osm_id INTEGER,primary_category TEXT,geometry_zlib BLOB,geometry_complete INT);
        CREATE VIRTUAL TABLE object_rtree USING rtree(id,minlon,maxlon,minlat,maxlat);
        CREATE TABLE relation_members(relation_osm_id INT,member_kind TEXT,member_osm_id INT);
        """)
        db.executemany("INSERT INTO metadata VALUES (?,?)",[(k,json.dumps(v)) for k,v in {
            "schema":"cimabecco.osm-national-source-index.g0.v1","stage":"G0","publishable":False,
            "sourceSnapshot":"20261129","sourcePbfSha256":"a"*64}.items()])
        db.execute("INSERT INTO objects VALUES ('relation',7,'hiking_route_relation',NULL,0)")
        ident=db.execute("INSERT INTO objects VALUES ('way',10,'trail_physical_candidate',?,1)",
                         (zlib.compress(b'[[0.01,0.06],[0.40,0.06]]'),)).lastrowid
        db.execute("INSERT INTO object_rtree VALUES (?,?,?,?,?)",(ident,.01,.4,.06,.06))
        db.execute("INSERT INTO relation_members VALUES (7,'w',10)")
        regions=RegionIndex([(13,"A")],[box(.05,0,.24,.25)])
        with tempfile.TemporaryDirectory() as d:
            first,second=(Path(d)/x for x in ("a","b"))
            stats=build(db,regions,13,first)
            self.assertEqual(stats,build(db,regions,13,second))
            self.assertEqual(stats["relationIds"],1)
            self.assertEqual(stats["indexedCells"],2)
            self.assertGreater(stats["emptyCells"],0)
            m=json.loads((first/"manifest.json").read_text())
            self.assertFalse(m["startAccessVerified"])
            self.assertFalse(m["isPublished"])
            self.assertEqual(m["cells"]["0:0"]["scope"],"boundary")
            for filename in first.iterdir():
                self.assertEqual(filename.read_bytes(),(second/filename.name).read_bytes())
            for entry in m["cells"].values():
                if entry["file"]:
                    data=(first/entry["file"]).read_bytes()
                    self.assertIn(sha256(data).hexdigest()[:12],entry["file"])
                    self.assertEqual(len(gzip.compress(data,mtime=0)),entry["gzipBytes"])
                    row=json.loads(data)[0]
                    self.assertEqual(row,[10,[7],[[[.05,.06],[.24,.06]]]])

if __name__=="__main__":unittest.main()
