"""Regression for national Geofabrik ferrata source relations. All G0, exact OSM topology."""
import json
from pathlib import Path
import sqlite3
import sys
import unittest
import zlib
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import audit_ferrata_osm_national_index_g0_v1 as a

def z(x):return zlib.compress(json.dumps(x).encode()) if x is not None else None
def fixture():
    db=sqlite3.connect(":memory:")
    db.executescript("""
    CREATE TABLE metadata(key TEXT,value TEXT);
    CREATE TABLE objects(kind TEXT,osm_id INTEGER,primary_category TEXT,
        name TEXT,tags_json TEXT,geometry_complete INTEGER,geometry_zlib BLOB,
        osm_node_ids_zlib BLOB,source_updated_at TEXT,version INTEGER,
        bbox_min_lon REAL,bbox_min_lat REAL,bbox_max_lon REAL,bbox_max_lat REAL);
    CREATE TABLE relation_members(relation_osm_id INTEGER,ordinal INTEGER,
        member_kind TEXT,member_osm_id INTEGER,role TEXT);
    CREATE INDEX parent_idx ON relation_members(member_kind,member_osm_id);
    """)
    m={"schema":a.SCHEMA,"stage":"G0","publishable":False,
       "sourcePbfSha256":"a"*64,"sourceSnapshot":"20261129",
       "licence":"ODbL-1.0","attribution":"OSM contributors"}
    db.executemany("INSERT INTO metadata VALUES (?,?)",[(k,json.dumps(v)) for k,v in m.items()])
    def way(n,name,nodes,coord,tech):
        t={"name":name,"highway":"via_ferrata" if tech else "path"}
        if tech:t["via_ferrata_scale"]="2"
        db.execute("INSERT INTO objects VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
         ("way",n,"ferrata_physical_candidate" if tech else "trail_physical_candidate",
          name,json.dumps(t),1,z(coord),z(nodes),None,1,
          min(x[0] for x in coord),min(x[1] for x in coord),
          max(x[0] for x in coord),max(x[1] for x in coord)))
    def rel(n,name,route):
        db.execute("INSERT INTO objects VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
         ("relation",n,"ferrata_route_relation" if route=="via_ferrata" else "hiking_route_relation",
          name,json.dumps({"name":name,"route":route,"type":"route"}),0,None,None,None,1,
          None,None,None,None))
    way(101,"Ferrata Campione",[1,2,3],[[11.7,46.5],[11.7002,46.5002],[11.7004,46.5004]],True)
    way(102,"Campione alto",[3,4],[[11.7004,46.5004],[11.7006,46.5006]],True)
    way(103,"Tratto isolato",[50,51],[[12.1,46.8],[12.11,46.81]],True)
    way(201,"Sentiero normale",[4,70],[[11.7006,46.5006],[11.73,46.53]],False)
    rel(500,"Via ferrata Campione","via_ferrata")
    rel(501,"Giro a piedi","hiking")
    rel(502,"Via ferrata senza way","via_ferrata")
    rel(503,"Ferrata nominale","hiking")
    db.executemany("INSERT INTO relation_members VALUES (?,?,?,?,?)",[
       (500,0,"w",101,"forward"),(500,1,"w",102,""),(500,2,"w",201,""),
       (500,3,"n",90000,""),(501,0,"w",101,""),(501,1,"w",201,""),
       (503,0,"w",201,"")])
    return db

class FerrataNationalIndexTests(unittest.TestCase):
    def setUp(self):
        self.db=fixture()
        self.addCleanup(self.db.close)
        self.report,self.geo=a.analyze(self.db)
    def test_original_osm_ids_and_zero_public_promotions(self):
        d=self.report
        self.assertEqual(d["counts"]["physicalWayCandidates"],3)
        self.assertEqual(d["newG1"],d["newG2"])
        self.assertEqual(d["newG2"],0)
        self.assertFalse(d["isPublished"] or d["routingAllowed"] or d["seoIndexable"])
        self.assertEqual({x["osmId"] for x in d["physicalSourceWays"]},{101,102,103})
    def test_only_real_node_id_continuity(self):
        c=sorted(x["wayOsmIds"] for x in self.report["exactNodeSourceComponents"])
        self.assertEqual(c,[[101,102],[103]])
        self.assertEqual(self.report["counts"]["sourceOnlyTechnicalWayComponents"],2)
        self.assertTrue(all(x["sameFerrataVerified"] is False
                            for x in self.report["exactNodeSourceComponents"]))
    def test_ferrata_relation_not_turning_path_into_cable(self):
        r=next(x for x in self.report["ferrataRelatedSourceRelations"] if x["osmId"]==500)
        self.assertEqual(r["physicalFerrataWayOsmIds"],[101,102])
        self.assertEqual(r["ordinaryOrUnclassifiedWayOsmIds"],[201])
        self.assertEqual(r["originalMembership"][0]["originalRole"],"forward")
        self.assertEqual(r["unindexedMembers"],1)
        self.assertEqual(len(self.geo["features"]),3)
    def test_hiking_relation_with_ferrata_stays_hiking(self):
        r=next(x for x in self.report["ferrataRelatedSourceRelations"] if x["osmId"]==501)
        self.assertEqual(r["physicalFerrataWayOsmIds"],[101])
        self.assertFalse(r["declaresFerrataRoute"])
        w=next(x for x in self.report["physicalSourceWays"] if x["osmId"]==101)
        self.assertEqual(w["parentRelationSourceIds"],
                         ["osm:relation:500","osm:relation:501"])
        self.assertEqual(w["declaredFerrataParentSourceIds"],["osm:relation:500"])
    def test_way_not_part_of_route_is_not_erased(self):
        w=next(x for x in self.report["physicalSourceWays"] if x["osmId"]==103)
        self.assertEqual(w["parentRelationSourceIds"],[])
        self.assertEqual(w["sourceComponentId"],"osm:technical-source-component:103")
        self.assertEqual(self.report["counts"]["waysWithoutAnyIndexedParentRelation"],1)
    def test_existing_source_crosswalk_is_exact_id_only(self):
        orig={"records":[{"id":f"osm:way:{i}"} for i in range(1,505)]}
        d,_=a.analyze(self.db,openclimbing=orig)
        c=d["priorOpenClimbingExactIdReview"]
        self.assertEqual(c["sourceCount"],504)
        self.assertEqual(c["indexedExactId"],4)
        self.assertEqual(c["notIndexedByNationalTagFilter"],500)
        self.assertEqual(d["canonicalFerrataSameAsVerified"],0)
    def test_official_point_is_not_technical_entry(self):
        official={"entities":[{"id":f"cb-ferrata-{i:04d}","slug":f"campione-{i}",
           "name":"Via ferrata Campione",
           "geo":{"point":{"lat":46.5,"lng":11.7,
                         "role":"official_route_reference_not_ferrata_entry"}}}
            for i in range(17)]}
        d,_=a.analyze(self.db,dossiers=official)
        self.assertEqual(len(d["officialG2CandidateReview"]),17)
        self.assertTrue(d["officialG2CandidateReview"][0]["candidateOsmSources"])
        self.assertFalse(d["officialG2CandidateReview"][0]["osmIdentityVerified"])
        self.assertIsNone(d["physicalSourceWays"][0]["technicalEntryPoint"])
    def test_wrong_source_snapshot_schema_fails(self):
        self.db.execute("UPDATE metadata SET value=? WHERE key='schema'",(json.dumps("wrong"),))
        with self.assertRaisesRegex(ValueError,"Unexpected national OSM"):a.analyze(self.db)
if __name__=="__main__":unittest.main()
