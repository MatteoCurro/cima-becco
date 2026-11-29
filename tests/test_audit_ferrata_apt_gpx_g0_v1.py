"""Garda Trentino: independent APT GPX/OSM source comparisons are G0-only."""
from __future__ import annotations

from copy import deepcopy
import json
import math
from pathlib import Path
import sys
import tempfile
import unittest
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_ferrata_apt_gpx_g0_v1 as a

MANIFEST = json.loads(a.REGISTRY.read_text(encoding="utf-8"))
OFFICIAL = json.loads(a.OFFICIAL.read_text(encoding="utf-8"))
PAIRS = a.validate_manifest(MANIFEST, OFFICIAL)


def primary_pair():
    return next((r, d) for r, d in PAIRS
                if r["ferrataSlug"] == "rio-sallagoni")


def metric_values(record, dossier):
    if record["isPrimaryDossierTour"]:
        return {k: float(f["value"]) for k, f in dossier["reportedWholeTour"].items()}
    return dict(distanceKm=6.5, durationMin=240, gainM=450, lossM=450,
                highestM=900, lowestM=300)


def source_html(record, dossier, *, override=None, link=None, heading=None):
    metrics = metric_values(record, dossier)
    metrics.update(override or {})
    def itnum(val):
        return f"{int(val):,}".replace(",", ".")
    html = (
        "<html><h1>" + escape(heading if heading is not None else record["aptPageTitle"]) + "</h1>"
        "<div>Dati percorso "
        + f"Lunghezza {str(metrics['distanceKm']).replace('.', ',')} km "
        + f"Durata {int(metrics['durationMin'])//60} h {int(metrics['durationMin'])%60} min "
        + f"Dislivello (+) {itnum(metrics['gainM'])} m "
        + f"Dislivello (-) {itnum(metrics['lossM'])} m "
        + f"Punto più alto {itnum(metrics['highestM'])} m "
        + f"Punto più basso {itnum(metrics['lowestM'])} m "
        + "</div><a href=\"" + escape(link if link is not None else record["gpxUrl"]) + "\">"
        "Download GPX</a></html>"
    )
    return html.encode("utf-8")


def sample_gpx(reference, distance_km):
    """Source-shaped synthetic GPX on genuine reference position, not a published track."""
    lat, lon = reference["lat"], reference["lng"]
    # About 111.2 km per degree latitude. Small <=100m steps avoid false gaps.
    steps = max(15, math.ceil(distance_km * 15))
    step_lat = distance_km / 111.2 / steps
    points = "".join(
        f'<trkpt lat="{lat + step_lat * i:.8f}" lon="{lon:.8f}"><ele>250</ele></trkpt>'
        for i in range(steps + 1)
    )
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<gpx version="1.1" creator="test"><trk><trkseg>'
            + points + '</trkseg></trk></gpx>').encode("utf-8")


