"""Source-isolated G0 release: one dead provider never drops the good provider."""
import json
from pathlib import Path
import tempfile
import unittest

from scripts.release_climbing_sources_g0_v1 import run_release

TS="2026-11-29T06:00:00+00:00"
OSM={"elements":[{"type":"node","id":2049,"lat":45.91,"lon":10.94,
                  "tags":{"climbing":"crag","name":"Falesia test",
                          "climbing:rock":"limestone"}}]}
OB={"data":{"areas":[{"uuid":"116e6d64-d6cc-4761-9af3-97c67b0a0b6f",
                      "area_name":"Area test", "pathTokens":["Italy"],
                      "metadata":{"lat":45.91,"lng":10.94}}]}}


def make_fixture(root,osm=True,openbeta=True):
    f=root/"fixtures"
    f.mkdir()
    if osm:
        (f/"osm_arco_sarca.json").write_text(json.dumps(OSM))
    if openbeta:
        (f/"ob_00000.json").write_text(json.dumps(OB))
    return f


def launch(root,fixture,**kw):
    options=dict(root=root/"build",public_file=root/"public"/"release.json",
                 fixture_dir=fixture,checked_at=TS,osm_cells="arco_sarca",
                 openbeta_pages=1,page_size=1,min_osm=1,min_openbeta=1)
    options.update(kw)
    return run_release(**options)


