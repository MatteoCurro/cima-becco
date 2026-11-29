"""Ferrata batch source discovery + cross-Atlas relation candidates: G0 QA."""
from __future__ import annotations

from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import audit_ferrata_atlas_relations_g0_v1 as rel
import discover_ferrata_source_families_g0_v1 as discover


class FerrataRelationsTests(unittest.TestCase):
    def source(self):
        return rel.load(rel.FERRATE)

    def target(self, name, kind="summit", identity="summit:1", **kw):
        return {"id": identity, "kind": kind, "slug": "test-" + kind,
                "name": name, "displayName": name, "aliases": kw.get("aliases", []),
                "geo": {"point": {"lat": 46.51, "lng": 11.76}},
                "quality": {"gate": "G2", "seoIndexable": True}}

    def empty_catalogues(self):
        return {kind: {"isPublished": True, "entities": []} for kind in rel.CATALOGUES}

    def test_source_names_are_retained_not_invented(self):
        result = rel.build(self.source(), self.empty_catalogues(), checked_at="2026-11-29T00:00:00Z")
        self.assertEqual(result["counts"]["ferrataG2SourceDossiers"], 17)
        self.assertEqual(result["counts"]["sourceNamedPlaceMentions"], 74)
        self.assertEqual(result["counts"]["unresolvedMissingTargets"], 74)
        self.assertFalse(result["isPublished"])
        self.assertEqual(result["counts"]["verifiedSemanticAtlasRelations"], 0)
        self.assertEqual(result["counts"]["publishedNewAtlasRelations"], 0)
        self.assertEqual(result["qualityGate"], "G0")
        self.assertTrue(all(x["sourceMentionVerified"] and not x["spatialRelationVerified"] and
                            not x["publishAsAtlasRelation"] for x in result["sourceMentionRows"]))

    def test_exact_alias_target_is_a_candidate_not_a_route(self):
        cats = self.empty_catalogues()
        cats["natural_feature"]["entities"].append(
            self.target("Passo di Sella", "natural_feature", "pass:1",
                        aliases=[{"value": "Passo Sella"}]))
        result = rel.build(self.source(), cats, checked_at="static")
        rows = [r for r in result["sourceMentionRows"] if r["sourceName"] == "Passo Sella"]
        self.assertGreaterEqual(len(rows), 3)
        for row in rows:
            self.assertEqual(row["matchStatus"], "one_exact_name_candidate")
            self.assertEqual(row["candidates"][0]["targetId"], "pass:1")
            self.assertFalse(row["candidates"][0]["identityVerified"])
            self.assertFalse(row["accessibleFromVerified"])
        self.assertEqual(result["counts"]["verifiedSemanticAtlasRelations"], 0)

    def test_legacy_refuge_and_bivouac_catalogues_are_review_only(self):
        cats = self.empty_catalogues()
        cats["refuge"] = {"schemaVersion": "1.0", "releaseChannel": "OSM_ONLY_G0",
                          "entities": [self.target(
                              "Rifugio Toni Demetz", "refuge", "osm:refuge:123")]}
        cats["shelter"] = {"schemaVersion": "2.0",
                           "releaseChannel": "CAI_OSM_BIVOUACS_SHELTERS",
                           "entities": [self.target(
                               "Bivacco Arcioni", "bivouac", "cai:456")]}
        result = rel.build(self.source(), cats, checked_at="static")
        ref = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Rifugio Toni Demetz")
        biv = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Bivacco Arcioni")
        self.assertEqual(ref["matchStatus"], "one_exact_name_candidate")
        self.assertEqual(biv["matchStatus"], "one_exact_name_candidate")
        self.assertEqual(ref["candidates"][0]["targetId"], "osm:refuge:123")
        self.assertEqual(biv["candidates"][0]["targetId"], "cai:456")
        self.assertFalse(ref["candidates"][0]["targetCataloguePublished"])
        self.assertFalse(biv["candidates"][0]["targetCataloguePublished"])
        self.assertFalse(ref["publishAsAtlasRelation"])
        self.assertFalse(biv["publishAsAtlasRelation"])

    def test_cai_fact_alias_links_named_support_place_only_as_review(self):
        cats = self.empty_catalogues()
        cai = self.target("Rifugio Alpino Don Zio", "refuge", "cai:921800152")
        cai["facts"] = {"aliases": {"value": "Rifugio Don Zio",
                                    "sourceUrl": "https://www.cai.it/"}}
        cats["refuge"] = {
            "schemaVersion": "1.1", "releaseChannel": "OSM_CAI_REFUGES",
            "entities": [cai],
        }
        result = rel.build(self.source(), cats, checked_at="static")
        row = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Rifugio Don Zio")
        self.assertEqual(row["matchStatus"], "one_exact_name_candidate")
        self.assertEqual(row["candidates"][0]["targetId"], "cai:921800152")
        self.assertFalse(row["candidates"][0]["identityVerified"])
        self.assertFalse(row["publishAsAtlasRelation"])

    def test_current_osm_cai_refuge_release_schema_is_also_candidate_only(self):
        cats = self.empty_catalogues()
        cats["refuge"] = {
            "schemaVersion": "1.1", "releaseChannel": "OSM_CAI_REFUGES",
            "entities": [self.target("Rifugio Firenze", "refuge", "osm:refuge:456")],
        }
        result = rel.build(self.source(), cats, checked_at="static")
        row = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Rifugio Firenze")
        self.assertEqual(row["matchStatus"], "one_exact_name_candidate")
        self.assertEqual(row["candidates"][0]["targetId"], "osm:refuge:456")
        self.assertFalse(row["candidates"][0]["targetCataloguePublished"])
        self.assertFalse(row["spatialRelationVerified"])

    def test_ambiguous_names_keep_every_id_unpublished(self):
        cats = self.empty_catalogues()
        cats["summit"]["entities"].extend([
            self.target("Cima SAT", identity="summit:one"),
            self.target("Cima SAT", identity="summit:two")])
        result = rel.build(self.source(), cats, checked_at="static")
        row = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Cima SAT")
        self.assertEqual(row["matchStatus"], "ambiguous_exact_name_candidates")
        self.assertEqual({v["targetId"] for v in row["candidates"]},
                         {"summit:one", "summit:two"})
        self.assertFalse(row["publishAsAtlasRelation"])

    def test_roles_prevent_refuge_from_becoming_summit(self):
        cats = self.empty_catalogues()
        cats["refuge"]["entities"].append(
            self.target("Cima SAT", "refuge", identity="refuge:wrong"))
        result = rel.build(self.source(), cats, checked_at="static")
        row = next(x for x in result["sourceMentionRows"] if x["sourceName"] == "Cima SAT")
        self.assertEqual(row["candidates"], [])

    def test_source_summit_not_matched_by_nearest_geolocation(self):
        cats = self.empty_catalogues()
        cats["summit"]["entities"].append(
            self.target("Monte Casale close by", "summit", "summit:nearest"))
        output = rel.build(self.source(), cats)
        row = next(x for x in output["sourceMentionRows"] if x["sourceName"] == "Monte Casale")
        self.assertFalse(row["candidates"])
        self.assertFalse(row["ascendsToVerified"])

    def test_editorial_sat_trail_text_only_never_route_link(self):
        cats = self.empty_catalogues()
        sat = {"records": {"E404": {
            "sourceReference": {"number": "404B", "sourceUrl": "https://www.sat.tn.it/sentieri/mappa-sentieri/"},
            "routeSlug": "osm-hiking-404b", "quality": {"gate": "G1",
                "traversableVerified": False},
        }}}
        result = rel.build(self.source(), cats, sat)
        row = next(x for x in result["satTrailTextReferences"] if x["originalTextReference"] == "SAT 404B")
        self.assertEqual(len(row["matchedSatRecords"]), 1)
        self.assertFalse(row["trailRelationVerified"])
        self.assertFalse(row["routeContinuityVerified"])
        self.assertFalse(row["publishAsAtlasRelation"])

    def test_nonpublished_source_and_existing_graph_edges_rejected(self):
        base = self.source()
        base["isPublished"] = False
        with self.assertRaisesRegex(ValueError, "canonical published"):
            rel.build(base, self.empty_catalogues())
        base = self.source()
        base["entities"][0]["relations"] = [{"type": "near", "target": "fake"}]
        with self.assertRaisesRegex(ValueError, "no unreviewed graph"):
            rel.build(base, self.empty_catalogues())

    def test_names_normalized_exactly_not_loose_substrings(self):
        self.assertEqual(rel.norm("Piz Sëlva"), "piz selva")
        self.assertEqual(rel.norm("Bivacco  Arcioni"), "bivacco arcioni")
        self.assertNotEqual(rel.norm("Passo Sella"), rel.norm("Sellajoch"))


