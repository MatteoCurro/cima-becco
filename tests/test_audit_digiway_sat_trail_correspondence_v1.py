"""Explicit SAT+geometry matches in DIGIWAY FC2: strict G0, never same_as."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from pilot_digiway_official_wfs_v1 import to_mercator
from audit_digiway_sat_trail_correspondence_v1 import (
    audit_sat_digiway, CHANNEL,
)

ZIP=b"SAT original ZIP source fixture"
COORDS=[[11.722,46.432],[11.726,46.435],[11.731,46.44],[11.737,46.445]]
BBOX=[11.72,46.43,11.78,46.48]


def fixture():
    sat={
        "releaseChannel":"SAT_TRAILS_TYPED_SOURCE_G0_V1",
        "isPublished":False,
        "sourceArchiveSha256":sha256(ZIP).hexdigest(),
        "quality":{"osmCrosswalkVerified":False},
        "records":[{
            "sourceIds":{"satTrailNumberReported":"E613"},
            "sourceRecordFingerprint":"c"*64,
            "originalDifficulty":{"value":"EE"},
            "quality":{"requiresReview":False},
            "geo":{"geometry":{"type":"LineString","coordinates":COORDS}},
        }],
    }
    features=[]
    for stamp in ("2025-11-21 00:00:00","2026-06-04 00:00:00"):
        features.append({
            "type":"Feature","properties":{
                "PATH_CODE":"E613", "DIFFCLASS_I":"EE - Escursionisti Esperti (CAI)",
                "RESPORGPATH_I":"SAT", "RESPORGGIS_I":"PAT",
                "TYPE_CODE":"013", "DATA_STATUS":stamp,
            },
            "geometry":{"type":"LineString",
                        "coordinates":[to_mercator(pt) for pt in COORDS]},
        })
    raw=json.dumps({"type":"FeatureCollection",
                    "crs":{"type":"name","properties":{
                        "name":"urn:ogc:def:crs:EPSG::3857"}},
                    "features":features},separators=(",",":")).encode()
    dw={
        "releaseChannel":"DIGIWAY_OFFICIAL_WFS_FC1_FC2_G0_V1",
        "isPublished":False,"bbox":BBOX,
        "quality":{"publicationAllowed":False,"routingAllowed":False},
        "sourceSample":{"FC2":{
            "wfsTypeName":"FC2_latest","sourceGeometryCrs":"EPSG:3857",
            "sourceFeatures":len(features),
            "originalResponseSha256":sha256(raw).hexdigest(),
            "sourceUrl":"https://mapserver-wfs-digiway-prod.movinglayers.eu/mapserver",
            "sampleAtQueryLimitPotentiallyTruncated":True,
        }},
    }
    return sat,ZIP,dw,raw


class DigiwaySATSourceEvidenceTests(unittest.TestCase):
    def test_exact_code_and_matching_source_geometry_remain_g0(self):
        result=audit_sat_digiway(*fixture())
        self.assertEqual(result["releaseChannel"],CHANNEL)
        self.assertEqual(result["counts"]["satCodeCandidateGroups"],1)
        self.assertEqual(result["counts"]["codedSourceRowsAcceptedForGeometryReview"],2)
        self.assertEqual(result["counts"]["codeGroupsWithAllGeometriesConsistent"],1)
        self.assertEqual(result["counts"]["verifiedCanonicalCrosswalks"],0)
        self.assertFalse(result["isPublished"])
        self.assertFalse(result["quality"]["crosswalkVerified"])
        self.assertFalse(result["quality"]["safetyVerified"])
        self.assertFalse(result["quality"]["routingAllowed"])
        self.assertFalse(result["quality"]["publicationAllowed"])
        self.assertFalse(result["quality"]["ferrataSubtypeVerified"])

    def test_identical_shapes_different_data_status_not_deduplicated(self):
        result=audit_sat_digiway(*fixture())
        row=result["candidateGroups"][0]
        self.assertEqual(row["satTrailNumber"],"E613")
        self.assertEqual(row["digiwaySampleFeatureCount"],2)
        self.assertEqual(row["digiwayUniqueOriginalGeometryCount"],1)
        self.assertEqual(row["digiwayRepeatedIdenticalGeometrySourceRows"],1)
        self.assertEqual(row["sourceDataStatusValuesNotInterpretedAsSafety"],[
            "2025-11-21 00:00:00","2026-06-04 00:00:00"])
        self.assertEqual(row["reviewStatus"],"all_geometries_consistent_review")
        self.assertFalse(row["quality"]["duplicatedSourceVersionsResolved"])
        self.assertTrue(row["timestampsAreLastUploadOrUpdateNotUniqueVersionIDs"])
        self.assertEqual(row["sourceUploadOrUpdateDatetimeValuesOriginal"],
                         row["sourceDataStatusValuesNotInterpretedAsSafety"])
        self.assertTrue(all(x["sourceTimestampIsAccessStatus"] is False
                            and x["sourceTimestampIdentifiesUniqueGeometryVersion"] is False
                            and x["sourceTimestampSemantics"] ==
                            "last_source_upload_or_update_datetime"
                            for x in row["digiwayEvidence"]))
        self.assertEqual(result["source"]["officialManualDate"], "2026-05-12")
        self.assertEqual(result["source"]["fc2SegmentationDocumentedAs"], "based_on_FC1_structure")
        self.assertFalse(result["quality"]["dataStatusProvesUniqueSourceVersion"])
        self.assertFalse(row["quality"]["sourceFeatureStableIdentityVerified"])
        self.assertTrue(all(x["geometryEvidence"]["osmWithin40mFraction"]==1
                            for x in row["digiwayEvidence"]))

    def test_source_hashes_mandatory_for_both_original_datasets(self):
        args=list(fixture())
        with self.assertRaisesRegex(ValueError,"SAT original"):
            audit_sat_digiway(args[0],b"wrong",args[2],args[3])
        args=list(fixture())
        with self.assertRaisesRegex(ValueError,"DIGIWAY source SHA"):
            audit_sat_digiway(*args[:3],args[3]+b" ")

    def test_hard_fail_without_original_crs(self):
        args=list(fixture())
        args[2]["sourceSample"]["FC2"]["sourceGeometryCrs"]="EPSG:4326"
        with self.assertRaisesRegex(ValueError,"EPSG3857"):
            audit_sat_digiway(*args)

    def test_rejects_ambiguous_sat_number_instead_of_making_two_pages(self):
        args=list(fixture())
        args[0]["records"].append(deepcopy(args[0]["records"][0]))
        result=audit_sat_digiway(*args)
        self.assertEqual(result["counts"]["satCodeCandidateGroups"],0)
        self.assertEqual(result["counts"]["fc2RowsHeldByReason"]["sat_missing_ambiguous_or_qa_held"],2)

    def test_missing_path_code_is_not_filled_by_proximity(self):
        sat,orig,meta,raw=fixture()
        obj=json.loads(raw)
        obj["features"][0]["properties"]["PATH_CODE"]=None
        obj["features"][1]["properties"]["PATH_CODE"]=None
        raw=json.dumps(obj,separators=(",",":")).encode()
        meta["sourceSample"]["FC2"]["originalResponseSha256"]=sha256(raw).hexdigest()
        result=audit_sat_digiway(sat,orig,meta,raw)
        self.assertEqual(result["counts"]["satCodeCandidateGroups"],0)
        self.assertEqual(result["counts"]["fc2RowsHeldByReason"]["fc2_missing_explicit_sat_path_code"],2)

    def test_spatially_different_geometry_reported_as_conflict(self):
        sat,orig,meta,raw=fixture()
        data=json.loads(raw)
        different=[to_mercator(p) for p in [
            [11.761,46.460],[11.763,46.462],[11.765,46.464],
        ]]
        for row in data["features"]:
            row["geometry"]["coordinates"]=different
        raw=json.dumps(data,separators=(",",":")).encode()
        meta["sourceSample"]["FC2"]["originalResponseSha256"]=sha256(raw).hexdigest()
        result=audit_sat_digiway(sat,orig,meta,raw)
        self.assertEqual(result["counts"]["satCodeCandidateGroups"],1)
        self.assertEqual(result["counts"]["codeGroupsWithAllGeometriesConsistent"],0)
        self.assertEqual(result["candidateGroups"][0]["reviewStatus"],
                         "one_or_more_geometry_conflicts_review")

    def test_unsupported_origin_or_type_does_not_claim_sat_identity(self):
        for field,value in (("RESPORGPATH_I","ALTRO"),("RESPORGGIS_I","XYZ"),
                            ("TYPE_CODE","014")):
            sat,orig,meta,raw=fixture()
            payload=json.loads(raw)
            for item in payload["features"]:
                item["properties"][field]=value
            raw=json.dumps(payload,separators=(",",":")).encode()
            meta["sourceSample"]["FC2"]["originalResponseSha256"]=sha256(raw).hexdigest()
            result=audit_sat_digiway(sat,orig,meta,raw)
            self.assertEqual(result["counts"]["satCodeCandidateGroups"],0)
            self.assertEqual(sum(result["counts"]["fc2RowsHeldByReason"].values()),2)


if __name__=="__main__":
    unittest.main()
