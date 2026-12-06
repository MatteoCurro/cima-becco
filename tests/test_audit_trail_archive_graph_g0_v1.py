import json
from pathlib import Path
import sqlite3
import sys
import unittest
import zlib

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from audit_trail_archive_graph_g0_v1 import intersects_box, make_audit, read_archive
from import_trail_network_v1 import build_graph

BBOX=(42.80,13.53,42.89,13.62)
def blob(x):return zlib.compress(json.dumps(x).encode())

class ArchiveGraphTest(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
        CREATE TABLE metadata(key TEXT,value TEXT);
        CREATE TABLE objects(kind TEXT,osm_id INTEGER,primary_category TEXT,categories_json TEXT,
          tags_json TEXT,source_updated_at TEXT,geometry_zlib BLOB,osm_node_ids_zlib BLOB,geometry_complete INT);
        CREATE VIRTUAL TABLE object_rtree USING rtree(id,minlon,maxlon,minlat,maxlat);
        CREATE TABLE relation_members(relation_osm_id INT,ordinal INT,member_kind TEXT,member_osm_id INT,role TEXT);
        """)
        self.db.executemany("INSERT INTO metadata VALUES (?,?)",[(k,json.dumps(v)) for k,v in
            {"schema":"cimabecco.osm-national-source-index.g0.v1","stage":"G0","publishable":False}.items()])

    def way(self, ident, nodes, pts):
        row=self.db.execute("INSERT INTO objects VALUES (?,?,?,?,?,?,?,?,?)",(
            "way",ident,"trail_physical_candidate",'["trail_physical_candidate"]',
            '{"highway":"path"}',None,blob(pts),blob(nodes),1)).lastrowid
        lons,lats=zip(*pts)
        self.db.execute("INSERT INTO object_rtree VALUES (?,?,?,?,?)",(row,min(lons),max(lons),min(lats),max(lats)))

    def test_exact_intersection_and_node_identity(self):
        self.way(10,[1,2],[[13.54,42.85],[13.56,42.85]])
        self.way(11,[2,3],[[13.56,42.85],[13.58,42.86]])
        self.way(12,[4,5],[[13.58,42.86],[13.59,42.86]])  # coincident, different OSM node
        self.way(13,[6,7],[[13.50,42.85],[13.55,42.95]])  # bbox overlap, line misses
        self.db.execute("INSERT INTO objects VALUES (?,?,?,?,?,?,?,?,?)",(
            "relation",20,"hiking_route_relation",'["hiking_route_relation"]',
            '{"type":"route","route":"hiking"}',None,None,None,0))
        self.db.executemany("INSERT INTO relation_members VALUES (?,?,?,?,?)",[
            (20,1,"w",55,""),(20,0,"w",10,"forward")])
        _,source=read_archive(self.db,BBOX)
        self.assertEqual([x["id"] for x in source["elements"]],[10,11,12,20])
        g=build_graph(source,bbox=BBOX)
        self.assertEqual(make_audit(g)["sharedNodeWitness"],(2,["way/10","way/11"]))
        self.assertEqual(g["counts"]["junctionNodes"],1)
        self.assertEqual(g["routeRelations"][0]["members"][0]["role"],"forward")
        self.assertEqual(g["routeRelations"][0]["missingMemberWayIds"],[55])

    def test_never_truncates(self):
        for i in (10,11):self.way(i,[1,2],[[13.54,42.85],[13.56,42.85]])
        with self.assertRaisesRegex(ValueError,"narrow"):
            read_archive(self.db,BBOX,limit=1)

    def test_segment_enters_without_endpoints(self):
        self.assertTrue(intersects_box([13.50,42.85],[13.64,42.85],BBOX))

if __name__=="__main__":unittest.main()
