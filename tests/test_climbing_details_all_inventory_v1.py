"""Full source-based climbing crag/route metadata, zero invented source values."""
import json
import os
from pathlib import Path
import unittest
from scripts.import_openclimbing_inventory_g0_v1 import (
    tagged_facts,merge_additive_source_tags,preserve_previous)
from scripts.audit_climbing_details_all_inventory_v1 import summarize
from scripts.audit_climbing_mass_catalog_g0_v1 import ROOT

CIVATE = {
    'osm:way:1546511293': 'Falesia di Civate - La Balconata',
    'osm:way:1546511296': 'Falesia di Civate - Settore dei Cinque',
}
INVENTORY_FILE = 'climbing-openclimbing-all-inventory-source-g0-v1.json'
OPENBETA_FILE = 'climbing-openbeta-routes-source-g0-v1.json'


def osm_sources(inv):
    return {row['id']: row for row in inv['records']}


def verify_osm_source_urls(rows):
    for key, row in rows.items():
        expected = 'https://www.openstreetmap.org/' + key.removeprefix('osm:').replace(':', '/')
        if (row.get('sourceUrl') != expected or row.get('sourceProvider') != 'osm'
                or row.get('sourceLicence') != 'ODbL-1.0'):
            raise ValueError(f'OSM alias, provider or licence inconsistent: {key}')


class AllClimbingDetailsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.inv=json.loads((ROOT/INVENTORY_FILE).read_text())
        cls.ob=json.loads((ROOT/OPENBETA_FILE).read_text())

    def test_all_italian_routes_crags_areas_are_in_same_audit(self):
        r=summarize(self.inv,self.ob)
        kinds = self.inv['sourceTypeCounts']
        self.assertEqual(r['osmRoutes'], kinds['route'])
        self.assertEqual(r['cragsAndAreas'], kinds['crag'] + kinds['area'])
        self.assertEqual(r['allBrowsableDossiers'], kinds['route'] + kinds['crag'] +
                         kinds['area'] + self.ob['recordCount'])
        sources = osm_sources(self.inv)
        verify_osm_source_urls(sources)
        for key, name in CIVATE.items():
            row = sources[key]
            self.assertEqual((row['name'], row['sourceKind'], row['qualityGate']), (name, 'crag', 'G0'))
            self.assertFalse(row['sectorIdentityVerified'])
            self.assertFalse(row['accessVerified'])
        self.assertGreaterEqual(r["osmRoutesWithGrade"],2627)
        self.assertGreaterEqual(r["osmRoutesWithLength"],1867)
        self.assertEqual(r["safetyOnsiteVerified"],0)
        self.assertEqual(r["inferredQuickdraws"],0)

    def test_immutable_civate_snapshot_and_current_identity_coverage(self):
        fixture = os.environ.get('CLIMBING_AUDIT_SNAPSHOT_ROOT')
        if not fixture:
            self.skipTest('Historical source files are materialized and verified in the dedicated CI workflow')
        fixture = Path(fixture)
        pinned = json.loads((fixture/INVENTORY_FILE).read_text())
        old_ob = json.loads((fixture/OPENBETA_FILE).read_text())
        historic = summarize(pinned, old_ob)
        # Exact afea... snapshot, after the addition of exactly two OSM crag IDs.
        self.assertEqual(pinned['sourceTypeCounts'], {'route': 3197, 'crag': 3141, 'area': 67, 'route_top': 18})
        self.assertEqual(old_ob['recordCount'], 64)
        self.assertEqual((historic['osmRoutes'], historic['cragsAndAreas'], historic['allBrowsableDossiers']),
                         (3197, 3208, 6469))
        expected, current = osm_sources(pinned), osm_sources(self.inv)
        self.assertEqual(sorted(expected.keys() - current.keys()), [])
        self.assertEqual(sorted(key for key, row in expected.items()
                                if row['sourceKind'] != current[key]['sourceKind']), [])
        old_ids = {row['id'] for row in old_ob['records']}
        present_ids = {row['id'] for row in self.ob['records']}
        self.assertEqual(sorted(old_ids - present_ids), [])

    def test_osm_source_alias_cannot_point_to_another_way(self):
        source = dict(osm_sources(self.inv)['osm:way:1546511293'])
        source['sourceUrl'] = 'https://www.openstreetmap.org/way/1546511296'
        with self.assertRaisesRegex(ValueError, 'alias'):
            verify_osm_source_urls({source['id']: source})

    def test_new_public_rock_orientation_elevation_height_are_retained(self):
        x=tagged_facts({
            "rock":"limestone","ele":"1250","height":"35",
            "climbing:orientation":"S","climbing:pitches":"2",
            "climbing:bolts":"7","access":"permissive",
            "wikidata":"Q123","wikimedia_commons":"File:Crag_Valley.jpg",
            "wikimedia_commons:path":"File:Route_line.png",
            "image":"https://commons.wikimedia.org/wiki/File:Crag_Valley.jpg",
            "mapillary":"123456789",
            "note":"Copyrighted description or personal data",
            "email":"private@example.org","contact:phone":"123",
        })
        self.assertEqual(x["rock"],"limestone")
        self.assertEqual(x["ele"],"1250")
        self.assertEqual(x["height"],"35")
        self.assertEqual(x["climbing:pitches"],"2")
        self.assertEqual(x["wikimedia_commons"],"File:Crag_Valley.jpg")
        self.assertEqual(x["wikimedia_commons:path"],"File:Route_line.png")
        self.assertEqual(x["image"],"https://commons.wikimedia.org/wiki/File:Crag_Valley.jpg")
        self.assertEqual(x["mapillary"],"123456789")
        self.assertNotIn("note",x)
        self.assertNotIn("email",x)
        self.assertNotIn("contact:phone",x)

    def test_additive_same_osm_source_tags_can_be_published_en_masse(self):
        old={"id":"osm:relation:40","name":"Falesia","qualityGate":"G0",
             "sourceKind":"crag",
             "sourceCheckedAt":"2026-11-20T12:00:00+00:00",
             "originalSourceTags":{"climbing:rock":"limestone"},
             "sourceGradeVariants":{}}
        fresh={**old,"sourceCheckedAt":"2026-11-29T12:00:00+00:00",
               "originalSourceTags":{"climbing:rock":"limestone",
                 "height":"35","ele":"800","climbing:orientation":"SW"}}
        out=merge_additive_source_tags(old,fresh)
        self.assertIsNotNone(out)
        self.assertEqual(out["originalSourceTags"]["height"],"35")
        self.assertEqual(out["sourceTagsCheckedAt"],fresh["sourceCheckedAt"])
        self.assertEqual(out["qualityGate"],"G0")
        merged,audit=preserve_previous(
            {"releaseChannel":"CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
             "seoIndexable":False,"individualPagesAllowed":False,"isPublishedG2":False,
             "generatedAt":fresh["sourceCheckedAt"],"records":[fresh]},
            {"releaseChannel":"CLIMBING_OSM_COMPLETE_SOURCE_INVENTORY_G0_V1",
             "seoIndexable":False,"individualPagesAllowed":False,"isPublishedG2":False,
             "generatedAt":old["sourceCheckedAt"],"recordCount":1,"records":[old]})
        self.assertEqual(merged["records"][0]["originalSourceTags"]["ele"],"800")
        self.assertEqual(audit["sourceTagsSafelyExtended"],1)
        self.assertEqual(audit["changedHeldForReview"],[])

    def test_changed_identifiers_or_source_values_go_to_review(self):
        old={"id":"osm:relation:40","name":"Falesia","sourceCheckedAt":"2026-11-20",
             "originalSourceTags":{"height":"35"},"sourceGradeVariants":{}}
        changed={**old,"name":"Altra falesia","originalSourceTags":{"height":"35"}}
        self.assertIsNone(merge_additive_source_tags(old,changed))
        changed={**old,"originalSourceTags":{"height":"42"}}
        self.assertIsNone(merge_additive_source_tags(old,changed))
        # A disappearing access/closure tag must NEVER be silently retained
        # as current or treated as a harmless source enrichment.
        changed={**old,"originalSourceTags":{}}
        self.assertIsNone(merge_additive_source_tags(old,changed))

    def test_media_refs_are_source_only_and_not_licensed_photo_claims(self):
        result=summarize(self.inv,self.ob)
        self.assertIn("cragsAreasWithCommonsReference",result)
        self.assertIn("osmRouteWithTopoSourceReference",result)
        self.assertIn("openBetaWithHistoricalFirstAscent",result)
        self.assertIn("openBetaWithSourceProtectionGrade",result)
        self.assertEqual(result["publishedG1"],0)
        self.assertEqual(result["publishedG2"],0)
        self.assertEqual(result["safetyOnsiteVerified"],0)

    def test_exact_denominators_fail_closed(self):
        bad={**self.inv,"records":self.inv["records"][:-1],
             "recordCount":len(self.inv["records"])-1}
        with self.assertRaises(ValueError):
            summarize(bad,self.ob)


if __name__=="__main__":unittest.main()
