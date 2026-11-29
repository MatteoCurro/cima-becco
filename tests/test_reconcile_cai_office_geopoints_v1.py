"""Map pilot: no street-number and municipality match means no CAI office pin."""
import copy
import unittest
from scripts.discover_cai_public_directory_v1 import parse_html
from scripts.reconcile_cai_office_geopoints_v1 import evidence_valid, stage

NOW = "2026-11-29T09:20:00+00:00"
HTML = """<h1>528 risultati</h1><section><h2>Sez. Padova</h2>
<p>location_on Via Giovanni Gradenigo, 10 Padova (PD) 35131</p>
<p>mail padova@cai.it</p>
<a href="/sezioni-territoriali/sezioni-e-sottosezioni/scheda/padova/">Dettagli</a>
</section>"""


def inputs():
    d = parse_html(HTML,checked_at=NOW)
    candidate = d["entities"][0]
    proof = {"schemaVersion":"CAI_OFFICE_OSM_GEOCODE_PROOFS_V1","results":[{
        "candidateId":candidate["candidateId"],
        "exactSourceAddress":candidate["headOffice"]["addressReported"],
        "street":"Via Giovanni Gradenigo","houseNumber":"10",
        "city":"Padova","postcode":"35131",
        "lat":45.409,"lon":11.89,
        "osmObjectUrl":"https://www.openstreetmap.org/way/123456",
        "licence":"ODbL-1.0","verificationMethod":"osm_exact_house_address",
        "checkedAt":NOW
    }]}
    return d,proof


class OfficeGeoTests(unittest.TestCase):
    def test_accepts_exact_verified_street_number_and_city_without_atlas_promotion(self):
        d,p=inputs()
        self.assertTrue(evidence_valid(p["results"][0],d["entities"][0]))
        result=stage(d,p)
        self.assertEqual(result["geocodeAudit"]["acceptedCount"],1)
        geo=result["entities"][0]["headOffice"]["geo"]
        self.assertEqual(geo["method"],"verified_osm_exact_house_address")
        self.assertEqual(geo["sourceUrl"],"https://www.openstreetmap.org/way/123456")
        self.assertEqual(result["quality"]["headOfficeCoordinates"],1)
        self.assertFalse(result["entities"][0]["quality"]["publishable"])
        self.assertFalse(result["identityCoverageVerified"])

    def test_false_civic_number_cannot_place_a_pin(self):
        d,p=inputs();p["results"][0]["houseNumber"]="12"
        result=stage(d,p)
        self.assertEqual(result["geocodeAudit"]["acceptedCount"],0)
        self.assertIsNone(result["entities"][0]["headOffice"]["geo"])

    def test_different_municipality_cannot_place_a_pin(self):
        d,p=inputs();p["results"][0]["city"]="Treviso"
        self.assertFalse(evidence_valid(p["results"][0],d["entities"][0]))

    def test_stale_address_or_missing_osm_provenance_cannot_place_pin(self):
        d,p=inputs()
        p["results"][0]["exactSourceAddress"]="Via Roma 1"
        self.assertFalse(evidence_valid(p["results"][0],d["entities"][0]))
        d,p=inputs()
        p["results"][0]["osmObjectUrl"]="https://evil.invalid/node/123"
        self.assertFalse(evidence_valid(p["results"][0],d["entities"][0]))
        d,p=inputs()
        p["results"][0]["verificationMethod"]="city_centroid"
        self.assertFalse(evidence_valid(p["results"][0],d["entities"][0]))

    def test_conflicting_osm_candidates_are_held(self):
        d,p=inputs()
        p["results"].append(copy.deepcopy(p["results"][0]))
        p["results"][1]["lat"]=45.41
        result=stage(d,p)
        self.assertEqual(result["geocodeAudit"]["conflictCount"],1)
        self.assertIsNone(result["entities"][0]["headOffice"]["geo"])

    def test_source_card_coordinate_takes_precedence(self):
        d,p=inputs()
        d["entities"][0]["headOffice"]["geo"]={"point":{"lat":45.4,"lon":11.9},
            "method":"official_card_explicit_coordinate"}
        result=stage(d,p)
        self.assertEqual(result["geocodeAudit"]["acceptedCount"],0)
        self.assertEqual(result["entities"][0]["headOffice"]["geo"]["point"],
                         {"lat":45.4,"lon":11.9})
        self.assertEqual(result["geocodeAudit"]["rejectedCount"],1)

if __name__=="__main__":
    unittest.main()
