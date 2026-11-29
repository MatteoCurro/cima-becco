"""Official VisitTrentino source-only G0: route categories, ID, failures, no promotion."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
from import_ferrata_trentino_official_g0_v1 import (
    CHANNEL, SEEDS, census, parse_source_html, validate_seeds,
)


def html_page(name, type_label="Via ferrata",duration="2:30",height=1_511):
    return f'''<!doctype html><html lang="it"><head>
<title>{name} - {type_label} - Trentino</title></head>
<body><h1>{name}</h1><div class="stats">Distanza 2,7 km
Durata {duration} h Salita {height:,} m Discesa 196 m
Punto più alto 2.345 m Punto più basso 187 m</div>
<p>itinerario alpinistico documentato, non certifica l'apertura</p>
</body></html>'''.replace("1,511","1.511").encode("utf-8")


def seed_list():
    return json.loads(SEEDS.read_text(encoding="utf-8"))


class OfficialTrentinoG0Tests(unittest.TestCase):
    def test_seed_urls_exact_real_source_id_and_bound(self):
        sources=validate_seeds(seed_list())
        self.assertGreaterEqual(len(sources),15)
        self.assertEqual(len({s["sourceTourId"] for s in sources}),len(sources))
        self.assertTrue(all(s["officialUrl"].startswith("https://www.visittrentino.info/it/guida/tour/") for s in sources))

    def test_reject_wrong_provider_and_tour_id(self):
        doc=seed_list()
        doc["sources"][0]["officialUrl"]="https://evil.example/copy_tour_123"
        with self.assertRaises(ValueError):validate_seeds(doc)
        doc=seed_list()
        doc["sources"][0]["sourceTourId"]="123"
        with self.assertRaises(ValueError):validate_seeds(doc)

    def test_g0_named_ferrata_preserves_whole_tour_facts_only(self):
        url="https://www.visittrentino.info/it/guida/tour/via-ferrata-rio-sallagoni_tour_10449288"
        rec=parse_source_html(url,html_page("Via Ferrata Rio Sallagoni"),"2026-11-29T04:00:00+00:00")
        self.assertEqual(rec["sourceKey"],"visittrentino:tour:10449288")
        self.assertEqual(rec["sourceTitle"],"Via Ferrata Rio Sallagoni")
        self.assertEqual(rec["triage"],"single_named_via_ferrata_candidate_g0")
        self.assertEqual(rec["tourFacts"]["distanceKm"]["value"],2.7)
        self.assertEqual(rec["tourFacts"]["durationMin"]["value"],150)
        self.assertEqual(rec["tourFacts"]["gainM"]["value"],1511)
        self.assertEqual(rec["tourFacts"]["highestM"]["value"],2345)
        self.assertEqual(rec["qualityGate"],"G0")
        self.assertFalse(rec["publishedAsFerrata"])
        self.assertFalse(rec["seoIndexable"])
        self.assertFalse(rec["liveOpenStatusVerified"])

    def test_stage_not_mistaken_for_single_via_ferrata(self):
        url="https://www.visittrentino.info/it/guida/tour/dolomiti-palaronda-ferrata-nord-tappa-1_tour_41346814"
        rec=parse_source_html(url,html_page("Dolomiti Palaronda Ferrata Nord - tappa 1"),"2026-11-29T04:00:00+00:00")
        self.assertEqual(rec["triage"],"multi_ferrata_trekking_stage_not_single_via")
        self.assertFalse(rec["verifiedSingleViaFerrata"])

    def test_equipped_trail_not_mistaken_for_technical_ferrata(self):
        url="https://www.visittrentino.info/it/guida/tour/sentiero-attrezzato-degli-scaloni-delle-cavre-dell-anglone_tour_8279676"
        rec=parse_source_html(url,html_page("Sentiero attrezzato degli Scaloni"),"2026-11-29T04:00:00+00:00")
        self.assertEqual(rec["triage"],"equipped_trail_not_verified_as_via_ferrata")

    def test_generic_hike_tagged_via_ferrata_not_promoted(self):
        url="https://www.visittrentino.info/it/guida/tour/strada-di-prova_tour_123"
        rec=parse_source_html(url,html_page("Anello panoramico sul lago"),"2026-11-29T04:00:00+00:00")
        self.assertEqual(rec["triage"],"ambiguous_route_category_review")

    def test_source_html_and_provenance_checksum_stable(self):
        url="https://www.visittrentino.info/it/guida/tour/via-ferrata-rio-sallagoni_tour_10449288"
        src=html_page("Via Ferrata Rio Sallagoni")
        a=parse_source_html(url,src,"2026-11-29T04:00:00+00:00")
        b=parse_source_html(url,src,"2026-11-29T04:01:00+00:00")
        self.assertEqual(a["sourceHtmlSha256"],b["sourceHtmlSha256"])
        self.assertNotEqual(a["fetchedAt"],b["fetchedAt"])
        self.assertEqual(len(a["sourceHtmlSha256"]),64)

    def test_aggregates_same_name_different_tour_as_review_only(self):
        doc=seed_list()
        doc["sources"]=[s for s in doc["sources"] if s["sourceTourId"] in ("24295273","8270049")]
        rendered={s["sourceTourId"]:html_page(
            "Via Ferrata Fausto Susatti - Cima Capi (da Ledro)" if s["sourceTourId"]=="24295273"
            else "Via Ferrata Fausto Susatti - Cima Capi (da Riva del Garda)")
            for s in doc["sources"]}
        result=census(doc,lambda url:rendered[url.split("_tour_")[-1]])
        self.assertEqual(result["counts"]["retrievedSourceDocuments"],2)
        self.assertEqual(result["counts"]["fetchErrors"],0)
        self.assertEqual(len(result["possibleDuplicateRoutePageNames"]),1)
        self.assertFalse(result["possibleDuplicateRoutePageNames"][0]["samePhysicalFerrataVerified"])
        self.assertEqual(result["g1Promotions"],0)
        self.assertEqual(result["g2Promotions"],0)

    def test_http_failure_is_recorded_without_inventing_a_record(self):
        doc=seed_list()
        doc["sources"]=doc["sources"][:2]
        def fetcher(url):
            if url.endswith("_tour_10449288"):
                return html_page("Via Ferrata Rio Sallagoni")
            raise OSError("403 / upstream unavailable")
        result=census(doc,fetcher)
        self.assertEqual(result["counts"]["retrievedSourceDocuments"],1)
        self.assertEqual(result["counts"]["fetchErrors"],1)
        self.assertEqual(len(result["sourceDocumentCandidates"]),1)
        self.assertEqual(result["physicalFerrataIdentitiesAdded"],0)


if __name__=="__main__":
    unittest.main()
