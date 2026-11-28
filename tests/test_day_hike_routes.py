"""Small offline contract for day-hike candidates from existing OSM routes."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from assemble_day_hike_candidates_v1 import (
    CHANNEL, build_index, classify, write_if_changed,
)


def route(rid, name, *, loop=False, activity="hike", length=5000,
          elevation=False):
    points = [[12.0,46.5,1000],[12.01,46.51,1100],
              [12.0,46.5,1000] if loop else [12.02,46.52,1200]]
    return {
        "slug":f'osm-hiking-{rid}' if activity=="hike" else f'osm-ferrata-{rid}',
        "name":name,"activity":activity,"distanceM":length,
        "coordinates":points,"loop":loop,
        "sourceUrl":f"https://www.openstreetmap.org/relation/{rid}",
        "licence":"ODbL 1.0 · © OpenStreetMap contributors",
        "elevationAvailable":elevation,
        "elevationSource":"terrain" if elevation else None,
        "gainM":200 if elevation else 0,"lossM":120 if elevation else 0,
        "sourceUpdatedAt":"2026-01-10T12:00:00Z",
        "stops":[{"slug":"osm-n-1","distanceM":28,"relation":"partenza"},
                 {"slug":"osm-n-2","distanceM":3500,"relation":"passaggio"}],
    }


def fixture():
    return [
        route(1,"Anello del Monte Test",loop=True,elevation=True),
        route(2,"Rundweg Test Dolomites",loop=True),
        route(3,"Passeggiata dei boschi",loop=True),
        route(4,"Escursione alle malghe",loop=False),
        route(5,"Anello non chiuso",loop=False),
        route(6,"Via Ferrata Rundweg",loop=True,activity="ferrata"),
        route(7,"Alta Via delle Dolomiti 1",loop=True),
        route(8,"Sentiero 613",loop=False),
        route(9,"Giro troppo lungo",loop=True,length=40000),
        route(10,"Sentiero 99",loop=True),
    ]


def build_files(base, rows=None):
    rows = rows if rows is not None else fixture()
    shard = base / "routes-tiles/it_46_12_000.json"
    shard.parent.mkdir(parents=True,exist_ok=True)
    shard.write_text(json.dumps({"routes":rows}),encoding="utf-8")
    lookup={x["slug"]:"it_46_12" for x in rows}
    return {
        "version":1,"routeCount":len(rows),"lookup":lookup,
        "tiles":[{"id":"it_46_12","count":len(rows),
                  "files":["routes-tiles/it_46_12_000.json"]}],
    }


class DayHikeDiscoveryTests(unittest.TestCase):
    def test_candidates_are_never_verifiable_day_hikes_or_graph_links(self):
        with tempfile.TemporaryDirectory() as td:
            doc=build_index(build_files(Path(td)),Path(td))
        self.assertEqual(doc["releaseChannel"],CHANNEL)
        self.assertTrue(doc["sourceIndexPublic"])
        self.assertFalse(doc["isCanonicalItineraryCatalogue"])
        self.assertFalse(doc["routeCatalogueModified"])
        self.assertFalse(doc["quality"]["physicalConnectivityVerified"])
        self.assertEqual(doc["counts"]["newCanonicalItineraries"],0)
        self.assertEqual(doc["counts"]["sourceRouteRows"],10)
        self.assertEqual(doc["counts"]["dayHikeCandidatesNotVerified"],4)
        kinds={x["candidateTier"] for x in doc["records"]}
        self.assertEqual(kinds,{
            "named_circuit_geometry_candidate",
            "closed_polyline_geometry_candidate",
            "named_walk_geometry_candidate",
        })
        a=next(x for x in doc["records"] if x["sourceRouteSlug"]=="osm-hiking-1")
        self.assertFalse(a["quality"]["isOfficialItinerary"])
        self.assertFalse(a["quality"]["isVerifiedDayHike"])
        self.assertFalse(a["quality"]["routingAllowed"])
        self.assertFalse(a["quality"]["durationVerified"])
        self.assertFalse(a["shape"]["sourceOSMNodeContinuityVerified"])
        self.assertFalse(a["shape"]["walkableLoopVerified"])
        self.assertEqual(a["existingRoute"]["tileShard"],
                         "routes-tiles/it_46_12_000.json")
        self.assertFalse(a["existingRoute"]["newCanonicalUrlCreated"])
        self.assertEqual(a["terrainElevation"]["gainM"],200)
        self.assertEqual(a["terrainElevation"]["method"],"derived")
        self.assertEqual(a["poiProximityCandidates"][0]["relation"],
                         "near_candidate_only")
        self.assertEqual(len(a["poiProximityCandidates"]),1)
        b=next(x for x in doc["records"] if x["sourceRouteSlug"]=="osm-hiking-2")
        self.assertNotIn("terrainElevation",b)
        self.assertEqual(doc["counts"]["excluded_non_hiking"],1)
        self.assertEqual(doc["counts"]["excluded_long_distance"],1)
        self.assertEqual(doc["counts"]["hold_named_circuit_not_closed_in_geometry"],1)
        self.assertEqual(doc["counts"]["hold_geometry_or_length"],1)

    def test_bad_route_identity_and_loop_disagreement_stay_held(self):
        x=route(11,"Rundweg Cortina",loop=True)
        x["sourceUrl"]="https://example.com/relation/11"
        self.assertEqual(classify(x)[0],"hold_identity")
        x=route(12,"Rundweg Cortina",loop=False)
        x["loop"]=True
        self.assertEqual(classify(x)[0],"hold_legacy_loop_disagreement")
        x=route(13,"Sentiero 613",loop=False)
        self.assertEqual(classify(x)[0],"not_day_specific")

    def test_strict_existing_source_manifest_and_idempotent_output(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            manifest=build_files(root)
            result=build_index(manifest,root)
            out=root/"atlas/day-hike-candidates.json"
            self.assertTrue(write_if_changed(out,result))
            original=out.read_bytes()
            self.assertFalse(write_if_changed(out,result))
            self.assertEqual(original,out.read_bytes())
            bad=copy.deepcopy(manifest)
            bad["routeCount"]=999
            with self.assertRaisesRegex(ValueError,"routeCount"):
                build_index(bad,root)
            bad=copy.deepcopy(manifest)
            bad["lookup"]["osm-hiking-1"]="it_46_13"
            with self.assertRaisesRegex(ValueError,"lookup"):
                build_index(bad,root)
            bad=copy.deepcopy(manifest)
            bad["tiles"][0]["files"][0]="../../outside.json"
            with self.assertRaisesRegex(ValueError,"shard path"):
                build_index(bad,root)
            bad=copy.deepcopy(manifest)
            bad["tiles"][0]["count"]=999
            with self.assertRaisesRegex(ValueError,"count mismatch"):
                build_index(bad,root)
            rows=fixture()+[fixture()[0]]
            dup_manifest=build_files(root,rows)
            with self.assertRaisesRegex(ValueError,"Duplicate OSM route"):
                build_index(dup_manifest,root)


if __name__=="__main__":
    unittest.main()
