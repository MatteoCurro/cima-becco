"""Incremental source snapshots, cross-cell dedup and exact-node topology (G0)."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from import_trail_network_cells_g0_v1 import (
    CHANNEL, collect_sources, construct, load_config, run, validated_original,
)
from import_trail_network_v1 import canonical_source_json
from test_import_trail_network_v1 import way, relation


def cells():
    return {
        "schemaVersion": "1.0",
        "cells": [
            {"id": "dolomites-west", "bbox": [46.6, 12.19, 46.64, 12.215]},
            {"id": "dolomites-east", "bbox": [46.6, 12.215, 46.64, 12.24]},
        ],
    }


def fixture():
    # Node 2 is an interior waypoint in way 11; connected to way 21 by true
    # OSM node identity. Way 31 starts at exact same point as node 3 but has
    # different node ID, and therefore MUST remain disconnected.
    w11 = way(11, [1, 2, 3],
              [[12.211, 46.61], [12.214, 46.61], [12.218, 46.61]],
              {"ref": "432"})
    w21 = way(21, [2, 8],
              [[12.214, 46.61], [12.212, 46.612]])
    w22 = way(22, [3, 4],
              [[12.218, 46.61], [12.23, 46.611]])
    w23 = way(23, [4, 5],
              [[12.23, 46.611], [12.231, 46.612]],
              {"highway": "via_ferrata", "via_ferrata_scale": "B"})
    w31 = way(31, [300, 301],
              [[12.218, 46.61], [12.219, 46.609]])
    r90 = relation(90, "hiking", [11, 22, 23], ref="432")
    r91 = relation(91, "foot", [11, 999], ref="E999")  # missing way
    r92 = relation(92, "foot", [11, 31], ref="123")    # same coord, distinct ID
    return {
        "dolomites-west": {"elements": [w11, w21, w31, r90, r91, r92]},
        "dolomites-east": {"elements": [deepcopy(w11), w22, w23, deepcopy(r90)]},
    }


def source_info(orig):
    return {
        k: {"bbox": next(c["bbox"] for c in load_config(cells()) if c["id"] == k),
            "sha256": sha256(canonical_source_json(v).encode()).hexdigest(),
            "acquiredAtUtc": "2026-11-28T12:00:00+00:00",
            "source": "Overpass API", "license": "ODbL 1.0",
            "sourceElementCount": len(v["elements"])}
        for k, v in orig.items()
    }


class CellImportTests(unittest.TestCase):
    def construct(self, orig=None, previous=None):
        origin = orig or fixture()
        return construct(load_config(cells()), origin, source_info(origin),
                         previous=previous)

    def test_combined_graph_dedups_original_way_and_recomputes_splits(self):
        graph, manifest = self.construct()
        self.assertEqual(manifest["releaseChannel"], CHANNEL)
        self.assertFalse(manifest["isPublished"])
        self.assertFalse(manifest["quality"]["publicationAllowed"])
        self.assertFalse(manifest["quality"]["routingAllowed"])
        self.assertFalse(manifest["quality"]["networkCoverageComplete"])
        self.assertEqual(manifest["counts"]["cellsAudited"], 2)
        self.assertEqual(manifest["counts"]["sourceWayIdsDeduplicated"], 5)
        self.assertEqual(manifest["counts"]["overlapRepeatedWayAppearances"], 1)
        self.assertEqual(manifest["counts"]["waysSeenInMultipleCells"], 1)
        self.assertEqual(manifest["wayObservationCells"]["11"],
                         ["dolomites-east", "dolomites-west"])
        self.assertEqual(graph["counts"]["waysAccepted"], 5)
        split = [e for e in graph["segments"]
                 if e["sourceIds"]["osmWay"] == "way/11"]
        self.assertEqual([(x["sourceIds"]["osmNodeStart"],
                           x["sourceIds"]["osmNodeEnd"]) for x in split],
                         [(1, 2), (2, 3)])
        self.assertTrue(manifest["counts"]["crossCellOSMNodeEvidenceCount"] >= 1)
        self.assertEqual(manifest["counts"]["explicitFerrataWaySegments"], 1)
        self.assertTrue(all(not e["quality"]["safetyVerified"] for e in graph["segments"]))

    def test_missing_members_and_same_coordinate_distinct_node_not_connected(self):
        graph, manifest = self.construct()
        r90 = next(x for x in graph["routeRelations"] if x["osmRelationId"] == 90)
        r91 = next(x for x in graph["routeRelations"] if x["osmRelationId"] == 91)
        r92 = next(x for x in graph["routeRelations"] if x["osmRelationId"] == 92)
        self.assertTrue(r90["topologyContinuousInMappedWays"])
        self.assertEqual(r91["missingMemberWayIds"], [999])
        self.assertEqual(r92["topologyComponentCount"], 2)
        self.assertFalse(r92["topologyContinuousInMappedWays"])
        self.assertGreaterEqual(manifest["counts"]["observedComponentCount"], 2)
        self.assertGreater(manifest["counts"]["observedDegreeOneTerminals"], 0)
        self.assertEqual(manifest["counts"]["relationsMissingMappedMembers"], 1)
        self.assertEqual(manifest["counts"]["relationsWithDisconnectedObservedWays"], 1)
        self.assertEqual(len({x["id"] for x in graph["segments"]}),
                         len(graph["segments"]))

    def test_duplicate_way_with_conflicting_source_version_quarantined(self):
        altered = fixture()
        altered["dolomites-east"]["elements"][0]["timestamp"] = "2026-11-28T14:10:00Z"
        graph, manifest = self.construct(altered)
        self.assertEqual(manifest["counts"]["quarantinedConflictingWays"], 1)
        held = manifest["quarantinedSourceObjectEvidence"][0]
        self.assertEqual(held["osmId"], 11)
        self.assertEqual(held["reason"], "source_timestamp_drift")
        self.assertEqual(len(held["variants"]), 2)
        self.assertTrue(held["sourceConflictHeldNotReconciled"])
        self.assertFalse(manifest["quality"]["publicationAllowed"])
        self.assertEqual(graph["counts"]["waysAccepted"], 4)
        self.assertFalse(any(e["sourceIds"]["osmWay"] == "way/11"
                             for e in graph["segments"]))
        relation = next(r for r in graph["routeRelations"]
                        if r["osmRelationId"] == 90)
        self.assertIn(11, relation["missingMemberWayIds"])

    def test_realistic_auxiliary_metadata_difference_keeps_exact_osm_core(self):
        source = fixture()
        # Overpass returns the same way ID/version/node geometry/tags but
        # different ancillary user/changset metadata from two captures.
        source["dolomites-east"]["elements"][0]["uid"] = 4242
        source["dolomites-east"]["elements"][0]["user"] = "redacted"
        source["dolomites-east"]["elements"][3]["changeset"] = 9
        graph, manifest = self.construct(source)
        self.assertEqual(graph["counts"]["waysAccepted"], 5)
        self.assertEqual(manifest["counts"]["waysSeenInMultipleCells"], 1)
        self.assertEqual(manifest["counts"]["overlapRepeatedWayAppearances"], 1)
        self.assertEqual(manifest["counts"]["quarantinedConflictingWays"], 0)
        self.assertEqual(
            manifest["counts"]["duplicateWaysWithOnlyAuxMetadataDifferences"], 1)
        self.assertEqual(
            manifest["counts"]["duplicateRelationsWithOnlyAuxMetadataDifferences"], 1)
        self.assertEqual(manifest["auxiliaryOriginalMetadataDifferenceCount"], 2)
        for item in manifest["auxiliaryOriginalMetadataDifferences"]:
            self.assertEqual(item["reconciliationMethod"],
                             "exact_OSM_source_topology_core")
            self.assertEqual(len(item["rawVariants"]), 2)
            self.assertFalse(item["routingAllowed"])
        self.assertFalse(manifest["quality"]["publicationAllowed"])

    def test_different_relation_members_cannot_merge_despite_same_version(self):
        src = fixture()
        src["dolomites-east"]["elements"][-1]["members"][0]["ref"] = 777
        graph, manifest = self.construct(src)
        self.assertEqual(manifest["counts"]["quarantinedConflictingRelations"], 1)
        self.assertEqual(manifest["quarantinedSourceObjectEvidence"][0]["reason"],
                         "source_geometry_or_members_drift")
        self.assertFalse(any(r["osmRelationId"] == 90
                             for r in graph["routeRelations"]))
        self.assertFalse(manifest["quality"]["routingAllowed"])

    def test_four_cell_growth_reuses_original_two_snapshots_and_preserves_history(self):
        """Extending the atlas must fetch only new cells, never the same two."""
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            old = cells()
            original = fixture()
            expanded = deepcopy(old)
            expanded["cells"].extend([
                {"id":"dolomites-northwest",
                 "bbox":[46.64,12.19,46.68,12.215]},
                {"id":"dolomites-northeast",
                 "bbox":[46.64,12.215,46.68,12.24]},
            ])
            src = dict(original)
            connecting = way(41,[4,6,7],
                             [[12.23,46.611],[12.215,46.64],[12.209,46.651]])
            src["dolomites-northwest"] = {
                "elements":[deepcopy(connecting),
                            way(43,[7,9],[[12.209,46.651],[12.206,46.655]])]}
            src["dolomites-northeast"] = {
                "elements":[deepcopy(connecting),
                            way(44,[6,10],[[12.215,46.64],[12.219,46.652]])]}
            requested=[]
            def fetch(bbox):
                item=next(c for c in load_config(expanded)
                          if c["bbox"] == list(bbox))
                requested.append(item["id"])
                return deepcopy(src[item["id"]])
            _, old_manifest, _ = run(old, base/"snapshots", base/"out",
                                     fetch_missing=True, fetcher=fetch)
            old_hashes = {x["id"]:x["sha256"] for x in old_manifest["cacheCells"]}
            requested.clear()
            graph, manifest, reused = run(
                expanded, base/"snapshots", base/"out",
                fetch_missing=True, fetcher=fetch)
            self.assertFalse(reused)
            self.assertEqual(set(requested),
                             {"dolomites-northwest","dolomites-northeast"})
            self.assertEqual(len(requested),2)
            self.assertEqual(manifest["counts"]["cellsAudited"],4)
            self.assertEqual(graph["bbox"],[46.6,12.19,46.68,12.24])
            self.assertEqual(manifest["geographicSampleBbox"],graph["bbox"])
            self.assertEqual(manifest["counts"]["adjacentCellBorderPairsAudited"],4)
            self.assertEqual(len(manifest["adjacentCellBorderAudits"]),4)
            self.assertTrue(manifest["deltaSincePriorDistinctSourceSet"]
                            ["sourceGeographyChanged"])
            self.assertTrue(manifest["deltaSincePriorDistinctSourceSet"]
                            ["newlyObservedWaysNotProofOfOSMCreation"])
            self.assertGreater(manifest["counts"]
                               ["sourceNodeJunctionsNearCellBordersObserved"],0)
            self.assertTrue(all(a["nodeProximityCreatesGraphJoin"] is False
                                for a in manifest["adjacentCellBorderAudits"]))
            new_hashes = {x["id"]:x["sha256"] for x in manifest["cacheCells"]}
            self.assertTrue(all(new_hashes[k]==v for k,v in old_hashes.items()))
            cache_index=json.loads(
                (base/"snapshots/current-snapshots-g0.json").read_text())
            self.assertEqual(len(cache_index["cells"]),4)
            self.assertTrue(list((base/"out/history").glob("*.json")))
            requested.clear()
            _, _, identical=run(expanded,base/"snapshots",base/"out",
                                fetcher=lambda _:self.fail("Unexpected Overpass"))
            self.assertTrue(identical)
            # Narrowing should not silently delete immutable archival snapshots.
            _, narrow, replay=run(old,base/"snapshots",base/"out",
                                  fetcher=lambda _:self.fail("Unexpected Overpass"))
            self.assertFalse(replay)
            self.assertEqual(narrow["counts"]["cellsAudited"],2)
            self.assertEqual(len(json.loads(
                (base/"snapshots/current-snapshots-g0.json").read_text())["cells"]),4)

    def test_same_coordinates_near_border_distinct_node_ids_never_join(self):
        original=fixture()
        original["dolomites-west"]["elements"].append(
            way(111,[500,501],
                [[12.21495,46.62],[12.215,46.62]]))
        original["dolomites-east"]["elements"].append(
            way(112,[502,503],
                [[12.215,46.62],[12.21505,46.62]]))
        graph, audit=self.construct(original)
        self.assertGreaterEqual(audit["counts"]
                                ["degreeOneNodesNearCellBordersHeldForReview"],2)
        border=audit["adjacentCellBorderAudits"][0]
        self.assertEqual(border["exactCrossWayOSMNodeIdNearBorderCount"],0)
        self.assertTrue(border["degreeOneSourceNodeNearBorderReviewCount"]>=2)
        self.assertFalse(border["nearBorderMeansPathDiscontinuity"])
        self.assertFalse(border["accessOrRoutingVerified"])
        self.assertFalse(graph["routeCatalogueModified"])

    def test_config_rejects_overlap_invalid_path_id_and_many_cells(self):
        altered = cells()
        altered["cells"][1]["bbox"][1] = 12.21
        with self.assertRaisesRegex(ValueError, "interiors must not overlap"):
            load_config(altered)
        altered = cells()
        altered["cells"][0]["id"] = "../../evil"
        with self.assertRaisesRegex(ValueError, "Cell ID"):
            load_config(altered)
        altered = cells()
        altered["cells"][1]["id"] = altered["cells"][0]["id"]
        with self.assertRaisesRegex(ValueError, "Cell ID"):
            load_config(altered)
        altered = cells()
        altered["cells"][0]["bbox"] = [46.6, 12.19, 46.9, 12.215]
        with self.assertRaises(ValueError):
            load_config(altered)

    def test_replay_has_no_network_and_is_byte_identical(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            originals = fixture()
            calls = []
            def fetcher(bbox):
                calls.append(tuple(bbox))
                key = next(c["id"] for c in load_config(cells())
                           if c["bbox"] == list(bbox))
                return deepcopy(originals[key])
            graph, report, reused = run(cells(), base / "cache", base / "out",
                                        fetch_missing=True, fetcher=fetcher,
                                        clock=lambda: "2026-11-28T13:00:00+00:00")
            self.assertFalse(reused)
            self.assertEqual(len(calls), 2)
            self.assertEqual(report["deltaSincePriorDistinctSourceSet"]
                             ["newlyObservedWays"], 5)
            graph_path = base / "out/combined-physical-graph-g0.json"
            manifest_path = base / "out/cell-network-manifest-g0.json"
            digest_before = (sha256(graph_path.read_bytes()).hexdigest(),
                             sha256(manifest_path.read_bytes()).hexdigest())
            def never_fetch(_):
                self.fail("Replay made an unexpected Overpass network request")
            g2, r2, reused = run(cells(), base / "cache", base / "out",
                                 fetcher=never_fetch)
            self.assertTrue(reused)
            self.assertEqual(len(calls), 2)
            self.assertEqual(graph, g2)
            self.assertEqual(report, r2)
            self.assertEqual(digest_before,
                             (sha256(graph_path.read_bytes()).hexdigest(),
                              sha256(manifest_path.read_bytes()).hexdigest()))
            # Cached snapshot is present at immutable SHA-derived file name.
            index = json.loads((base/"cache/current-snapshots-g0.json").read_text())
            for key, item in index["cells"].items():
                raw = (base/"cache"/key/(item["sha256"]+".json")).read_text()
                self.assertEqual(
                    sha256(raw.rstrip("\n").encode()).hexdigest(),
                    item["sha256"])

    def test_refresh_keeps_history_and_reports_real_differences_only(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            sources = fixture()
            def fetch(bbox):
                key = next(c["id"] for c in load_config(cells())
                           if c["bbox"] == list(bbox))
                return deepcopy(sources[key])
            _, old, _ = run(cells(), base/"cache", base/"out",
                            fetch_missing=True, fetcher=fetch,
                            clock=lambda: "2026-11-28T12:00:00+00:00")
            # Refresh of EXACTLY same source should leave manifest untouched.
            _, identical, reused = run(cells(), base/"cache", base/"out",
                                       fetch_missing=True, refresh=True,
                                       fetcher=fetch,
                                       clock=lambda: "2026-11-28T13:00:00+00:00")
            self.assertTrue(reused)
            self.assertEqual(old, identical)
            # Change only one source way; others remain stable across cells.
            sources["dolomites-east"]["elements"][1]["tags"]["surface"] = "rock"
            _, changed, reused = run(cells(), base/"cache", base/"out",
                                     fetch_missing=True, refresh=True,
                                     fetcher=fetch,
                                     clock=lambda: "2026-11-28T14:00:00+00:00")
            self.assertFalse(reused)
            delta = changed["deltaSincePriorDistinctSourceSet"]
            self.assertFalse(delta["firstRun"])
            self.assertEqual(delta["newlyObservedWays"], 0)
            self.assertEqual(delta["changedSourceWays"], 1)
            self.assertEqual(delta["noLongerObservedWays"], 0)
            self.assertEqual(delta["unchangedSourceWays"], 4)
            self.assertTrue(list((base/"out/history").glob("*.json")))
            # Last published G0 staging and immutable old snapshots remain.
            self.assertEqual(len(list((base/"cache/dolomites-east").glob("*.json"))), 2)

    def test_corrupt_cache_not_silently_refetched_and_bad_source_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            sources = fixture()
            def fetch(bbox):
                key = next(c["id"] for c in load_config(cells())
                           if c["bbox"] == list(bbox))
                return deepcopy(sources[key])
            with self.assertRaisesRegex(ValueError, "Missing source cache"):
                run(cells(), base/"cache", base/"out",
                    fetcher=lambda _: self.fail("Unexpected network"))
            run(cells(), base/"cache", base/"out",
                fetch_missing=True, fetcher=fetch)
            index=json.loads((base/"cache/current-snapshots-g0.json").read_text())
            item=index["cells"]["dolomites-west"]
            path=base/"cache/dolomites-west"/(item["sha256"] + ".json")
            path.write_text('{"elements":[]}', encoding="utf-8")
            with self.assertRaises(ValueError):
                run(cells(), base/"cache", base/"out", fetcher=lambda _:None)
            with self.assertRaises(ValueError):
                run(cells(), base/"cache", base/"out",
                    fetch_missing=True, refresh=True, fetcher=fetch)
            with self.assertRaises(ValueError):
                validated_original({"elements": [], "remark":"Overpass timeout"})

    def test_refuses_writing_g0_output_under_public_or_source_tree(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as tmp:
            for illegal in (root/"public/data/fake-g0",
                            root/"src/data/fake-g0"):
                with self.assertRaisesRegex(ValueError, "must live in build"):
                    run(cells(), Path(tmp)/"snapshots", illegal,
                        fetcher=lambda _: self.fail("No network permitted"))
            with self.assertRaisesRegex(ValueError, "must live in build"):
                run(cells(), root/"public/data/fake-g0", Path(tmp)/"out",
                    fetcher=lambda _: self.fail("No network permitted"))

    def test_fingerprint_schema_upgrade_is_not_166_edited_trails(self):
        graph, old = self.construct()
        old["sourceWayFingerprintMethod"] = "raw_complete_object_legacy"
        old["quarantinedSourceObjectEvidence"] = [
            {"osmType": "way", "osmId": 11}]
        new_graph, new = self.construct(previous=old)
        self.assertEqual(new_graph["counts"]["waysAccepted"], 5)
        delta = new["deltaSincePriorDistinctSourceSet"]
        self.assertTrue(delta["fingerprintSchemaMigration"])
        self.assertFalse(delta["comparisonAvailable"])
        self.assertIsNone(delta["changedSourceWays"])
        self.assertIsNone(delta["newlyObservedWays"])
        self.assertIsNone(delta["noLongerObservedWays"])
        self.assertEqual(delta["recoveredFromPriorQuarantine"], 1)

    def test_changed_pipeline_code_fingerprint_rebuilds_cached_sources_offline(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            sources = fixture()
            def fetch(bbox):
                key = next(c["id"] for c in load_config(cells())
                           if c["bbox"] == list(bbox))
                return deepcopy(sources[key])
            run(cells(), base/"cache", base/"out",
                fetch_missing=True, fetcher=fetch)
            manifest_path = base/"out/cell-network-manifest-g0.json"
            stale = json.loads(manifest_path.read_text())
            stale["pipelineCodeSha256"] = "0" * 64
            manifest_path.write_text(json.dumps(stale), encoding="utf-8")
            rebuilt, fresh, reused = run(
                cells(), base/"cache", base/"out",
                fetcher=lambda _: self.fail("Unwanted Overpass on code-only rebuild"))
            self.assertFalse(reused)
            self.assertNotEqual(fresh["pipelineCodeSha256"], "0" * 64)
            self.assertEqual(fresh["deltaSincePriorDistinctSourceSet"]
                             ["unchangedSourceWays"], 5)
            self.assertFalse(fresh["deltaSincePriorDistinctSourceSet"]["firstRun"])
            self.assertEqual(rebuilt["counts"]["waysAccepted"], 5)

    def test_refresh_conflict_keeps_history_and_excludes_unreconciled_way(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            src = fixture()
            def fetch(bbox):
                key = next(c["id"] for c in load_config(cells())
                           if c["bbox"] == list(bbox))
                return deepcopy(src[key])
            run(cells(), base/"cache", base/"out",
                fetch_missing=True, fetcher=fetch)
            src["dolomites-east"]["elements"][0]["timestamp"]="2026-11-28T15:00:00Z"
            graph, manifest, reused = run(
                cells(), base/"cache", base/"out", fetch_missing=True,
                refresh=True, fetcher=fetch)
            self.assertFalse(reused)
            self.assertEqual(manifest["counts"]["quarantinedConflictingWays"], 1)
            self.assertEqual(graph["counts"]["waysAccepted"], 4)
            self.assertEqual(manifest["deltaSincePriorDistinctSourceSet"]
                             ["noLongerObservedWays"], 0)
            self.assertEqual(manifest["deltaSincePriorDistinctSourceSet"]
                             ["previousWaysNowQuarantined"], 1)
            self.assertTrue((base/"out/history").exists())
            self.assertEqual(len(list((base/"cache/dolomites-east").glob("*.json"))), 2)
            self.assertFalse(manifest["quality"]["publicationAllowed"])


if __name__ == "__main__":
    unittest.main()
