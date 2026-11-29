"""Veneto regional ferrata register chronology: 54 historical + 3 reclass + 5 additions."""
import sys
from copy import deepcopy
from pathlib import Path
import json
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import audit_ferrata_veneto_register_g0_v1 as a

def sources():
    return json.loads(a.INPUT.read_text(encoding="utf-8"))

def cortina():
    return json.loads(a.CORTINA.read_text(encoding="utf-8"))


class Tests(unittest.TestCase):
    def test_54_historical_rows_all_present_with_original_endpoints_and_trail_text(self):
        d=a.validate_history(sources())
        old=d["historical2016"]["rows"]
        self.assertEqual([x["ordinal"] for x in old],list(range(1,55)))
        self.assertEqual(len({x["sourceRegistryId"] for x in old}),54)
        self.assertEqual(old[2]["nameOriginal"],"Averau")
        self.assertEqual(old[2]["startAsText"],"Rifugio Averau")
        self.assertEqual(old[2]["accessTrailsAsText"],"439-441")
        self.assertEqual(old[43]["nameOriginal"],"Strobel")
        self.assertTrue(all(x["currentStatusNotEstablished"] for x in old))

    def test_reclassification_changes_historical_source_not_modern_tour_grade(self):
        result=a.build(sources(),cortina())
        c=result["counts"]
        self.assertEqual(c["historical2016OriginalFerrataRows"],54)
        self.assertEqual(c["explicit2022ReclassifiedAsEquippedTrail"],3)
        self.assertEqual(c["explicit2022NewRegionalFerrataEntries"],5)
        self.assertEqual(c["declaredCurrent2026OfficialFerratas"],55)
        self.assertFalse(c["presentDayNamedFerrataRegistryComplete"])
        self.assertTrue(result["noAutopromotionOfRaGuselaToFerrata"])
        self.assertEqual(c["promotedG1Ferratas"],0)
        self.assertEqual(c["publishedG2Ferratas"],0)
        self.assertEqual(c["verifiedRoutingOrAccessEdges"],0)

    def test_bujela_ra_pegna_one_regional_record_two_tour_pages(self):
        report=a.build(sources(),cortina())
        pairs=report["documentReviewPairs"]
        self.assertEqual(len(pairs),4)
        bujela=[p for p in pairs if p["regional2022SourceId"]=="veneto:2022:amendment:04"]
        self.assertEqual(len(bujela),2)
        self.assertEqual({p["tourDocumentSourceId"] for p in bujela},{
            "cortina:article:via-ferrata-ra-bujela","cortina:article:via-ferrata-ra-pegna"})
        self.assertEqual(report["counts"]["uniqueRegionalLegalRowsInReviewPairs"],3)
        self.assertTrue(all(not p["sameAsAtlasVerified"] and not p["accessibleFromVerified"]
                            and not p["publishSemanticAtlasEdge"] for p in pairs))

    def test_independent_2022_source_changes_ride_along_with_cortina_2026(self):
        doc=sources()
        c=doc["amendments2022"]["rows"]
        self.assertEqual(c[2]["nameOriginal"],"Ra Gusela")
        self.assertEqual(c[2]["operation"],"reclassified_to_equipped_trail")
        self.assertEqual(c[-1]["municipalityOriginal"],"Livinallongo del Col di Lana")
        r=a.build(doc,cortina())
        f=next(x for x in r["documentReviewPairs"] if x["regional2022SourceId"]=="veneto:2022:amendment:08")
        self.assertEqual(f["officialRegionMunicipalityAsOf2022"],"Livinallongo del Col di Lana")
        self.assertFalse(f["samePhysicalFerrataVerified"])

    def test_missing_or_malformed_primary_history_fails_closed(self):
        wrong=sources()
        wrong["historical2016"]["rows"].pop()
        with self.assertRaisesRegex(ValueError,"Historical complete"):
            a.validate_history(wrong)
        wrong=sources()
        wrong["historical2016"]["rows"][0]["sourceRegistryId"]="fake"
        with self.assertRaisesRegex(ValueError,"ordinal/ID"):
            a.validate_history(wrong)
        wrong=sources()
        wrong["current2026"]["fullNamedCurrentRegisterFetched"]=True
        with self.assertRaisesRegex(ValueError,"NOT reconstructed"):
            a.validate_history(wrong)
        wrong=sources()
        wrong["amendments2022"]["rows"][2]["operation"]="new_regional_via_ferrata_record"
        with self.assertRaisesRegex(ValueError,"delta not complete"):
            a.validate_history(wrong)

    def test_hostile_cortina_tour_urls_and_duplicate_ids_rejected(self):
        wrong=cortina()
        wrong["sourceArticles"][0]["sourceId"]=wrong["sourceArticles"][1]["sourceId"]
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            a.build(sources(),wrong)
        wrong=cortina()
        f=next(x for x in wrong["sourceArticles"] if x["sourceId"]=="cortina:article:via-ferrata-ra-pegna")
        f["sourceUrl"]="https://evil.test/route"
        with self.assertRaisesRegex(ValueError,"Nonexistent or changed"):
            a.build(sources(),wrong)

    def test_live_document_normalization_disallows_missing_amendments(self):
        amendments=["Ra Gusela","Cengia Veronesi","Sentiero cascate e canyons",
                    "Ferrari alla Bujela","Ra Pegna","Della Memoria",
                    "Forcella Ambata","Bepi Martini","Sottotenente Mario Fusetti"]
        h=("<html><body><main>"+(" <p>"+"</p><p>".join(amendments)+"</p>")+
           "</main></body></html>").encode()
        h=h+b" "*(3100-len(h))
        self.assertEqual(len(a.validate_live_source(h,"2022")),64)
        missing=h.replace(b"Ra Gusela",b"Missing  ")
        with self.assertRaisesRegex(ValueError,"2022 legal source lost"):
            a.validate_live_source(missing,"2022")
        other=b"<html><h1>Elenco regionale delle 55 vie ferrate</h1><p>883 sentieri alpini</p></html>"+b" "*3020
        self.assertEqual(len(a.validate_live_source(other,"2026")),64)
        with self.assertRaisesRegex(ValueError,"regional count"):
            a.validate_live_source(other.replace(b"55 vie ferrate",b"51 vie ferrate"),"2026")


if __name__=="__main__":
    unittest.main()