class OfficialGardaGPXAuditTests(unittest.TestCase):

    def test_exactly_eight_primary_and_one_real_susatti_alternative(self):
        self.assertEqual(len(PAIRS), 9)
        self.assertEqual(sum(r["isPrimaryDossierTour"] for r, _ in PAIRS), 8)
        variants = [r for r, _ in PAIRS if not r["isPrimaryDossierTour"]]
        self.assertEqual(len(variants), 1)
        self.assertEqual(variants[0]["ferrataSlug"], "fausto-susatti-cima-capi")
        self.assertEqual(variants[0]["sourceTourId"], "8270049")

    def test_manifest_rejects_duplicate_and_forged_source_ids(self):
        wrong = deepcopy(MANIFEST)
        wrong["records"].append(deepcopy(wrong["records"][0]))
        with self.assertRaisesRegex(ValueError, "duplicated"):
            a.validate_manifest(wrong, OFFICIAL)
        wrong = deepcopy(MANIFEST)
        wrong["records"][0]["sourceTourId"] = "111111"
        with self.assertRaisesRegex(ValueError, "original|not the primary"):
            a.validate_manifest(wrong, OFFICIAL)
        wrong = deepcopy(MANIFEST)
        wrong["records"][-1]["isPrimaryDossierTour"] = True
        with self.assertRaises(ValueError):
            a.validate_manifest(wrong, OFFICIAL)

    def test_url_rejects_unrelated_tours_and_third_party_hosts(self):
        r, _ = primary_pair()
        with self.assertRaisesRegex(ValueError, "original"):
            a.gpx_identity(r["gpxUrl"].replace("i=10449288", "i=999999"), r["sourceTourId"])
        with self.assertRaisesRegex(ValueError, "original"):
            a.gpx_identity(r["gpxUrl"].replace("www.outdooractive.com", "evil.example.com"),
                           r["sourceTourId"])
        with self.assertRaisesRegex(ValueError, "original"):
            a.gpx_identity(r["gpxUrl"] + "&unreviewed=1", r["sourceTourId"])

    def test_verified_source_card_six_metrics(self):
        r, d = primary_pair()
        parsed = a.parse_apt_source_page(r, d, source_html(r, d), checked_on="2026-11-29")
        self.assertEqual(parsed["sourceTourId"], r["sourceTourId"])
        self.assertEqual(parsed["metrics"]["distanceKm"], 2.7)
        self.assertEqual(parsed["metrics"]["durationMin"], 150)
        self.assertEqual(parsed["metrics"]["gainM"], 205)
        self.assertEqual(parsed["metrics"]["lossM"], 196)
        self.assertFalse(parsed["technicalFerrataMeasurementsVerified"])
        self.assertFalse(parsed["technicalEntryExitVerified"])

    def test_fails_closed_on_source_drift_or_unrelated_gpx(self):
        r, d = primary_pair()
        bad_cases = [
            (source_html(r, d, heading="Via ferrata di un'altra località"), "H1"),
            (source_html(r, d, link=r["gpxUrl"].replace("i=10449288", "i=999999")), "anchor|original"),
            (source_html(r, d).replace(b"Download GPX", b"Download PDF"), "anchor"),
            (source_html(r, d, override={"gainM": 789}), "disagree"),
            (b"<html><h1>challenge</h1></html>", "empty or oversized"),
        ]
        for raw, expected in bad_cases:
            with self.subTest(expected=expected):
                with self.assertRaisesRegex(ValueError, expected):
                    a.parse_apt_source_page(r, d, raw)

    def test_alternative_tour_is_not_forced_to_primary_metrics(self):
        r, d = next((r, d) for r, d in PAIRS if not r["isPrimaryDossierTour"])
        parsed = a.parse_apt_source_page(r, d, source_html(r, d))
        self.assertEqual(parsed["metrics"]["distanceKm"], 6.5)
        self.assertNotEqual(float(d["reportedWholeTour"]["distanceKm"]["value"]), 6.5)

    def test_gpx_is_full_tour_only_and_never_technical_route(self):
        r, d = primary_pair()
        page = a.parse_apt_source_page(r, d, source_html(r, d))
        gpx = sample_gpx(d["geo"]["point"], page["metrics"]["distanceKm"])
        geometry = a.full_tour_geometry(r, d, gpx, page)
        self.assertEqual(geometry["qualityGate"], "G0")
        self.assertFalse(geometry["isPublished"])
        self.assertFalse(geometry["routingAllowed"])
        self.assertFalse(geometry["technicalFerrataGeometryVerified"])
        self.assertFalse(geometry["sameAsOsmVerified"])
        self.assertFalse(geometry["licenseForRedistributionVerified"])
        self.assertEqual(geometry["ferrataSlug"], r["ferrataSlug"])
        self.assertEqual(geometry["geometryRole"], "official_entire_tour_only_not_technical_cable")
        self.assertGreater(geometry["originalPointCount"], 10)
        with self.assertRaisesRegex(ValueError, "conflicts"):
            a.full_tour_geometry(r, d, sample_gpx(d["geo"]["point"], 8.0), page)

    def test_qa_osm_overlap_never_auto_verifies_same_as(self):
        r, d = primary_pair()
        page = a.parse_apt_source_page(r, d, source_html(r, d))
        gp = a.full_tour_geometry(r, d, sample_gpx(d["geo"]["point"], 2.7), page)
        lat, lon = d["geo"]["point"]["lat"], d["geo"]["point"]["lng"]
        source = {
            "releaseChannel": "FERRATA_REGIONAL_EXPLICIT_PHYSICAL_WAYS_G0_V1",
            "qualityGate": "G0",
            "isPublished": False,
            "explicitWaysG0": [{
                "osmWayId": "123",
                "osmWayUrl": "https://www.openstreetmap.org/way/123",
                "originalSourceTags": {"highway": "via_ferrata"},
                "geometry": {"type": "LineString", "coordinates": [
                    [lon, lat], [lon, lat + .001], [lon, lat + .002]]},
                "evidence": "explicit_ferrata_way_tag_osm_g0",
                "officialIdentityCrosswalkVerified": False,
                "routingAllowed": False,
            }],
        }
        hints = a.source_overlap_hints([gp], source)
        self.assertEqual(len(hints), 1)
        self.assertGreater(hints[0]["approximateOverlapRatioWithEntireTour"], 0)
        self.assertFalse(hints[0]["physicalFerrataIdentityVerified"])
        self.assertFalse(hints[0]["technicalEntryExitVerified"])
        self.assertFalse(hints[0]["sameAsVerified"])
        self.assertFalse(hints[0]["routingAllowed"])
        source["explicitWaysG0"][0]["officialIdentityCrosswalkVerified"] = True
        with self.assertRaisesRegex(ValueError, "unexpected technical promotion"):
            a.source_overlap_hints([gp], source)

    def test_dense_osm_way_samples_entire_length_independent_of_node_order(self):
        """3,001 vertices must not turn a partly coincident way into 99.9%."""
        r, d = primary_pair()
        page = a.parse_apt_source_page(r, d, source_html(r, d))
        gp = a.full_tour_geometry(r, d, sample_gpx(d["geo"]["point"], 2.7), page)
        lat, lon = d["geo"]["point"]["lat"], d["geo"]["point"]["lng"]
        # 6.7 km north; GPX follows the first ~2.7 km only.
        long_way = [[lon, lat + .060 * i / 3000] for i in range(3001)]
        first = a.sample_way_entire_geometry(long_way)
        backwards = a.sample_way_entire_geometry(list(reversed(long_way)))
        self.assertLessEqual(len(first), 1000)
        self.assertEqual(len(first), len(backwards))
        self.assertAlmostEqual(first[0][1], backwards[-1][1], places=7)
        self.assertAlmostEqual(first[-1][1], backwards[0][1], places=7)
        def source(coords):
            return {
                "releaseChannel": "FERRATA_REGIONAL_EXPLICIT_PHYSICAL_WAYS_G0_V1",
                "qualityGate": "G0", "isPublished": False,
                "explicitWaysG0": [{
                    "osmWayId": "123456",
                    "osmWayUrl": "https://www.openstreetmap.org/way/123456",
                    "originalSourceTags": {"highway": "via_ferrata"},
                    "geometry": {"type": "LineString", "coordinates": coords},
                    "evidence": "explicit_ferrata_way_tag_osm_g0",
                    "officialIdentityCrosswalkVerified": False,
                    "routingAllowed": False,
                }],
            }
        forward_hint = a.source_overlap_hints([gp], source(long_way))[0]
        reverse_hint = a.source_overlap_hints([gp], source(list(reversed(long_way))))[0]
        self.assertAlmostEqual(forward_hint["approximateOverlapRatioWithEntireTour"],
                               reverse_hint["approximateOverlapRatioWithEntireTour"],
                               delta=.002)
        self.assertGreater(forward_hint["approximateOverlapRatioWithEntireTour"], .2)
        self.assertLess(forward_hint["approximateOverlapRatioWithEntireTour"], .6)
        self.assertFalse(forward_hint["sameAsVerified"])
        self.assertFalse(reverse_hint["routingAllowed"])

    def test_failed_source_preserves_published_dossiers_and_never_writes_public(self):
        r, d = primary_pair()
        by_url = {r["aptPageUrl"]: source_html(r, d),
                  r["gpxUrl"]: sample_gpx(d["geo"]["point"], 2.7)}
        def fetcher(url, max_bytes):
            if url in by_url:
                return by_url[url]
            raise RuntimeError("source temporarily unavailable")
        with tempfile.TemporaryDirectory(dir=ROOT / "build" if (ROOT / "build").exists() else ROOT) as temp:
            # The tool must enforce output under build; create that directory first.
            out = ROOT / "build" / ("ferrata-apt-unit-test-" + Path(temp).name)
            try:
                result = a.run(MANIFEST, OFFICIAL, fetcher=fetcher, out=out,
                               min_primary=1, write=False)
                self.assertEqual(result["counts"]["sourceTourCards"], 9)
                self.assertEqual(result["counts"]["validatedFullTourGpx"], 1)
                self.assertEqual(result["counts"]["validPrimaryFerratas"], 1)
                self.assertEqual(result["counts"]["sourceErrors"], 8)
                self.assertFalse(result["isPublished"])
                self.assertEqual(result["sameAsOsmVerified"], 0)
                self.assertEqual(result["newG1OrG2Entities"], 0)
                self.assertFalse(result["routingAllowed"])
                with self.assertRaisesRegex(ValueError, "Fewer"):
                    a.run(MANIFEST, OFFICIAL, fetcher=fetcher, out=out,
                          min_primary=8, write=False)
            finally:
                pass


if __name__ == "__main__":
    unittest.main()
