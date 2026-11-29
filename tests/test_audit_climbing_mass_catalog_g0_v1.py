"""Integration checks against the complete published G0 source inventory."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

from scripts.audit_climbing_mass_catalog_g0_v1 import ROOT, audit


class MassClimbingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.inventory=json.loads((ROOT/"climbing-openclimbing-all-inventory-source-g0-v1.json").read_text())
        cls.openbeta=json.loads((ROOT/"climbing-openbeta-routes-source-g0-v1.json").read_text())

    def test_all_source_entities_have_unique_dossier_links(self):
        report=audit(self.inventory,self.openbeta)
        self.assertEqual(report["allRouteDossiers"],
                         report["osmKindCounts"]["route"]+report["openbetaRoutes"])
        self.assertEqual(report["allBrowsableDossiers"],
                         report["allRouteDossiers"]+report["allPlaceDossiers"])
        self.assertGreaterEqual(report["allBrowsableDossiers"],6467)
        self.assertTrue(report["allIndividualLinksUnique"])
        self.assertEqual(report["publishedG1"],0)
        self.assertEqual(report["publishedG2"],0)
        self.assertEqual(report["seoPagesCreated"],0)

    def test_truncated_release_cannot_be_accepted_as_all_routes(self):
        bad=deepcopy(self.inventory)
        bad["records"]=[r for r in bad["records"] if r["sourceKind"]!="route"]
        bad["recordCount"]=len(bad["records"])
        bad["sourceTypeCounts"]["route"]=0
        with self.assertRaises(ValueError):
            audit(bad,self.openbeta)

    def test_duplicate_source_identity_is_not_a_second_route(self):
        bad=deepcopy(self.inventory)
        bad["records"].append(deepcopy(bad["records"][0]))
        bad["recordCount"]+=1
        bad["sourceTypeCounts"][bad["records"][0]["sourceKind"]]+=1
        with self.assertRaises(ValueError):
            audit(bad,self.openbeta)

    def test_openbeta_never_automatically_inherits_osm_parent(self):
        bad=deepcopy(self.openbeta)
        bad["records"][0]["parentSourceId"]="osm:relation:123"
        with self.assertRaises(ValueError):
            audit(self.inventory,bad)

    def test_noindex_g0_gates_are_hard_requirements(self):
        bad=deepcopy(self.inventory)
        bad["seoIndexable"]=True
        with self.assertRaises(ValueError):
            audit(bad,self.openbeta)


if __name__=="__main__":
    unittest.main()
