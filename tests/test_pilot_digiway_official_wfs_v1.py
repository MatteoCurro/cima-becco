"""DIGIWAY WFS official FC1/FC2 schema pilot: source-only G0 contract."""
from hashlib import sha256
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from pilot_digiway_official_wfs_v1 import (
    capability_layers, validate_bbox, validate_collection, points_of_geometry,
    audit_layer, build_audit, source_layer_crs, to_mercator, from_mercator,
    bbox_in_source_crs, xml_root, CHANNEL, BBOX,
)

CAPS = b'''<?xml version="1.0"?>
<WFS_Capabilities xmlns="http://www.opengis.net/wfs" version="1.0.0">
<FeatureTypeList>
<FeatureType><Name>FC1</Name><Title>Physical network</Title></FeatureType>
<FeatureType><Name>FC2</Name><Title>Hiking routes</Title></FeatureType>
<FeatureType><Name>other_layer</Name></FeatureType>
</FeatureTypeList></WFS_Capabilities>'''


def collection(ids=("one",), tags=None):
    return {"type": "FeatureCollection", "features": [
        {"type":"Feature", "id":id, "properties":dict(tags) if tags is not None else {
            "route_ref": "E630", "technical_grade": "EEA-D", "source": "Trentino"},
         "geometry":{"type":"LineString","coordinates":[
             [11.722,46.432],[11.726,46.434],[11.733,46.439]
         ]}} for id in ids
    ]}


