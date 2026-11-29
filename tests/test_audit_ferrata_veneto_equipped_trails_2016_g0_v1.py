"""Veneto Annex B 28 equipped trails stay distinct from Annex C ferratas."""
from pathlib import Path
from copy import deepcopy
import json
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import audit_ferrata_veneto_equipped_trails_2016_g0_v1 as a


class Register(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.src=json.loads(a.SOURCE.read_text(encoding="utf-8"))
        cls.cortina=json.loads(a.CORTINA.read_text(encoding="utf-8"))
        cls.result=a.build(cls.src,cls.cortina)

    def test_complete_2016_source_and_legal_classification(self):
        self.assertEqual(a.validate(self.src)["recordCount"],28)
        self.assertEqual([x["ordinal"] for x in self.src["records"]],
                         list(range(1,29)))
        self.assertEqual(self.result["counts"]["equippedTrailsHistoricallyEnumerated"],28)
        self.assertEqual(self.src["records"][0]["nameOriginal"],"Astaldi")
        self.assertEqual(self.src["records"][1]["nameOriginal"],"Bonacossa")
        self.assertEqual(self.src["records"][14]["nameOriginal"],"Kaiserjäger")
        self.assertEqual(self.src["records"][26]["nameOriginal"],"Vallon Bianco")

    def test_never_equate_equipped_trails_with_ferratas_or_routes(self):
        self.assertFalse(self.result["isPublished"])
        self.assertEqual(self.result["counts"]["G1Promoted"],0)
        self.assertEqual(self.result["counts"]["G2Promoted"],0)
        self.assertEqual(self.result["counts"]["currentFerrataEntitiesCreated"],0)
        self.assertEqual(self.result["counts"]["verifiedConnections"],0)
        for row in self.result["rows"]:
            self.assertFalse(row["current2026ClassificationVerified"])
            self.assertFalse(row["actualTechnicalEntryExitVerified"])
            self.assertIsNone(row["technicalGeometry"])
            self.assertIsNone(row["technicalGrade"])
            self.assertFalse(row["routingAllowed"])
            for match in row["possibleCortinaDocumentMatches"]:
                self.assertFalse(match["isFerrataVerified"])
                self.assertFalse(match["routingAllowed"])
                self.assertFalse(match["sameAsAtlasVerified"])

    def test_all_28_source_places_not_dropped(self):
        self.assertEqual(len(self.result["rows"]),28)
        self.assertEqual(len({x["sourceRegistryId"] for x in self.result["rows"]}),28)
        self.assertTrue(all(x["sourceStartAsText"] if "sourceStartAsText" in x
                            else x["startAsText"] for x in self.result["rows"]))
        by_name={x["nameOriginal"]:x for x in self.result["rows"]}
        for n in ("Astaldi","Kaiserjäger","Vallon Bianco"):
            matches=by_name[n]["possibleCortinaDocumentMatches"]
            self.assertTrue(matches,n)
        self.assertIsNone(by_name["Simone Clap"]["mountainGroupOriginal"])

    def test_fail_if_any_legal_row_missing_or_status_leaks(self):
        fake=deepcopy(self.src)
        fake["records"].pop()
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            a.validate(fake)
        fake=deepcopy(self.src)
        fake["records"][0]["current2026ClassificationVerified"]=True
        with self.assertRaisesRegex(ValueError,"G0 gate"):
            a.validate(fake)


if __name__=="__main__":
    unittest.main()