class FerrataFamilyDiscoveryTests(unittest.TestCase):
    def cfg(self):
        return discover.validate_config({
            "schemaVersion": "1.0",
            "families": [{"family": "valgardena",
                          "indexUrl": "https://www.valgardena.it/it/vacanze-estive-dolomiti/arrampicata/via-ferrate/"}]})

    def test_index_parses_tours_as_source_candidates_not_ferratas(self):
        html = b'''<a href="/it/outdoor/base/outdoor/rodella-magico-alverman/800053937/">
        Rodella - Magico Alverman</a><a href="/it/outdoor/base/outdoor/rodella-magico-alverman/800053937/">
        Again</a><a href="https://not-valgardena.it/it/outdoor/base/outdoor/attack/123/">
        Bait</a><a href="https://www.valgardena.it/it/outdoor/base/outdoor/test/111/?x=1">tracking</a>'''
        rows = discover.parse_listing("valgardena",
                                     "https://www.valgardena.it/it/vacanze-estive-dolomiti/arrampicata/via-ferrate/",
                                     html)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["sourceId"], "valgardena:800053937")

    def test_whole_family_batch_reuses_registry_and_never_promotes(self):
        config = {"schemaVersion": "1.0", "families": [
            {"family": "valgardena",
             "indexUrl": "https://www.valgardena.it/it/vacanze-estive-dolomiti/arrampicata/via-ferrate/"},
            {"family": "gardatrentino",
             "indexUrl": "https://www.gardatrentino.it/it/outdoor/vie-ferrate"},
        ]}
        def fetcher(url):
            if "valgardena" in url:
                return b'<a href="/it/outdoor/base/outdoor/rodella-magico-alverman/800053937/">Rodella</a>'
            return b'<a href="/it/activity/via-ferrata-rio-sallagoni_8206">Ferrata Rio Sallagoni</a>'
        out = discover.discover(config, rel.load(rel.FERRATE), fetcher=fetcher, checked_at="static")
        self.assertEqual(out["counts"]["sourceTourLinksObserved"], 2)
        self.assertEqual(out["counts"]["alreadyPresentOfficialG2SourceDocs"], 1)
        self.assertEqual(out["counts"]["newG2Ferratas"], 0)
        self.assertTrue(all(not e["singlePhysicalFerrataVerified"] for e in out["candidates"]))
        self.assertTrue(out["noAutoPromotion"])
        self.assertFalse(out["isPublished"])

    def test_provider_source_id_protects_dedup_and_queries(self):
        self.assertIsNone(discover.canonical(
            "https://www.visittrentino.info/it/guida/tour/ferrata_tour_123?utm=bad", "visittrentino"))
        self.assertIsNone(discover.canonical(
            "http://www.gardatrentino.it/it/activity/via-ferrata_100", "gardatrentino"))
        self.assertIsNotNone(discover.canonical(
            "https://www.visittrentino.info/it/guida/tour/ferrata_tour_123", "visittrentino"))
        self.assertIsNotNone(discover.canonical(
            "https://www.gardatrentino.it/it/activity/via-ferrata_123", "gardatrentino"))
        with self.assertRaisesRegex(ValueError, "host must match"):
            discover.validate_config({"schemaVersion": "1.0", "families": [
                {"family": "valgardena", "indexUrl": "https://example.com/foo"}]})


if __name__ == "__main__":
    unittest.main()
