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
    collapse_source_way_spans,
)


def official():
    return json.loads((ROOT/"public/data/atlas/ferrata-dossiers-v1.json").read_text(encoding="utf-8"))


def way(way_id="100", lat=46.51, lng=11.76, tags=None):
    tags=tags or {"highway":"via_ferrata","via_ferrata_scale":"2+"}
    return {
        "id":"osm:way/"+way_id+":span/0-1",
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

    def test_original_osm_way_remains_identical_despite_different_graph_splits(self):
        parent=way("900",lat=45.955,lng=10.91)
        parent["id"]="osm:way/900:span/0-2"
        parent["osmNodeIds"]=["10001","10002","10003"]
        parent["geometry"]["coordinates"]=[[10.91,45.955],[10.911,45.956],[10.912,45.957]]
        first=deepcopy(parent)
        first["id"]="osm:way/900:span/0-1"
        first["osmNodeIds"]=["10001","10002"]
        first["geometry"]["coordinates"]=[[10.91,45.955],[10.911,45.956]]
        second=deepcopy(parent)
        second["id"]="osm:way/900:span/1-2"
        second["osmNodeIds"]=["10002","10003"]
        second["geometry"]["coordinates"]=[[10.911,45.956],[10.912,45.957]]
        reconstructed=collapse_source_way_spans([first,second])
        self.assertEqual(len(reconstructed),1)
        self.assertEqual(reconstructed[0]["osmNodeIds"],parent["osmNodeIds"])
        self.assertEqual(reconstructed[0]["geometry"],parent["geometry"])
        a=regional_discovery(official(),{
            "alto_garda_nord":source("alto_garda_nord",[parent]),
            "alto_garda_sud":source("alto_garda_sud",[first,second]),
        })
        self.assertEqual(a["counts"]["explicitPhysicalWayIds"],1)
        self.assertEqual(a["explicitWaysG0"][0]["sourceGraphSpanCount"],3)
        self.assertEqual(len(a["explicitWaysG0"][0]["sourceAreaSnapshotSha256"]),2)

    def test_reconstruction_rejects_missing_original_indices_and_wrong_osm_node(self):
        span=way("600",lat=46.51,lng=11.76)
        span["id"]="osm:way/600:span/1-2"
        with self.assertRaises(ValueError):
            collapse_source_way_spans([span])
        span["id"]="osm:way/600:span/0-1"
        span2=deepcopy(span)
        span2["id"]="osm:way/600:span/1-2"
        span2["osmNodeIds"]=["99999","10003"]
        span2["geometry"]["coordinates"]=[[11.761,46.511],[11.762,46.512]]
        with self.assertRaises(ValueError):
            collapse_source_way_spans([span,span2])
        span2["osmNodeIds"]=["10002","10003"]
        span2["id"]="osm:way/600:span/3-4"
        with self.assertRaises(ValueError):
            collapse_source_way_spans([span,span2])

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

    def test_regional_source_snapshot_ids_sha_and_nonpromotions(self):
        p=ROOT/"data/snapshots/ferrata-osm-regional-way-evidence-2026-11-29-g0.json"
        d=json.loads(p.read_text(encoding="utf-8"))
        self.assertEqual(d["qualityGate"],"G0")
        self.assertFalse(d["isPublished"])
        self.assertFalse(d["seoIndexable"])
        self.assertEqual(d["counts"]["officialG2Reviewed"],17)
        self.assertEqual(d["counts"]["regionsWithValidSource"],3)
        self.assertEqual(d["counts"]["upstreamErrors"],0)
        self.assertEqual(d["counts"]["uniquePhysicalWayIdsG0"],75)
        self.assertEqual(d["counts"]["explicitWaysFromThreeRegionsBeforeDedup"],78)
        self.assertEqual(len(d["osmWayIdsG0"]),75)
        self.assertEqual(len(set(d["osmWayIdsG0"])),75)
        self.assertEqual(len(d["priorityNameHintsG0"]),15)
        self.assertEqual(len({h["officialSlug"] for h in d["priorityNameHintsG0"]}),8)
        self.assertEqual(d["counts"]["verifiedOfficialSameAs"],0)
        self.assertEqual(d["counts"]["technicalRoutesPublished"],0)
        self.assertFalse(d["safety"]["routingAllowed"])
        self.assertEqual(set(d["originalSourceSnapshotDigests"]),set(REGIONS))
        for region,record in d["originalSourceSnapshotDigests"].items():
            self.assertEqual(len(record["sha256"]),64)
            self.assertEqual(tuple(record["bbox"]),REGIONS[region])
        official_slugs={row["slug"] for row in official()["entities"]}
        way_ids=set(d["osmWayIdsG0"])
        for row in d["priorityNameHintsG0"]:
            self.assertIn(row["officialSlug"],official_slugs)
            self.assertIn(row["osmWayId"],way_ids)
            self.assertFalse(row["officialOsmSameAsVerified"])
            self.assertFalse(row["technicalRouteVerified"])
            self.assertFalse(row["navigable"])
            self.assertGreater(row["distanceFromOfficialTourReferencePointM"],0)

    def test_source_errors_preserved_not_inferred_as_absent_ferrata(self):
        report=regional_discovery(official(),{"val_gardena":source()},
            errors=[{"region":"alto_garda_nord","errorType":"TimeoutError","sourceValidated":False}])
        self.assertEqual(report["counts"]["regionsWithValidSource"],1)
        self.assertEqual(report["counts"]["sourceErrors"],1)
        self.assertEqual(report["counts"]["newG1IdentityCrosswalks"] if "newG1IdentityCrosswalks" in report["counts"] else report["newG1IdentityCrosswalks"],0)


if __name__=="__main__":
    unittest.main()