class DigiwayOfficialSourceTests(unittest.TestCase):
    def test_uses_advertised_fc1_and_fc2_not_guessed_source(self):
        layers, allnames = capability_layers(CAPS)
        self.assertEqual(layers, {"FC1":"FC1","FC2":"FC2"})
        self.assertEqual(len(allnames),3)

    def test_supports_real_wfs_namespace_names(self):
        altered=CAPS.replace(b"<Name>FC1</Name>",b"<Name>dig:FC1_segment</Name>").replace(
            b"<Name>FC2</Name>",b"<Name>dig:FC2_routes</Name>")
        mapping, allnames=capability_layers(altered)
        self.assertEqual(mapping, {"FC1":"dig:FC1_segment","FC2":"dig:FC2_routes"})

    def test_prefers_real_wfs_fc1_latest_fc2_latest_over_optimized_variants(self):
        names = CAPS.replace(
            b"<Name>FC1</Name>",
            b"<Name>FC1_latest</Name></FeatureType><FeatureType><Name>FC1_optimized</Name>"
        ).replace(
            b"<Name>FC2</Name>",
            b"<Name>FC2_latest</Name></FeatureType><FeatureType><Name>FC2_optimized</Name>"
        )
        mapping, source_layers = capability_layers(names)
        self.assertEqual(mapping, {"FC1":"FC1_latest","FC2":"FC2_latest"})
        self.assertIn("FC1_optimized", source_layers)
        self.assertIn("FC2_optimized", source_layers)

    def test_requires_two_unique_types_and_rejects_fake_capabilities(self):
        with self.assertRaisesRegex(ValueError,"FC2"):
            capability_layers(CAPS.replace(b"<Name>FC2</Name>",b"<Name>FC3</Name>"))
        with self.assertRaisesRegex(ValueError,"WFS"):
            capability_layers(b"<html><body>login</body></html>")

    def test_rejects_xml_doctype(self):
        with self.assertRaisesRegex(ValueError,"Untrusted"):
            xml_root(b'<!DOCTYPE foo [ <!ENTITY xx SYSTEM "file:///etc/passwd"> ]><foo/>')

    def test_source_native_webmercator_is_from_capabilities_not_guess(self):
        caps = CAPS.replace(b"<Title>Physical network</Title>", b"<SRS>EPSG:3857</SRS>").replace(
            b"<Title>Hiking routes</Title>", b"<SRS>EPSG:3857</SRS>")
        names,_ = capability_layers(caps)
        self.assertEqual(source_layer_crs(caps,names),
                         {"FC1":"EPSG:3857","FC2":"EPSG:3857"})
        projected = bbox_in_source_crs(BBOX,"EPSG:3857")
        self.assertTrue(projected[0]>1_000_000)
        self.assertTrue(projected[1]>5_000_000)
        self.assertAlmostEqual(from_mercator(projected[:2])[0],BBOX[0],places=5)
        self.assertAlmostEqual(from_mercator(projected[:2])[1],BBOX[1],places=5)

    def test_real_epsg3857_geojson_requires_correct_crs_and_a_vertex_in_bbox(self):
        payload=collection()
        orig=payload["features"][0]["geometry"]["coordinates"]
        payload["features"][0]["geometry"]["coordinates"]=[to_mercator(p) for p in orig]
        validate_collection(payload,BBOX,80,"EPSG:3857")
        with self.assertRaisesRegex(ValueError,"EPSG4326"):
            validate_collection(payload,BBOX,80,"EPSG:4326")
        payload["features"][0]["geometry"]["coordinates"]=[to_mercator([11.9,46.7]),
                                                               to_mercator([11.91,46.71])]
        with self.assertRaisesRegex(ValueError,"bbox"):
            validate_collection(payload,BBOX,80,"EPSG:3857")

    def test_zero_feature_lookups_cannot_claim_a_successful_g0_source_pilot(self):
        payload=collection(())
        raw=json.dumps(payload).encode()
        data={k:(raw,payload,"https://example.invalid") for k in ("FC1","FC2")}
        with self.assertRaisesRegex(ValueError,"empty"):
            build_audit(CAPS,"https://example.invalid",{"FC1":"FC1","FC2":"FC2"},
                        ["FC1","FC2"],data,BBOX,[])

    def test_geometries_preserve_source_and_reject_invalid_coordinates(self):
        valid=collection()
        validate_collection(valid,BBOX,80)
        self.assertEqual(len(points_of_geometry(valid["features"][0]["geometry"])),3)
        valid["features"][0]["geometry"]["coordinates"][0][0]=9999
        with self.assertRaisesRegex(ValueError,"EPSG4326"):
            validate_collection(valid,BBOX,80)

    def test_requires_samples_really_in_bbox_and_bounded(self):
        bad=collection()
        bad["features"][0]["geometry"]["coordinates"]=[
            [11.8,46.6],[11.81,46.61]
        ]
        with self.assertRaisesRegex(ValueError,"bbox"):
            validate_collection(bad,BBOX,80)
        with self.assertRaisesRegex(ValueError,"pagination"):
            validate_collection(collection(("1","2")),BBOX,1)
        validate_collection(collection(()),BBOX,80)

    def test_fails_closed_if_bbox_too_wide(self):
        validate_bbox(BBOX)
        with self.assertRaisesRegex(ValueError,"too wide"):
            validate_bbox([10.2,45.8,12.1,46.4])

    def test_audit_preserves_all_original_attributes_without_canonical_promotion(self):
        payload=collection()
        raw=json.dumps(payload).encode()
        layers={"FC1":(raw,payload,"https://example.invalid/fc1"),
                "FC2":(raw,payload,"https://example.invalid/fc2")}
        result=build_audit(CAPS,"https://example.invalid/wfs",{"FC1":"FC1","FC2":"FC2"},
                           ["FC1","FC2"],layers,BBOX,[])
        self.assertEqual(result["releaseChannel"],CHANNEL)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["seoIndexable"])
        self.assertFalse(result["quality"]["routingAllowed"])
        self.assertFalse(result["quality"]["publicationAllowed"])
        self.assertFalse(result["quality"]["ferrataSubtypeValidated"])
        self.assertFalse(result["quality"]["canonicalEntitiesCreated"])
        self.assertNotEqual(result["classes"]["FC1"],result["classes"]["FC2"])
        self.assertEqual(result["sourceSample"]["FC1"]["originalResponseSha256"],sha256(raw).hexdigest())
        self.assertEqual(result["sourceSample"]["FC1"]["attributePresence"],
                         {"route_ref":1, "source":1,"technical_grade":1})
        self.assertFalse(result["sourceSample"]["FC2"]["officialSATCodeCrosswalkVerified"])

    def test_real_dataset_sparse_path_codes_are_not_inferred_or_merged(self):
        payload=collection(("a","b","c"),tags={
            "PATH_CODE":"E613","TYPE_CODE":"013","TYPE_I":"Percorso escursionistico",
            "DATA_STATUS":"2026-06-04 00:00:00","TRAILCLOSURE_DESCRIPTION":None,
        })
        payload["features"][1]["properties"]["PATH_CODE"]=None
        raw=json.dumps(payload).encode()
        audit=audit_layer(payload,raw,"FC2_latest","https://example.invalid",BBOX,"EPSG:4326")
        self.assertEqual(audit["sourceFeatures"],3)
        self.assertEqual(audit["attributePresence"]["PATH_CODE"],3)
        self.assertEqual(audit["nonEmptyAttributeCounts"]["PATH_CODE"],2)
        self.assertEqual(audit["selectedOriginalValueDistribution"]["PATH_CODE"],{"E613":2})
        self.assertEqual(audit["nonEmptyAttributeCounts"].get("TRAILCLOSURE_DESCRIPTION",0),0)
        self.assertEqual(audit["sourceFeaturesWithoutExplicitId"],0)
        self.assertFalse(audit["sampleAtQueryLimitPotentiallyTruncated"])
        self.assertFalse(audit["officialFerrataSubtypeVerified"])
        self.assertFalse(audit["officialSATCodeCrosswalkVerified"])
        self.assertEqual(audit["dataStatusFieldDocumentedAs"],
                         "last_source_upload_or_update_datetime")
        self.assertFalse(audit["dataStatusIndicatesCurrentTraversability"])
        self.assertTrue(audit["fc2SegmentedOnFc1Structure"])
        self.assertEqual(audit["sourceManualDate"], "2026-05-12")

    def test_never_infers_ferrata_from_eea_or_sat_ref(self):
        payload=collection(tags={"technical_grade":"EEA-D","ref":"O305A",
                                 "safety_status":"open"})
        audit=audit_layer(payload,json.dumps(payload).encode(),"FC2","https://example.invalid",BBOX,"EPSG:4326")
        self.assertFalse(audit["officialFerrataSubtypeVerified"])
        self.assertFalse(audit["routeNetworkTopologyVerified"])
        self.assertFalse(audit["sourceFeatureIdentifiersStableVerified"])
        self.assertEqual(audit["potentialRelevantFieldsToVerify"]["safety_status"],1)


if __name__=="__main__":
    unittest.main()
