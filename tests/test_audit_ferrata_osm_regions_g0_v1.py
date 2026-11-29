"""Regional G0 source physical OSM way discovery: no auto ferrata identity."""
import json
from pathlib import Path
import sys
import unittest
from copy import deepcopy

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from audit_ferrata_osm_regions_g0_v1 import (
    REGIONS, CHANNEL, WAY_CHANNEL,
    validate_official, regional_discovery, _line_distance_to_point_m,
)


def official():
    return json.loads((ROOT/"public/data/atlas/ferrata-dossiers-v1.json").read_text(encoding="utf-8"))


def way(way_id="100", lat=46.51, lng=11.76, tags=None):
    tags=tags or {"highway":"via_ferrata","via_ferrata_scale":"2+"}
    return {
        "id":"osm:way/"+way_id,
        "evidence":"explicit_osm_way",
        "qualityGate":"G0",
        "sourceIds":{"osmWay":"way/"+way_id},
        "sourceUrl":"https://www.openstreetmap.org/way/"+way_id,
        "sourceUpdatedAt":"2026-07-01T00:00:00Z",
        "nameFromSource":"Via ferrata Magico Alverman",
        "technicalScaleOriginal":{"value":"2+","unit":"original"},
        "geometry":{"type":"LineString","coordinates":[[lng,lat],[lng+.001,lat+.001]]},
        "osmNodeIds":["10001","10002"],
        "lengthDerivedM":150.0,
        "originalSourceTags":tags,
    }


def source(region="val_gardena", rows=None):
    rows=[way()] if rows is None else rows
    return {
        "releaseChannel":WAY_CHANNEL,
        "qualityGate":"G0",
        "bbox":list(REGIONS[region]),
        "isPublished":False,
        "sourceSnapshotSha256":"sha256-"+region,
        "capturedAtUtc":"2026-11-29T05:00:00+00:00",
        "counts":{
            "sourceObjects":len(rows),
            "physicalFerrataCandidateSegments":len(rows),
            "ferrataItineraryCandidateRelations":0,
        },
        "segments":rows,
    }


