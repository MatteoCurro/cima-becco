"""249-entry original factual VieFerrate source feed: no narration or fake ferrata."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import publish_vieferrate_factual_source_feed_g0_v2 as a

def fixture():
    old=json.loads((ROOT/"public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
                   .read_text(encoding="utf-8"))
    rows=[]
    for i,r in enumerate(old["records"]):
        facts=None if i==248 else {
          "sourceNarrativesCopied":False,
          "sourceDifficultyOriginal":"media" if i<93 else None,
          "sourceDifficultySystem":"vieferrate_historical_descriptive_italian" if i<93 else None,
          "fixedFeaturesMentionedHistorically":["chains"] if i<192 else [],
          "personalGearMentionedWithAdviceHistorically":["helmet"] if i<13 else [],
          "timeMinutesByContext":{"technical_section":60} if i<43 else {},
          "heightGainMByContext":{"technicalEquippedPartGainM":120} if i<40 else {},
          "explicitSourceCoordinates":None,
          "timeConflictCandidates":{},"heightConflict":False,
        }
        rows.append({"sourceId":r["sourceId"],"sourceUrl":r["sourceUrl"],
                     "sourceNameOriginal":r["sourceNameOriginal"],
                     "qualityGate":"G0","sameAsOSMVerified":False,"facts":facts})
    f={"releaseChannel":a.SOURCE,"qualityGate":"G0","isPublished":False,
       "newG1":0,"newG2":0,"sourceCheckedAtUtc":"2026-11-29T16:20:00Z",
       "counts":{"parsedDetails":248},"records":rows}
    return f,old

class FactualSourceFeedTest(unittest.TestCase):
    def test_all_249_retained_and_no_copied_narrative(self):
        data,original=fixture()
        result=a.build(data,original)
        self.assertEqual(len(result["records"]),249)
        self.assertEqual(result["counts"]["withFactualDetails"],248)
        self.assertEqual(result["counts"]["sourceDocuments"],249)
        self.assertEqual(result["counts"]["withHistoricalFixedEquipment"],192)
        self.assertEqual(result["counts"]["withOriginalDifficulty"],93)
        self.assertEqual(result["counts"]["withTechnicalTime"],43)
        self.assertTrue(all(not r["sameAsOSMVerified"] and not r["routingAllowed"]
                            and not r["seoIndexable"] for r in result["records"]))
        self.assertTrue(all(set(r).issubset({"sourceId","facts","qualityGate",
                  "sameAsOSMVerified","seoIndexable","routingAllowed"})
                  for r in result["records"]))
        self.assertNotIn("bodyText",str(result))
        self.assertNotIn("photos",str(result["records"]))
    def test_preserved_original_registry_requires_id_name_url(self):
        raw,old=fixture()
        raw["records"][0]["sourceNameOriginal"]="Name fabricated"
        with self.assertRaisesRegex(ValueError,"Frozen original source"):
            a.build(raw,old)
    def test_no_fabricated_grade_or_route(self):
        raw,old=fixture()
        raw["records"][0]["facts"]["sourceDifficultySystem"]="A-F"
        with self.assertRaisesRegex(ValueError,"No automatic regrading"):
            a.build(raw,old)
        raw,old=fixture()
        raw["records"][0]["facts"]["explicitSourceCoordinates"]={
           "lat":46.0,"lng":11.0,"sourcePositionVerified":True,"routingAllowed":False}
        with self.assertRaisesRegex(ValueError,"not a verified entrance"):
            a.build(raw,old)
    def test_invalid_technical_quantity_or_copyright_is_rejected(self):
        raw,old=fixture()
        raw["records"][0]["facts"]["heightGainMByContext"]["technicalEquippedPartGainM"]=100000
        with self.assertRaisesRegex(ValueError,"Invalid raw source technical"):
            a.build(raw,old)
        raw,old=fixture()
        raw["records"][0]["facts"]["sourceNarrativesCopied"]=True
        with self.assertRaisesRegex(ValueError,"Copyright narrative"):
            a.build(raw,old)
    def test_duplicate_index_or_missing_entry_is_rejected(self):
        raw,old=fixture()
        raw["records"].pop()
        with self.assertRaisesRegex(ValueError,"249 records"):
            a.build(raw,old)
        raw,old=fixture()
        raw["records"][1]["sourceId"]=raw["records"][0]["sourceId"]
        with self.assertRaisesRegex(ValueError,"Duplicate original source"):
            a.build(raw,old)
if __name__=="__main__":unittest.main()