class ProviderIsolationTests(unittest.TestCase):
    def test_both_sources_complete_publish_g0_only(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            release,audit=launch(home,fixture)
            self.assertEqual(release["recordCount"],2)
            self.assertEqual(audit["successfulProviders"],2)
            self.assertFalse(audit["partialProviderAvailability"])
            self.assertEqual(release["isPublishedG2"],False)
            self.assertEqual({r["sourceProvider"] for r in release["records"]},
                             {"osm","openbeta"})
            self.assertTrue(all(r["qualityGate"]=="G0" and
                                not r["individualPageAllowed"] for r in release["records"]))

    def test_osm_down_openbeta_release_still_works(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home,osm=False)
            release,audit=launch(home,fixture)
            self.assertEqual(release["recordCount"],1)
            self.assertEqual(release["records"][0]["sourceProvider"],"openbeta")
            self.assertEqual(audit["successfulProviders"],1)
            self.assertEqual(audit["providerFailures"][0]["provider"],"osm")
            self.assertTrue(audit["partialProviderAvailability"])

    def test_openbeta_down_osm_release_still_works(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home,openbeta=False)
            release,audit=launch(home,fixture)
            self.assertEqual(release["recordCount"],1)
            self.assertEqual(release["records"][0]["sourceProvider"],"osm")
            self.assertEqual(audit["providerFailures"][0]["provider"],"openbeta")

    def test_both_down_does_not_touch_previous(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            release,_=launch(home,fixture)
            previous=(home/"public"/"release.json").read_bytes()
            for p in fixture.glob("*.json"):
                p.unlink()
            with self.assertRaises(RuntimeError):
                launch(home,fixture)
            self.assertEqual(previous,(home/"public"/"release.json").read_bytes())
            audit=json.loads((home/"build"/"release-audit.json").read_text())
            self.assertEqual(audit["status"],"blocked_no_complete_provider")

    def test_earlier_openbeta_does_not_disappear_when_later_osm_only(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            first,_=launch(home,fixture)
            (fixture/"ob_00000.json").unlink()
            second,audit=launch(home,fixture)
            self.assertEqual(first,second)
            self.assertEqual(audit["previousCount"],2)
            self.assertEqual(audit["successfulProviders"],1)

    def test_previous_changed_osm_fact_never_silently_overwritten(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            previous,_=launch(home,fixture)
            changed=json.loads((fixture/"osm_arco_sarca.json").read_text())
            changed["elements"][0]["tags"]["name"]="Changed name"
            (fixture/"osm_arco_sarca.json").write_text(json.dumps(changed))
            after,audit=launch(home,fixture)
            self.assertEqual(previous,after)
            self.assertEqual(audit["changedHeldForReview"],1)

    def test_failed_cell_keeps_only_complete_neighbour_cell(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            # The missing Val di Mello cell is rejected; Arco is separately
            # complete and must survive beside OpenBeta.
            release,audit=run_release(
                root=home/"build",public_file=home/"public"/"release.json",
                fixture_dir=fixture,checked_at=TS,
                osm_cells="arco_sarca,val_di_mello",openbeta_pages=1,
                page_size=1,min_osm=1,min_openbeta=1)
            self.assertEqual(release["recordCount"],2)
            self.assertEqual({r["sourceProvider"] for r in release["records"]},
                             {"osm","openbeta"})
            self.assertEqual(audit["successfulOsmCells"],["arco_sarca"])
            self.assertFalse(audit["osmCoverageCompleteForRequestedCells"])
            self.assertTrue(audit["partialProviderAvailability"])
            self.assertEqual(audit["providerFailures"][0]["scope"],"val_di_mello")


    def test_osm_cell_survives_when_openbeta_and_neighbour_are_down(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home,openbeta=False)
            release,audit=run_release(
                root=home/"build",public_file=home/"public"/"release.json",
                fixture_dir=fixture,checked_at=TS,
                osm_cells="arco_sarca,val_di_mello",openbeta_pages=1,
                page_size=1,min_osm=1,min_openbeta=1)
            self.assertEqual(release["recordCount"],1)
            self.assertEqual(release["records"][0]["sourceProvider"],"osm")
            self.assertEqual(audit["successfulProviders"],1)
            self.assertEqual(len(audit["providerFailures"]),2)

    def test_overlapping_osm_cells_deduplicate_same_source_identity(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            (fixture/"osm_val_di_mello.json").write_text(json.dumps(OSM))
            release,audit=run_release(
                root=home/"build",public_file=home/"public"/"release.json",
                fixture_dir=fixture,checked_at=TS,
                osm_cells="arco_sarca,val_di_mello",openbeta_pages=1,
                page_size=1,min_osm=1,min_openbeta=1)
            self.assertEqual(release["recordCount"],2)
            self.assertTrue(audit["osmCoverageCompleteForRequestedCells"])
            osm=[p for p in audit["providers"] if p["provider"]=="osm"][0]
            self.assertEqual(osm["duplicateIdsBetweenBatches"],1)
            self.assertEqual(osm["acceptedG0"],1)

    def test_conflicting_osm_source_id_across_cells_is_not_promoted(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            conflicting=json.loads(json.dumps(OSM))
            conflicting["elements"][0]["tags"]["name"]="Conflicting source name"
            (fixture/"osm_val_di_mello.json").write_text(json.dumps(conflicting))
            release,audit=run_release(
                root=home/"build",public_file=home/"public"/"release.json",
                fixture_dir=fixture,checked_at=TS,
                osm_cells="arco_sarca,val_di_mello",openbeta_pages=1,
                page_size=1,min_osm=1,min_openbeta=1)
            self.assertEqual(release["recordCount"],1)
            self.assertEqual(release["records"][0]["sourceProvider"],"openbeta")
            self.assertEqual(audit["providerFailures"][0]["scope"],"cross_cell_identity")
            self.assertFalse(audit["osmCoverageCompleteForRequestedCells"])

    def test_bad_osm_cell_does_not_replace_prior_valid_source_records(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            earlier,_=launch(home,fixture)
            previous=(home/"public"/"release.json").read_bytes()
            (fixture/"osm_arco_sarca.json").unlink()
            next_release,audit=run_release(
                root=home/"build",public_file=home/"public"/"release.json",
                fixture_dir=fixture,checked_at=TS,
                osm_cells="arco_sarca,val_di_mello",openbeta_pages=1,
                page_size=1,min_osm=1,min_openbeta=1)
            self.assertEqual(next_release,earlier)
            self.assertEqual((home/"public"/"release.json").read_bytes(),previous)
            self.assertEqual(audit["successfulOsmCells"],[])

    def test_invalid_scope_stops_before_writing(self):
        with tempfile.TemporaryDirectory() as d:
            home=Path(d);fixture=make_fixture(home)
            with self.assertRaises(ValueError):
                launch(home,fixture,osm_cells="unmapped_falesia")
            self.assertFalse((home/"public"/"release.json").exists())


if __name__=="__main__":
    unittest.main()
