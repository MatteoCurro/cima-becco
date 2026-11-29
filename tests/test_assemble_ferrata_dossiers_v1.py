"""Ferrata G1/G2 release gates: identity, source, technical/safety, SEO, replay."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from assemble_ferrata_dossiers_v1 import (
    assemble, serialize, INPUT, OUTPUT, CHANNEL,
)


def registry():
    return json.loads(INPUT.read_text(encoding="utf-8"))


class FerrataDossiersTests(unittest.TestCase):
    def test_seventeen_official_identities_promote_to_informational_g2(self):
        release=assemble(registry())
        self.assertEqual(release["releaseChannel"], CHANNEL)
        self.assertTrue(release["isPublished"])
        self.assertEqual(release["counts"]["identityG1Verified"],17)
        self.assertEqual(release["counts"]["informativeG2Published"],17)
        self.assertEqual(release["counts"]["technicalRouteGeometriesVerified"],0)
        self.assertEqual(release["counts"]["currentOpenStatusVerified"],0)
        self.assertEqual(len({p["slug"] for p in release["entities"]}),17)
        self.assertEqual(len({(p["sources"][0]["id"]) for p in release["entities"]}),17)
        for p in release["entities"]:
            self.assertEqual(p["quality"]["gate"],"G2")
            self.assertEqual(p["quality"]["identityGatePassed"],"G1")
            self.assertTrue(p["quality"]["seoIndexable"])
            self.assertTrue(p["quality"]["officialDocumentIdentityVerified"])
            self.assertFalse(p["quality"]["technicalRouteGeometryVerified"])
            self.assertFalse(p["quality"]["osmCrosswalkVerified"])
            self.assertFalse(p["quality"]["safetyVerified"])
            self.assertFalse(p["quality"]["operationalStatusVerified"])
            self.assertFalse(p["quality"]["routingAllowed"])
            self.assertEqual(p["geo"]["point"]["role"],
                             "official_route_reference_not_ferrata_entry")
            self.assertIsNone(p["geo"]["technicalEntryPoint"])
            self.assertIsNone(p["geo"]["ferrataGeometry"])
            self.assertIsNone(p["geo"]["technicalExitPoint"])
            self.assertIsNone(p["operationalStatus"])
            self.assertEqual(p["media"],[])
            self.assertEqual(p["relations"],[])
            self.assertEqual(p["technicalSection"],{
                "lengthM":None,"durationMin":None,
                "gainM":None,"entry":None,"exit":None,
            })
            self.assertTrue(p["description"] and p["planning"] and
                            p["approachDescription"] and p["returnDescription"])
            self.assertEqual(p["technicalDifficulty"]["fact"]["method"],"reported")
            for label,fact in p["reportedWholeTour"].items():
                self.assertIn(label,("distanceKm","durationMin","gainM","lossM","highestM","lowestM"))
                self.assertTrue(fact["value"]>0)
                self.assertEqual(fact["sourceUrl"],p["sources"][0]["url"])
                self.assertEqual(fact["method"],"reported")
                self.assertTrue(fact["unit"])
            self.assertTrue(p["textSources"][0]["method"].startswith("original_editorial_"))

    def test_replay_committed_release_byte_identical(self):
        output=serialize(assemble(registry()))
        self.assertTrue(OUTPUT.is_file())
        self.assertEqual(OUTPUT.read_text(encoding="utf-8"),output)
        with tempfile.TemporaryDirectory() as tmp:
            check=Path(tmp)/"ferrata-release.json"
            check.write_text(output,encoding="utf-8")
            self.assertEqual(check.read_text(encoding="utf-8"),output)

    def test_exact_source_url_id_crosswalk_required(self):
        doc=registry()
        doc["entities"][0]["officialUrl"] = doc["entities"][1]["officialUrl"]
        with self.assertRaises(ValueError):
            assemble(doc)
        doc=registry()
        doc["entities"][0]["officialId"]="999999999"
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_ferrata_slug_and_internal_id_must_be_unique(self):
        doc=registry()
        doc["entities"][1]["slug"]=doc["entities"][0]["slug"]
        with self.assertRaises(ValueError):
            assemble(doc)
        doc=registry()
        doc["entities"][1]["id"]=doc["entities"][0]["id"]
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_geo_source_point_is_not_a_ferrata_entrance(self):
        doc=registry()
        doc["entities"][0]["geoRole"]="ferrata_entrance"
        with self.assertRaises(ValueError):
            assemble(doc)
        doc=registry()
        doc["entities"][0]["geo"]["lat"]=0.0
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_no_technical_length_or_fake_attachments_or_media(self):
        for key,val in [
            ("technicalSection",dict(registry()["entities"][0]["technicalSection"],lengthM=300)),
            ("media",[{"url":"https://example.com/fake.jpg"}]),
            ("equipmentLastInspectedAt","2026-11-29"),
            ("operationalStatusVerified",True),
            ("osmIdentityVerified",True),
        ]:
            doc=registry()
            doc["entities"][0][key]=val
            with self.assertRaises(ValueError, msg=key):
                assemble(doc)
        doc=registry()
        doc["entities"][0]["sourceNamedPlaces"][0]["targetId"]="unverified-hut"
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_technical_grade_remains_original_and_not_from_elevation(self):
        doc=registry()
        doc["entities"][0]["technicalDifficulty"]["value"]="EEA"
        with self.assertRaises(ValueError):
            assemble(doc)
        doc=registry()
        doc["entities"][0]["technicalDifficulty"]["value"]=None
        with self.assertRaises((ValueError,TypeError)):
            assemble(doc)
        doc=registry()
        doc["entities"][0]["reportedTour"]["gainM"]=-1
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_slash_grade_original_and_unconverted(self):
        release = assemble(registry())
        grades = {e["slug"]:e["technicalDifficulty"]["originalValue"] for e in release["entities"]}
        self.assertEqual(grades["oskar-schuster-sassopiatto"], "B/C")
        self.assertEqual(grades["meisules-mesules"], "C/D")
        for invalid in ("A/C", "C/B", "EEA", "3+", "B/C/D", "", None):
            doc = registry()
            doc["entities"][4]["technicalDifficulty"]["value"] = invalid
            with self.assertRaises((ValueError, TypeError), msg=str(invalid)):
                assemble(doc)

    def test_avoids_duplicate_oskar_schuster_alternative_tour(self):
        release = assemble(registry())
        primary = next(e for e in release["entities"] if e["slug"] == "oskar-schuster-sassopiatto")
        self.assertEqual(primary["sourceIds"]["valGardenaOutdoor"], "67273629")
        variants = primary["documentedAlternativeTours"]
        self.assertEqual(len(variants), 1)
        self.assertEqual(variants[0]["sourceTourId"], "810055351")
        self.assertFalse(variants[0]["geometricRouteEquivalenceVerified"])
        self.assertEqual(release["counts"]["nonduplicatedAlternativeTourDocuments"], 2)
        self.assertFalse(any(e["sourceIds"].get("valGardenaOutdoor")=="810055351" for e in release["entities"]))
        doc=registry()
        doc["knownAlternativeTourSources"][0]["sourceTourId"] = "67273629"
        with self.assertRaises(ValueError):
            assemble(doc)
        doc=registry()
        doc["knownAlternativeTourSources"][0]["publishedAsSeparateFerrata"] = True
        with self.assertRaises(ValueError):
            assemble(doc)

    def test_trentino_source_identity_low_altitude_and_dual_grade_preserved(self):
        release=assemble(registry())
        tr=[e for e in release["entities"] if "visitTrentinoTour" in e["sourceIds"]]
        self.assertEqual(len(tr),8)
        self.assertEqual(len({e["sourceIds"]["visitTrentinoTour"] for e in tr}),8)
        self.assertTrue(all(e["sources"][0]["url"].startswith(
            "https://www.visittrentino.info/it/guida/tour/") for e in tr))
        self.assertTrue(all(e["geo"]["point"]["role"]=="official_route_reference_not_ferrata_entry" for e in tr))
        self.assertEqual(next(e for e in tr if e["slug"]=="rio-sallagoni")[
            "technicalDifficulty"]["sourceGradeVerbatim"],"C T6")
        self.assertEqual(next(e for e in tr if e["slug"]=="colodri-colt")[
            "technicalDifficulty"]["sourceGradeVerbatim"],"A/B T5")
        self.assertEqual(next(e for e in tr if e["slug"]=="rino-pisetta-dain-piccolo")[
            "technicalDifficulty"]["originalValue"],"E")
        self.assertEqual(next(e for e in tr if e["slug"]=="amicizia-cima-sat")[
            "reportedWholeTour"]["lossM"]["value"],46)
        self.assertEqual(release["counts"]["nonduplicatedAlternativeTourDocuments"],2)
        self.assertNotIn("8270049",{e["sourceIds"].get("visitTrentinoTour") for e in tr})
        self.assertFalse(any(e["quality"]["technicalRouteGeometryVerified"] for e in tr))

    def test_visittrentino_url_kind_and_grade_fail_closed(self):
        doc=registry()
        item=next(e for e in doc["entities"] if e["slug"]=="rio-sallagoni")
        item["officialUrl"]="https://evil.example/it/guida/tour/via-ferrata-rio-sallagoni_tour_10449288"
        with self.assertRaises(ValueError):assemble(doc)
        doc=registry()
        item=next(e for e in doc["entities"] if e["slug"]=="rio-sallagoni")
        item["technicalDifficulty"]["sourceGradeVerbatim"]="C T9"
        with self.assertRaises(ValueError):assemble(doc)
        doc=registry()
        item=next(e for e in doc["entities"] if e["slug"]=="rino-pisetta-dain-piccolo")
        item["geo"]["lat"]=0
        with self.assertRaises(ValueError):assemble(doc)

    def test_osm_relation_candidate_not_a_verified_crosswalk(self):
        release=assemble(registry())
        x=next(e for e in release["entities"] if e["slug"]=="magico-alverman-col-rodella")
        self.assertEqual(x["osmReviewCandidate"]["relationId"],13281842)
        self.assertFalse(x["osmReviewCandidate"]["identityVerified"])
        self.assertFalse(x["osmReviewCandidate"]["geometryVerified"])
        self.assertEqual(x["relations"],[])
        doc=registry()
        doc["entities"][0]["sourceOsmCandidate"]["identityVerified"]=True
        with self.assertRaises(ValueError):
            assemble(doc)


if __name__=="__main__":
    unittest.main()
