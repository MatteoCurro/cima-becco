"""VieFerrate source-linked 30 map references: historic documentary points only."""
import json
import sys
from pathlib import Path
import unittest
from copy import deepcopy
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import stage_vieferrate_30_source_map_references_g0_v1 as m

def data():
    old=json.loads((ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json").read_text())
    rows=[]
    for i,r in enumerate(old["records"]):
        point={"lat":46.123456,"lng":11.7891011,
               "role":"unclassified_source_linked_map_point_not_technical_entry",
               "sameAsOSMVerified":False,"routingAllowed":False} if i<30 else None
        link={
            "sourceMapUrl":"https://www.google.it/maps/place/X/data=!3d46.123456!4d11.7891011",
            "sourceMapCoordinate":{"lat":46.123456,"lng":11.7891011},
        } if point else None
        rows.append({
          "sourceId":r["sourceId"],"sourceUrl":r["sourceUrl"],
          "sourceNameOriginal":r["sourceNameOriginal"],
          "qualityGate":"G0","sameAsOSMVerified":False,
          "physicalFerrataGeolocationVerified":False,"routingAllowed":False,
          "mapEvidence":{"soleSourceMapPointForReview":point,
                        "sourceMapLinks":[link] if link else []}
        })
    source={"releaseChannel":m.CHANNEL,"qualityGate":"G0","isPublished":False,
            "newG1":0,"newG2":0,"records":rows}
    return source,old

class G0MapReferenceTests(unittest.TestCase):
    def test_30_author_map_refs_are_separate_from_249_source_documents(self):
        source,old=data()
        result=m.build(source,old)
        self.assertEqual(result["sourceDocumentCount"],249)
        self.assertEqual(len(result["features"]),30)
        self.assertTrue(all(x["properties"]["geoRole"]==
                        "author_map_point_unclassified_NOT_technical_entry_or_parking"
                        for x in result["features"]))
        self.assertTrue(all(not x["properties"]["samePhysicalFerrataVerified"] and
                        not x["properties"]["routingAllowed"] for x in result["features"]))
        self.assertEqual(result["features"][0]["geometry"]["coordinates"],[11.7891011,46.123456])
    def test_invalid_source_role_and_sameas_fail(self):
        source,old=data()
        source["records"][0]["mapEvidence"]["soleSourceMapPointForReview"]["role"]="attacco"
        with self.assertRaisesRegex(ValueError,"technical entry"):
            m.build(source,old)
        source,old=data()
        source["records"][0]["physicalFerrataGeolocationVerified"]=True
        with self.assertRaisesRegex(ValueError,"promoted"):
            m.build(source,old)
    def test_wrong_source_map_pin_count_fails_closed(self):
        source,old=data()
        source["records"][29]["mapEvidence"]["soleSourceMapPointForReview"]=None
        with self.assertRaisesRegex(ValueError,"baseline changed"):
            m.build(source,old)
    def test_wrong_source_url_and_identity_mismatch(self):
        source,old=data()
        source["records"][0]["sourceUrl"]="https://different.example"
        with self.assertRaisesRegex(ValueError,"identity mismatch"):
            m.build(source,old)
    def test_missing_or_duplicate_article_census_fails_closed(self):
        source,old=data()
        source["records"].pop()
        with self.assertRaisesRegex(ValueError,"249 documentary"):
            m.build(source,old)
if __name__=="__main__":
    unittest.main()
