"""Source-verified SAT overlay ≠ verified PAT↔OSM physical connection."""
from copy import deepcopy
from hashlib import sha256
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from audit_pat_osm_node_evidence_g0_v1 import build_audit, CHANNEL
from import_trail_network_v1 import canonical_source_json
from test_audit_pat_sat_geometry_candidates_g0_v1 import (
    A, B, C, LATLON, fixture as pat_fixture,
)


def fixture():
    pat, pat_audit, sat = pat_fixture()
    pat_sat = {
        "releaseChannel": "PAT_SAT_GEOMETRY_SOURCE_CANDIDATES_G0_V1",
        "isPublished": False,
        "source": {"patOriginalArchiveSha256": pat["source"]["originalArchiveSha256"]},
        "candidateGroups": [{
            "satCode": "E613", "status": "strong_geometry_candidate_review",
            "quality": {"crosswalkVerified": False},
        }],
    }
    overlays = {
        "isPublished": True,
        "bbox": [46.48, 10.95, 46.50, 10.97],
        "osmSourceSnapshotSha256": "f"*64,
        "quality": {"sourceIdentityReferenceVerified": True},
        "records": {
            "osm-hiking-42": {
                "sourceReference": {"number": "E613",
                                    "officialCatalogueSubtype": None},
                "originalDifficulty": {"value": "E"},
                "identityEvidence": {
                    "osmRelationId": "relation/42", "osmOriginalRegRef": "E613",
                    "operatorOriginal": "Società degli Alpinisti Tridentini",
                    "osmSourceReported": "SAT;survey:CAI",
                    "sourceReferenceVerified": True,
                },
                "quality": {"satSourceReferenceVerified": True},
            },
        },
    }
    source = {
        "elements": [{
            "type": "relation", "id": 42,
            "tags": {"type": "route", "route": "hiking", "reg_ref": "E613",
                     "operator": "Società degli Alpinisti Tridentini",
                     "source": "SAT;survey:CAI", "cai_scale": "E"},
            "members": [{"type": "way", "ref": 500}],
        }],
    }
    osm = {
        "releaseChannel": "OSM_TRAIL_PHYSICAL_GRAPH_G0_STAGING_V1",
        "isPublished": False, "bbox": overlays["bbox"],
        "sourceSnapshotSha256": sha256(
            canonical_source_json(source).encode()).hexdigest(),
        "routeRelations": [{
            "osmRelationId": 42, "mappedMemberWays": 1,
            "missingMemberWayIds": [],
            "topologyComponentCount": 1,
            "topologyContinuousInMappedWays": True,
        }],
        "segments": [{
            "id": "osm:way/500:span/0-2",
            "sourceIds": {"osmWay": "way/500"},
            "routeRelationIds": [42],
            "osmNodeIds": [101, 102, 103],
            "geometry": {"type": "LineString",
                         "coordinates": [list(LATLON.transform(*xy))
                                         for xy in (A, B, C)]},
        }],
    }
    return pat, pat_audit, pat_sat, overlays, osm, source


def run(*arguments):
    return build_audit(*(arguments or fixture()))


