"""Source-only multi-provider overlap is never an approved technical ferrata geometry."""
from copy import deepcopy
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_ferrata_apt_gpx_g0_v1 as apt
import review_ferrata_apt_osm_overlap_g0_v1 as review

REGISTRY = json.loads(apt.REGISTRY.read_text(encoding="utf-8"))
OFFICIAL = json.loads(apt.OFFICIAL.read_text(encoding="utf-8"))


def small_track(reference, length_km):
    lat, lon = reference["lat"], reference["lng"]
    n = max(10, math.ceil(length_km * 10))
    pts = "".join(
        f'<trkpt lat="{lat + i * length_km / 111.2 / n:.8f}" lon="{lon}">'
        '<ele>200</ele></trkpt>'
        for i in range(n + 1))
    return ('<gpx creator="test" version="1.1"><trk><trkseg>' + pts +
            '</trkseg></trk></gpx>').encode()


def seeded_apt(out):
    evidence = []
    for record, dossier in apt.validate_manifest(REGISTRY, OFFICIAL):
        primary = record["isPrimaryDossierTour"]
        km = float(dossier["reportedWholeTour"]["distanceKm"]["value"]) if primary else 6.5
        page = {"metrics": {"distanceKm": km}}
        geometry = apt.full_tour_geometry(
            record, dossier, small_track(dossier["geo"]["point"], km), page)
        (out / ("apt-tour-" + record["sourceTourId"] + "-g0.json")).write_text(
            json.dumps(geometry), encoding="utf-8")
        evidence.append({
            "sourceTourId": record["sourceTourId"],
            "ferrataSlug": record["ferrataSlug"],
            "gpxUrl": record["gpxUrl"],
            "geometryRole": geometry["geometryRole"],
            "qualityGate": "G0",
            "isPublished": False, "routingAllowed": False,
            "gpxSha256": geometry["sourceGpxSha256"],
        })
    manifest = {
        "releaseChannel": apt.CHANNEL, "qualityGate": "G0",
        "isPublished": False, "routingAllowed": False,
        "sameAsOsmVerified": 0, "technicalFerrataGeometriesVerified": 0,
        "counts": {"sourceErrors": 0, "validatedFullTourGpx": 9},
        "wholeTourSourceEvidenceG0": evidence,
    }
    (out / "ferrata-apt-full-tour-gpx-audit-g0.json").write_text(
        json.dumps(manifest), encoding="utf-8")
    return manifest


def osm():
    doc = next(e for e in OFFICIAL["entities"] if e["slug"] == "rio-sallagoni")
    lat, lng = doc["geo"]["point"]["lat"], doc["geo"]["point"]["lng"]
    return {
        "releaseChannel": review.OSM_CHANNEL, "qualityGate": "G0",
        "isPublished": False, "routingAllowed": False, "newG1IdentityCrosswalks": 0,
        "counts": {"regionsWithValidSource": 3},
        "explicitWaysG0": [{
            "osmWayId": "789", "osmWayUrl": "https://www.openstreetmap.org/way/789",
            "evidence": "explicit_ferrata_way_tag_osm_g0",
            "routingAllowed": False,
            "officialIdentityCrosswalkVerified": False,
            "originalSourceTags": {"highway":"via_ferrata","name":"Via Ferrata Rio Sallagoni"},
            "geometry": {"type": "LineString",
                         "coordinates": [[lng,lat],[lng,lat+.002]]},
        }],
    }


class IndependentSourcesTests(unittest.TestCase):
    def test_all_nine_real_source_ids_with_one_susatti_alternate_never_promote(self):
        (ROOT / "build").mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT / "build") as temp:
            source = Path(temp)
            seeded_apt(source)
            d = review.assemble_review(source, osm())
            self.assertEqual(d["releaseChannel"], review.CHANNEL)
            self.assertEqual(d["counts"]["aptToursValidated"], 9)
            self.assertEqual(d["counts"]["officialFerrataDossiersInSource"], 8)
            self.assertEqual(d["counts"]["osmExplicitWayCount"], 1)
            self.assertGreater(d["counts"]["reviewOnlyOverlapPairs"], 0)
            self.assertIn("rio-sallagoni",
                          [p["officialFerrataSlug"] for p in d["sourceOnlyReviewPairsG0"]])
            self.assertEqual(d["officialTechnicalFerrataSameAsVerified"], 0)
            self.assertFalse(d["isPublished"])
            self.assertFalse(d["routingAllowed"])
            self.assertFalse(d["sourceTourEqualsTechnicalCable"])
            self.assertFalse(d["licenceForPublishedGeometryVerified"])
            self.assertEqual(d["officialTechnicalEntriesVerified"], 0)
            for row in d["sourceOnlyReviewPairsG0"]:
                self.assertFalse(row["sameAsVerified"])
                self.assertFalse(row["technicalCableGeometryVerified"])
                self.assertFalse(row["technicalEntrancesAndExitsVerified"])
                self.assertFalse(row["routingAllowed"])
                self.assertNotIn("geometry", row)

    def test_false_source_identity_and_preapproved_osm_cannot_enter_review(self):
        (ROOT / "build").mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT / "build") as temp:
            source = Path(temp)
            audit = seeded_apt(source)
            bad_osm = osm()
            bad_osm["newG1IdentityCrosswalks"] = 1
            with self.assertRaisesRegex(ValueError, "OSM"):
                review.assemble_review(source, bad_osm)
            bad_osm = osm()
            bad_osm["isPublished"] = True
            with self.assertRaisesRegex(ValueError, "OSM"):
                review.assemble_review(source, bad_osm)
            audit["wholeTourSourceEvidenceG0"][0]["gpxSha256"] = "0" * 64
            (source / "ferrata-apt-full-tour-gpx-audit-g0.json").write_text(
                json.dumps(audit), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "identity invalid"):
                review.assemble_review(source, osm())
            bad_out = ROOT / "public" / "data" / "atlas"
            self.assertFalse(bad_out.is_relative_to((ROOT/"build").resolve()))


if __name__ == "__main__":
    unittest.main()
