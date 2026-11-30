"""Regression tests: nationwide photo COVER discovery is strict G0 only."""
import unittest
from unittest.mock import patch
from scripts.fetch_climbing_cover_national_g0_v1 import (
    SCHEMA, build_shard, commons_image, discover_site, title_match,
    valid_sites, openverse_name_search,
)
from scripts.build_climbing_cover_national_review_g0_v1 import render_report


def curated():
    return {
        "schema": "cimabecco.climbing-curated-public.v1",
        "qualityGate": "G1", "publicationEnabled": True,
        "records": [
            {"id": "cragguide:/crags/landro", "name": "Landro Classico",
             "kind": "site", "point": {"lat": 46.66, "lon": 12.22}},
            {"id": "cragguide:/crags/sass-de-stria", "name": "Sass de Stria",
             "kind": "site", "point": {"lat": 46.52, "lon": 11.99}},
            {"id": "cragguide:/crags/not-a-site", "name": "Ignore",
             "kind": "route", "point": {"lat": 46.52, "lon": 11.99}},
        ],
    }


def file(name="Landro Classico - Hexentanz.jpg"):
    return {
        "title": "File:" + name,
        "imageinfo": [{
            "descriptionurl": "https://commons.wikimedia.org/wiki/File:" + name.replace(" ", "_"),
            "thumburl": "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a/photo.jpg",
            "extmetadata": {
                "LicenseShortName": {"value": "CC0"},
                "LicenseUrl": {"value": "https://creativecommons.org/publicdomain/zero/1.0/"},
                "Artist": {"value": "<a href='https://example.com'>Author</a>"}
            },
        }],
    }


class CoverNationalTests(unittest.TestCase):
    def test_only_G1_sites_and_two_deterministic_shards(self):
        sites = valid_sites(curated())
        self.assertEqual(len(sites), 2)
        with patch("scripts.fetch_climbing_cover_national_g0_v1.discover_site",
                   side_effect=lambda s, openverse_enabled=True: {
                       "siteId": s["siteId"], "name": s["name"],
                       "candidates": [], "requestErrors": [], "approvalRequired": True
                   }):
            batches = [build_shard(curated(), i, workers=1) for i in (0, 1)]
        self.assertEqual(sum(b["audit"]["sitesScanned"] for b in batches), 2)
        self.assertEqual(set(x["siteId"] for b in batches for x in b["sites"]),
                         set(s["siteId"] for s in sites))
        self.assertTrue(all(b["approvedForPublic"] is False for b in batches))
        with self.assertRaises(ValueError):
            build_shard(curated(), 2)

    def test_match_name_and_reject_filename_road_hint(self):
        good = title_match("Landro Classico", "Landro Classico - Hexentanz.jpg")[0]
        bad = title_match("Landro Classico", "Landro Classico road.jpg")[0]
        self.assertGreater(good, bad)
        self.assertEqual(title_match("Landro Classico", "Vigneti in Piemonte.jpg")[0], 0)

    def test_commons_metadata_is_not_a_published_photo(self):
        item = commons_image(file(), "Landro Classico", "commons-name-search")
        self.assertEqual(item["provider"], "commons")
        self.assertEqual(item["license"], "CC0")
        self.assertEqual(item["author"], "Author")
        self.assertFalse(item["rightsVerified"])
        self.assertFalse(item["depictsCragVerified"])
        self.assertFalse(item["publicationAllowed"])

    def test_openverse_only_commercial_reuse_licenses_and_matching_title(self):
        with patch("scripts.fetch_climbing_cover_national_g0_v1.request_json",
                   return_value={"results": [
                       {"id": "a", "title": "Landro Classico cliff", "license": "by-sa",
                        "license_version": "4.0", "creator": "X",
                        "foreign_landing_url": "https://example.org/a",
                        "thumbnail": "https://example.org/thumb.jpg"},
                       {"id": "b", "title": "Landro Classico road", "license": "by-nc",
                        "foreign_landing_url": "https://example.org/b"},
                       {"id": "c", "title": "random skyline", "license": "cc0",
                        "foreign_landing_url": "https://example.org/c"},
                   ]}):
            photos = openverse_name_search("Landro Classico")
        self.assertEqual([x["providerId"] for x in photos], ["a"])
        self.assertFalse(photos[0]["rightsVerified"])

    def test_discovery_deduplicates_wikidata_P18_and_commons(self):
        def fake_json(url, params, provider, **kwargs):
            if provider == "wikidata" and params["action"] == "wbsearchentities":
                return {"search": [{"label": "Landro Classico", "id": "Q123"}]}
            if provider == "wikidata":
                return {"entities": {"Q123": {"claims": {"P18": [
                    {"mainsnak": {"datavalue": {"value": "Landro Classico - Hexentanz.jpg"}}}
                ]}}}}
            if params.get("generator") == "search":
                return {"query": {"pages": [file()]}}
            if params.get("titles"):
                return {"query": {"pages": [file()]}}
            return {}
        with patch("scripts.fetch_climbing_cover_national_g0_v1.request_json", side_effect=fake_json):
            data = discover_site(valid_sites(curated())[0], openverse_enabled=False)
        self.assertEqual(len(data["candidates"]), 1)
        self.assertEqual(data["candidates"][0]["provider"], "commons")

    def test_review_escapes_injected_titles_and_not_public(self):
        report = {"schema": SCHEMA, "qualityGate": "G0",
                  "approvedForPublic": False, "publicationAllowed": False,
                  "audit": {"shard": 0}, "sites": [{
                      "siteId": "cragguide:/crags/demo", "name": "Demo",
                      "candidates": [{
                          "provider": "commons", "providerId": "</script><svg>",
                          "title": "</script><svg>", "license": "CC0",
                          "sourceUrl": "https://commons.wikimedia.org/wiki/File:Demo.jpg",
                          "publicationAllowed": False,
                      }],
                  }]}
        text = render_report(report)
        self.assertNotIn("</script><svg>", text)
        self.assertIn("\\u003c", text)
        self.assertIn("rightsVerified:false", text)
        with self.assertRaises(ValueError):
            render_report({**report, "approvedForPublic": True})


if __name__ == "__main__":
    unittest.main()