class PATOSMSourceNodesG0(unittest.TestCase):
    def test_matching_pat_and_source_qualified_osm_are_still_candidates(self):
        result = run()
        self.assertEqual(result["releaseChannel"], CHANNEL)
        self.assertEqual(result["counts"]["existingG1SourceRefsSampled"], 1)
        self.assertEqual(result["counts"]["verifiedPATOSMPhysicalConnections"], 0)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["quality"]["routingAllowed"])
        self.assertFalse(result["quality"]["PAT_OSMGraphConnectionVerified"])
        item = result["review"][0]
        self.assertEqual(item["reviewStatus"], "triple_source_geometry_candidate_review")
        self.assertEqual(item["SATOriginalNumber"], "E613")
        self.assertEqual(item["osmRelationId"], 42)
        self.assertTrue(item["osmMappedWayTopologyContinuous"])
        self.assertFalse(item["quality"]["PAT_OSMPhysicalConnectionVerified"])
        self.assertFalse(item["quality"]["nearestOSMNodeProvesConnection"])
        self.assertEqual(item["patVerticesToOSM"]["within40mFraction"], 1)
        self.assertEqual(item["osmVerticesToPAT"]["within40mFraction"], 1)
        self.assertGreaterEqual(result["counts"]["patEndpointsWithSingleNearbyNode"], 2)
        self.assertTrue(all(x["OSMNodeConnectionVerified"] is False
                            for x in item["patEndpointNodeProximityCandidates"]))

    def test_source_ref_drift_holds_even_with_coinciding_geometry(self):
        args = list(fixture())
        args[5]["elements"][0]["tags"]["reg_ref"] = "E614"
        args[4]["sourceSnapshotSha256"] = sha256(
            canonical_source_json(args[5]).encode()).hexdigest()
        x = run(*args)
        self.assertEqual(x["review"][0]["reviewStatus"], "osm_source_tags_changed_hold")

    def test_missing_original_relation_stays_unconfirmed(self):
        args = list(fixture())
        args[4]["routeRelations"] = []
        args[4]["segments"][0]["routeRelationIds"] = []
        args[5]["elements"] = []
        args[4]["sourceSnapshotSha256"] = sha256(
            canonical_source_json(args[5]).encode()).hexdigest()
        x = run(*args)
        self.assertEqual(x["review"][0]["reviewStatus"],
                         "osm_relation_not_in_sample_hold")
        self.assertFalse(x["review"][0]["osmMappedWayTopologyContinuous"])

    def test_unqualified_pat_sat_status_blocks_strong_candidate(self):
        args = list(fixture())
        args[2]["candidateGroups"][0]["status"] = "partial_or_mixed_geometry_review"
        x = run(*args)
        self.assertEqual(x["review"][0]["reviewStatus"], "pat_sat_unconfirmed_hold")

    def test_osm_node_proximity_not_graph_connection_and_ambiguities_reported(self):
        args = list(fixture())
        args[4]["segments"].append({
            "id": "osm:way/501:span/0-1",
            "sourceIds": {"osmWay": "way/501"},
            "routeRelationIds": [42],
            "osmNodeIds": [999, 1000],
            "geometry": {"type":"LineString", "coordinates":[
                list(LATLON.transform(*A)),
                list(LATLON.transform(A[0]+4, A[1]+4))]},
        })
        x = run(*args)
        self.assertGreater(x["counts"]["patEndpointsWithAmbiguousNearbyNodes"], 0)
        self.assertFalse(x["quality"]["PAT_OSMNodeIdentityVerified"])
        self.assertEqual(x["counts"]["verifiedPATOSMPhysicalConnections"], 0)

    def test_unverified_source_or_corrupt_snapshot_fails_closed(self):
        args = list(fixture())
        args[0]["source"]["originalArchiveSha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "SHA identity"):
            run(*args)
        args = list(fixture())
        args[5]["elements"][0]["tags"]["reg_ref"] = "E614"
        with self.assertRaisesRegex(ValueError, "OSM original"):
            run(*args)

    def test_bad_g1_overlay_type_or_bbox_cannot_promote(self):
        args = list(fixture())
        args[3]["records"]["osm-hiking-42"]["sourceReference"]["officialCatalogueSubtype"] = "VF"
        with self.assertRaisesRegex(ValueError, "overlay identity"):
            run(*args)
        args = list(fixture())
        args[4]["bbox"] = [46.0,10.95,46.5,10.97]
        with self.assertRaisesRegex(ValueError, "Overlapping"):
            run(*args)

    def test_old_pat_source_record_does_not_supply_current_line(self):
        args = list(fixture())
        args[0]["records"] = args[0]["records"][:1]
        x = run(*args)
        self.assertEqual(x["review"][0]["reviewStatus"],
                         "incomplete_geographic_overlap_review")
        self.assertEqual(x["review"][0]["patNoDataFineObjectIds"], [])


if __name__ == "__main__":
    unittest.main()
