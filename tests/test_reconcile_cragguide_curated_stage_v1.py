"""Curated source reconciliation never leaks uncertain sources or inferred map pins."""
import copy
import unittest

from scripts.reconcile_cragguide_curated_stage_v1 import stage, SCHEMA, OSM_SCHEMA
from scripts.import_cragguide_hierarchy_v1 import SCHEMA as SOURCE_SCHEMA


def site(geo=True):
    return {
        "sourceKey":"cragguide:/crags/rocca-pendice", "kind":"site",
        "name":"Rocca Pendice", "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice",
        "parentSourceKey":None, "parentMethod":None,
        "latitude":45.3383 if geo else None,
        "longitude":11.6902 if geo else None,
        "coordinateMethod":"source_site_coordinates" if geo else None,
        "identityMethod":"source_documented_entity","identityConfirmed":True,
        "sourceReuseAllowed":True, "sourceEvidence":{"doNotPublish":"SECRET"},
    }


def sector():
    return {
        "sourceKey":"cragguide:/crags/rocca-pendice/dinamiche", "kind":"sector",
        "name":"Dinamiche", "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche",
        "parentSourceKey":"cragguide:/crags/rocca-pendice","parentMethod":"source_explicit",
        "latitude":None, "longitude":None,"coordinateMethod":None,
        "identityMethod":"source_documented_child","identityConfirmed":True,
        "sourceReuseAllowed":True,
    }


def route():
    return {
        "sourceKey":"cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8",
        "kind":"route","name":"Dinosauri",
        "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche",
        "parentSourceKey":"cragguide:/crags/rocca-pendice/dinamiche",
        "parentMethod":"source_explicit",
        "identityMethod":"source_documented_child","identityConfirmed":True,
        "sourceRouteIdentityConfirmed":True,"sourceReuseAllowed":True,
        "gradeReported":None,"gradeSystemReported":None,
        "sourceEvidence":{"privateReason":"NEVER_PUBLIC"},
    }


def snapshot(rows=None):
    rows = rows or [site(),sector(),route()]
    return {
        "schema":SOURCE_SCHEMA,"indexSha256":"pilot:test",
        "shard":0,"shards":1,
        "status":"source_only_snapshot_complete",
        "records":{x["sourceKey"]:x for x in rows},
        "pages":{"cragguide:/crags/rocca-pendice":{"status":"parsed"}},
        "issues":[{"reason":"missing_source_route_uuid","row":5}],
    }


class TestCuratedStage(unittest.TestCase):
    def test_site_and_17_sector_reference_routes_keep_true_geo_role(self):
        original=snapshot()
        before=copy.deepcopy(original)
        result=stage(original)
        self.assertEqual(result["schema"],SCHEMA)
        self.assertFalse(result["publicationEnabled"])
        self.assertEqual(result["audit"]["approvedCandidateCount"],3)
        self.assertEqual(result["audit"]["requiresPrivateReviewCount"],0)
        self.assertEqual(original,before)
        sect=next(x for x in result["approvedCandidates"] if x["kind"]=="sector")
        self.assertEqual(sect["point"]["role"],"site_reference_not_sector")
        self.assertEqual(sect["point"]["coordinateSourceKey"],site()["sourceKey"])
        route_row=next(x for x in result["approvedCandidates"] if x["kind"]=="route")
        self.assertIsNone(route_row["gradeReported"])
        self.assertFalse(any("SECRET" in str(x) or "NEVER_PUBLIC" in str(x) for x in result["approvedCandidates"]))
        self.assertFalse(any("privateReason" in x for x in result["approvedCandidates"]))

    def test_unlocated_site_and_children_all_held_for_private_review(self):
        r=snapshot([site(geo=False),sector(),route()])
        output=stage(r)
        self.assertEqual(output["audit"]["approvedCandidateCount"],0)
        self.assertEqual(output["audit"]["requiresPrivateReviewCount"],3)
        self.assertEqual(output["audit"]["sourcePositionEvidence"]["sectorsWithoutPosition"],1)

    def test_mixed_ambiguous_routes_do_not_cross_allowlist(self):
        dup=route()
        dup["name"]="s.n."
        dup["sourceKey"]="cragguide:route:11111111-2222-3333-4444-555555555555"
        dup["sourceRouteIdentityConfirmed"]=False
        dup["identityConfirmed"]=False
        output=stage(snapshot([site(),sector(),route(),dup]))
        self.assertEqual(output["audit"]["approvedCandidateCount"],3)
        self.assertEqual(output["audit"]["requiresPrivateReviewCount"],1)
        self.assertFalse(any(x["id"]==dup["sourceKey"] for x in output["approvedCandidates"]))

    def test_osm_crosswalk_only_proposal_no_verified_sameas(self):
        osm={
            "schema":OSM_SCHEMA,"quality":{"automaticallyVerifiedSameAs":0},
            "matches":[{"externalSourceId":site()["sourceKey"],
                        "decision":"exact_osm_crag_name_and_coordinates_review",
                        "osmMatch":{"osmCragSourceId":"osm:node:999","private":"no publish"}}],
        }
        result=stage(snapshot(),osm)
        self.assertEqual(result["audit"]["sameAsOsmAutomaticallyPromoted"],0)
        self.assertEqual(result["audit"]["sourcePositionEvidence"]["osmExactNameGeoReviewCandidates"],1)
        self.assertFalse(any("osm:node:999" in str(x) for x in result["approvedCandidates"]))

    def test_partial_snapshots_are_fail_closed(self):
        s=snapshot()
        s["status"]="source_only_checkpoint_incomplete"
        with self.assertRaises(ValueError):
            stage(s)

    def test_district_not_promoted_as_site(self):
        a=site()
        a["kind"]="area"
        a["identityConfirmed"]=False
        d=stage(snapshot([a]))
        self.assertEqual(d["audit"]["approvedCandidateCount"],0)
        self.assertEqual(d["audit"]["requiresPrivateReviewCount"],1)

    def test_forged_site_reference_is_rejected(self):
        a=site()
        b=sector()
        b["latitude"]=45.99
        b["longitude"]=11.6902
        b["coordinateMethod"]="source_parent_site_reference"
        b["coordinateSourceKey"]=site()["sourceKey"]
        b["pointRole"]="site_reference_not_sector"
        # stage() doesn't overwrite an already present but forged coordinate
        d=stage(snapshot([a,b,route()]))
        self.assertEqual(d["audit"]["approvedCandidateCount"],1)
        self.assertEqual(d["audit"]["requiresPrivateReviewCount"],2)


if __name__ == "__main__":
    unittest.main()
