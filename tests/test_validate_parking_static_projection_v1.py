"""Static parking release publication requires exact source and access gates."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from validate_parking_static_projection_v1 import validate


class ParkingPublishQATests(unittest.TestCase):
    def fixture(self,root):
        src=root/"report.json"
        src.write_text(json.dumps({
            "schema":"cimabecco.osm-parking-source.g0.v1",
            "sourceSnapshot":"20261129", "sourcePbfSha256":"a"*64,
            "candidatePoints":2
        }))
        folder=root/"shards"
        folder.mkdir()
        shard="lat+184_lon+044.part-000.json"
        rows=[
            {"id":"osm:node:1","lat":46.1,"lng":11.1,
             "accessClass":"unknown","pointMethod":"mapped_node_not_entrance"},
            {"id":"osm:way:2","lat":46.1,"lng":11.1,
             "accessClass":"reported_public","pointMethod":"polygon_interior_not_entrance"},
        ]
        (folder/shard).write_text(json.dumps({
            "schema":"cimabecco.osm-parking-public-projection.g0.v1",
            "items":rows
        }))
        (folder/"manifest.json").write_text(json.dumps({
            "schema":"cimabecco.osm-parking-public-projection.g0.v1",
            "sourceOnly":True,"qualityGate":"G0","sourcePbfSha256":"a"*64,
            "sourceSnapshot":"20261129",
            "totalCandidatePoints":2,"verifiedParkingToTrailheadLinks":0,
            "cellCount":1,"shardCount":1,
            "cells":[{"cell":"lat+184_lon+044","file":shard,
                      "count":2,"sizeBytes":(folder/shard).stat().st_size}]
        }))
        return folder,src

    def test_valid_source_only_candidate_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder,src=self.fixture(Path(tmp))
            result=validate(folder,src)
            self.assertEqual(result["totalSourceG0ParkingCandidates"],2)
            self.assertEqual(result["accessTypes"]["unknown"],1)
            self.assertFalse(result["seoIndexable"])

    def test_no_private_or_duplicate_parking(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder,src=self.fixture(Path(tmp))
            p=next(folder.glob("*.part-000.json"))
            doc=json.loads(p.read_text())
            doc["items"][1]["accessClass"]="private"
            p.write_text(json.dumps(doc))
            manifest=json.loads((folder/"manifest.json").read_text())
            manifest["cells"][0]["sizeBytes"]=p.stat().st_size
            (folder/"manifest.json").write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError,"Restricted parking"):
                validate(folder,src)
            doc["items"][1]["accessClass"]="unknown"
            doc["items"][1]["id"]="osm:node:1"
            p.write_text(json.dumps(doc))
            manifest["cells"][0]["sizeBytes"]=p.stat().st_size
            (folder/"manifest.json").write_text(json.dumps(manifest))
            with self.assertRaisesRegex(ValueError,"Duplicate OSM source ID"):
                validate(folder,src)

    def test_manifest_mismatch_blocks_publish(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder,src=self.fixture(Path(tmp))
            report=json.loads(src.read_text())
            report["candidatePoints"]=100
            src.write_text(json.dumps(report))
            with self.assertRaisesRegex(ValueError,"coverage mismatch"):
                validate(folder,src)


if __name__=="__main__":
    unittest.main()
