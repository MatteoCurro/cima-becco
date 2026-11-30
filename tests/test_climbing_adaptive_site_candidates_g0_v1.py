"""G0 adaptive site grouping must not infer canonical identity or lose any data."""
import json
import sqlite3
import tempfile
from pathlib import Path
import unittest

from scripts.climbing_adaptive_site_candidates_g0_v1 import (
    adaptive_labels, candidate_name, distance_m, grouping,
    inventory_rows, run, explicit_site_relations)


def item(n, kind, lat, lon, name=None, crag_parents=(), area_parents=(), grade=None):
    return {
        "id":f"osm:node:{n}", "sourceKind":kind,
        "name":name, "lat":lat, "lng":lon, "qualityGate":"G0",
        "uniqueCragParentSourceIds":list(crag_parents),
        "uniqueAreaParentSourceIds":list(area_parents),
        "uniqueParentSourceIds":sorted(set(crag_parents)|set(area_parents)),
        "gradeReported":grade,
    }


def inventory(records):
    return {
        "releaseChannel":"CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
        "sourceOnlyCatalogue":True,
        "seoIndexable":False,
        "recordCount":len(records),"records":records,
    }


class TestAdaptiveClimbingSites(unittest.TestCase):
    def test_geodesic_and_explicit_site_group(self):
        records=[
            item(1,"crag",45.00000,11.00000,"Settore Nord"),
            item(2,"crag",45.00015,11.00016,"Settore Sud"),
            item(3,"crag",46.00000,12.00000,"Falesia altra"),
            item(4,"route",45.00001,11.00001,"Via A",
                 crag_parents=["osm:node:1"],grade="6a"),
            item(5,"route",45.00004,11.00003,"Via B",
                 crag_parents=["osm:node:2"],grade=None),
            item(6,"route",45.002,11.002,"Via orfana"),
            item(7,"route_top",45.0005,11.0005,None),
        ]
        sites={"osm:relation:88":{
            "id":"osm:relation:88","name":"Rocca del test",
            "directMembers":["osm:node:1","osm:node:2"]}}
        before=json.dumps(records,sort_keys=True)
        candidates,report=grouping(records,sites)
        self.assertEqual(report["cragInputsToClustering"],3)
        self.assertEqual(sum(x["cragCount"] for x in candidates),3)
        self.assertEqual(sum(x["routeCountByExplicitCrag"] for x in candidates),2)
        self.assertEqual(report["routesByExplicitCragGrouping"]
                         ["noConfirmedCragParent"],1)
        group=next(c for c in candidates if "osm:node:1" in c["sourceCragIds"])
        self.assertEqual(group["cragCount"],2)
        self.assertEqual(group["nameCandidate"],"Rocca del test")
        self.assertEqual(group["nameEvidence"],"osm_site_relation")
        self.assertIsNone(group["canonicalId"])
        self.assertFalse(group["seoIndexable"])
        self.assertEqual(json.dumps(records,sort_keys=True),before)
        self.assertTrue(10 < distance_m((45.,11.),(45.00015,11.00016)) < 30)

    def test_multiple_names_not_promoted_and_singletons_retained(self):
        rows=[item(1,"crag",45,11,"Parete Alfa"),
              item(2,"crag",45.00002,11.00002,"Parete Beta"),
              item(3,"crag",48.0,16.0,"Sito solitario")]
        candidates,s=grouping(rows,{})
        self.assertEqual(sum(c["cragCount"] for c in candidates),3)
        combined=[c for c in candidates if c["cragCount"]>1]
        if combined:  # density algorithm may instead select two singleton items
            self.assertTrue(all(c["status"]=="review_evidence"
                                for c in combined))
            self.assertTrue(all(c["nameCandidate"] is None for c in combined))
        self.assertGreaterEqual(s["singletonCandidates"],1)

    def test_common_original_prefix_is_a_review_hint_not_canonical_name(self):
        records=[
            item(10,"crag",45.0,11.0,"Bric Scimarco - Inferiore"),
            item(11,"crag",45.00005,11.00002,"Bric Scimarco - Superiore"),
        ]
        name,evidence,sources=candidate_name(records,{},{
            r["id"]:r for r in records})
        self.assertEqual(name,"Bric Scimarco")
        self.assertEqual(evidence,"shared_original_name_prefix_unverified")
        self.assertEqual(sources,[])
        candidates,_=grouping(records,{})
        if len(candidates)==1:
            self.assertEqual(candidates[0]["status"],"review_evidence")
            self.assertIn("shared_name_prefix_only",
                          candidates[0]["reviewReasons"])
            self.assertIsNone(candidates[0]["canonicalId"])

    def test_geographic_rocca_qa_does_not_change_grouping_rule(self):
        rows=[
            item(1,"crag",45.3375,11.685225,"Parete QA"),
            item(2,"crag",45.3376,11.685325,"Settore QA"),
            item(3,"crag",48.0,16.0,"Sito remoto"),
        ]
        _,summary=grouping(rows,{})
        qa=summary["caseStudies"]["rocca_pendice_geographical_qa"]
        self.assertTrue(qa["inspectionOnlyNotClusteringThreshold"])
        self.assertEqual(qa["cragsInInspectionArea"],2)
        self.assertEqual(qa["referencePoint"]["kind"],
                         "approximate_peak_not_crag_or_access")

    def test_national_index_site_membership_readonly(self):
        with sqlite3.connect(":memory:") as con:
            con.executescript("""
            CREATE TABLE metadata(key TEXT,value TEXT);
            CREATE TABLE objects(kind TEXT,osm_id INTEGER,name TEXT,tags_json TEXT);
            CREATE TABLE relation_members(
                relation_osm_id INTEGER,member_kind TEXT,member_osm_id INTEGER);
            """)
            con.execute("INSERT INTO metadata VALUES(?,?)",
                        ("schema",json.dumps("cimabecco.osm-national-source-index.g0.v1")))
            con.execute("INSERT INTO objects VALUES(?,?,?,?)",
                        ("relation",88,"Rocca del test",
                         json.dumps({"type":"site","site":"climbing"})))
            con.execute("INSERT INTO relation_members VALUES(?,?,?)",(88,"n",1))
            con.execute("INSERT INTO relation_members VALUES(?,?,?)",(88,"n",2))
            sites,meta=explicit_site_relations(con)
            self.assertEqual(meta["indexedSiteRelations"],1)
            self.assertEqual(sites["osm:relation:88"]["directMembers"],
                             ["osm:node:1","osm:node:2"])

    def test_report_keeps_all_sources_no_publication(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            records=[
                item(1,"crag",45,11,"Rocca"),
                item(2,"crag",45.0001,11.0001,"Rocca"),
                item(3,"route",45,11,"Via 1",
                     crag_parents=["osm:node:1"],grade="6c"),
                item(4,"route_top",45,11,None)]
            src=root/"inventory.json"
            src.write_text(json.dumps(inventory(records)))
            out,geo=root/"report.json",root/"candidates.geojson"
            output=run(src,None,out,geo,params=(2,))
            self.assertEqual(output["quality"]["sourceItemsPreserved"],4)
            self.assertEqual(output["quality"]["canonicalSitesCreated"],0)
            self.assertEqual(output["quality"]["routeParentsChanged"],0)
            self.assertEqual(output["quality"]["oldRecordsDeleted"],0)
            self.assertFalse(output["quality"]["seoIndexable"])
            self.assertEqual(sum(x["cragCount"] for x in
                                 output["siteCandidates"]),2)
            self.assertEqual(len(json.loads(geo.read_text())["features"]),
                             output["summary"]["siteCandidates"])
            with self.assertRaises(FileExistsError):
                run(src,None,out,geo,params=(2,))

    def test_invalid_source_fails_closed(self):
        with self.assertRaises(ValueError):
            inventory_rows(inventory([item(1,"crag",45,11),
                                      item(1,"crag",45,11)]))
        with self.assertRaises(ValueError):
            inventory_rows(inventory([item(5,"crag",99,11)]))


if __name__=="__main__":
    unittest.main()