class RegionalFerrataPhysicalDiscoveryTests(unittest.TestCase):
    def test_bboxes_cover_all_17_verified_tour_references(self):
        data=official()
        entities=validate_official(data)
        self.assertEqual(len(entities),17)
        for entry in entities:
            p=entry["geo"]["point"]
            self.assertTrue(any(s<=p["lat"]<=n and w<=p["lng"]<=e
                                for s,w,n,e in REGIONS.values()))
        self.assertEqual(set(REGIONS),{"val_gardena","alto_garda_nord","alto_garda_sud"})

    def test_explicit_osm_way_near_official_source_is_hint_only(self):
        report=regional_discovery(official(),{"val_gardena":source()})
        self.assertEqual(report["releaseChannel"],CHANNEL)
        self.assertEqual(report["counts"]["officialG2Dossiers"],17)
        self.assertEqual(report["counts"]["regionsWithValidSource"],1)
        self.assertEqual(report["counts"]["explicitPhysicalWayIds"],1)
        self.assertGreaterEqual(report["counts"]["reviewOnlyGeographicProximityPairs"],1)
        self.assertFalse(report["isRouteGraph"])
        self.assertFalse(report["isPublished"])
        self.assertFalse(report["seoIndexable"])
        self.assertEqual(report["newG1IdentityCrosswalks"],0)
        self.assertEqual(report["newG2Dossiers"],0)
        self.assertEqual(report["newG3Routes"],0)
        entry=report["explicitWaysG0"][0]
        self.assertFalse(entry["isWholeFerrata"])
        self.assertFalse(entry["technicalEntranceVerified"])
        self.assertFalse(entry["officialIdentityCrosswalkVerified"])
        self.assertFalse(entry["sourceProviderGPXCompared"])
        for candidate in report["reviewOnlyOfficialWayProximity"]:
            self.assertFalse(candidate["samePhysicalFerrataVerified"])
            self.assertFalse(candidate["routeContinuityVerified"])
            self.assertFalse(candidate["routingAllowed"])
            self.assertTrue(candidate["sourcePointIsNotTechnicalEntrance"])

    def test_false_ferrata_from_name_only_is_not_stored(self):
        fake=way("101",tags={"highway":"path","name":"Via ferrata famosa"})
        fake["evidence"]="name_only"
        report=regional_discovery(official(),{"val_gardena":source(rows=[fake])})
        self.assertEqual(report["explicitWaysG0"],[])
        self.assertEqual(report["counts"]["explicitPhysicalWayIds"],0)
        self.assertEqual(report["counts"]["reviewOnlyGeographicProximityPairs"],0)

    def test_forged_explicit_tag_or_way_url_is_rejected(self):
        f=way("101",tags={"highway":"path","name":"Via ferrata famosa"})
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":source(rows=[f])})
        f=way("101")
        f["sourceUrl"]="https://evil.example/way/101"
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":source(rows=[f])})
        f=way("101")
        f["osmNodeIds"]=[]
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":source(rows=[f])})

    def test_nearby_points_are_not_attacks_or_route_edges(self):
        point=official()["entities"][0]["geo"]["point"]
        nearest=_line_distance_to_point_m(point,{
            "type":"LineString","coordinates":[[point["lng"]+.001,point["lat"]+.001],
                                             [point["lng"]+.002,point["lat"]+.002]]
        })
        self.assertGreater(nearest,0)
        self.assertLess(nearest,500)
        self.assertFalse(regional_discovery(official(),{})["routingAllowed"])

    def test_no_unbounded_geometry_or_wrong_coordinate_dimensions(self):
        point=official()["entities"][0]["geo"]["point"]
        for geom in (
            {"type":"Point","coordinates":[[11.7,46.5],[11.71,46.51]]},
            {"type":"LineString","coordinates":[[11.7,46.5]]},
            {"type":"LineString","coordinates":[[0,46.5],[0.1,46.51]]},
            {"type":"LineString","coordinates":[[float("nan"),46.5],[11.7,46.51]]},
        ):
            with self.assertRaises(ValueError):
                _line_distance_to_point_m(point,geom)

    def test_source_region_mismatch_or_publishing_rejected(self):
        original=source()
        original["bbox"]=list(REGIONS["alto_garda_nord"])
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":original})
        original=source()
        original["isPublished"]=True
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":original})
        original=source()
        original["releaseChannel"]="UNSAFE"
        with self.assertRaises(ValueError):
            regional_discovery(official(),{"val_gardena":original})

    def test_duplicate_source_way_across_bboxes_is_dedup_not_two_ferratas(self):
        p=way(way_id="900",lat=45.955,lng=10.91)
        p["nameFromSource"]="Via ferrata di confine"
        north=source("alto_garda_nord",[p])
        south=source("alto_garda_sud",[deepcopy(p)])
        result=regional_discovery(official(),{
            "alto_garda_nord":north,
            "alto_garda_sud":south,
        })
        self.assertEqual(result["counts"]["explicitPhysicalWayIds"],1)
        evidence=result["explicitWaysG0"][0]
        self.assertEqual(set(evidence["observedRegions"]),
                         {"alto_garda_nord","alto_garda_sud"})
        self.assertEqual(len(evidence["sourceAreaSnapshotSha256"]),2)
        self.assertFalse(evidence["routingAllowed"])

    def test_drift_on_same_osm_way_rejected(self):
        p=way(way_id="900",lat=45.955,lng=10.91)
        mismatch=deepcopy(p)
        mismatch["geometry"]["coordinates"][1][0]+=.005
        with self.assertRaises(ValueError):
            regional_discovery(official(),{
                "alto_garda_nord":source("alto_garda_nord",[p]),
                "alto_garda_sud":source("alto_garda_sud",[mismatch]),
            })

    def test_missing_or_moved_official_source_point_blocks_crosswalk(self):
        doc=official()
        doc["entities"][0]["geo"]["point"]["lat"]=0
        with self.assertRaises(ValueError):validate_official(doc)
        doc=official()
        doc["entities"][0]["geo"]["point"]["role"]="technical_ferrata_entrance"
        with self.assertRaises(ValueError):validate_official(doc)
        doc=official()
        doc["entities"][0]["quality"]["routingAllowed"]=True
        with self.assertRaises(ValueError):validate_official(doc)

    def test_source_errors_preserved_not_inferred_as_absent_ferrata(self):
        report=regional_discovery(official(),{"val_gardena":source()},
            errors=[{"region":"alto_garda_nord","errorType":"TimeoutError","sourceValidated":False}])
        self.assertEqual(report["counts"]["regionsWithValidSource"],1)
        self.assertEqual(report["counts"]["sourceErrors"],1)
        self.assertEqual(report["counts"]["newG1IdentityCrosswalks"] if "newG1IdentityCrosswalks" in report["counts"] else report["newG1IdentityCrosswalks"],0)


if __name__=="__main__":
    unittest.main()
