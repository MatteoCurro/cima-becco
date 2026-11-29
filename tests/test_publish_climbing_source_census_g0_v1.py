"""Climbing G0 public source-map publisher: fail-closed identity and replay."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scripts.import_climbing_areas_g0_v1 import normalize_batch
from scripts.publish_climbing_source_census_g0_v1 import (
    CHANNEL, build, merge_records, normalize, read_release,
)

TS = "2026-11-29T06:00:00+00:00"
UUID = "116e6d64-d6cc-4761-9af3-97c67b0a0b6f"


def osm():
    raw = {"elements":[{"type":"node","id":7001,"lat":45.91,"lon":10.92,
                        "tags":{"climbing":"crag","name":"Falesia campione",
                                "climbing:rock":"limestone","climbing:routes":"27"}}]}
    return normalize_batch(raw,None,TS)[0][0]


def ob():
    raw={"data":{"areas":[{"uuid":UUID,"area_name":"Falesia campione",
                          "metadata":{"lat":45.91,"lng":10.92},"pathTokens":["Italy"]}]}}
    return normalize_batch(None,raw,TS)[0][0]


class PublisherTests(unittest.TestCase):
    def test_strict_data_only_g0_release(self):
        release, audit = build([osm(), ob()], checked_at=TS)
        self.assertEqual(release["releaseChannel"], CHANNEL)
        self.assertEqual(release["recordCount"], 2)
        self.assertTrue(release["sourceOnlyCatalogue"])
        self.assertFalse(release["isPublishedG1"])
        self.assertFalse(release["isPublishedG2"])
        self.assertFalse(release["individualPagesAllowed"])
        self.assertFalse(release["seoIndexable"])
        self.assertEqual(audit["new"], 2)
        self.assertEqual({r["sourceProvider"] for r in release["records"]}, {"osm","openbeta"})
        self.assertEqual({r["qualityGate"] for r in release["records"]}, {"G0"})
        self.assertEqual(next(r for r in release["records"] if r["sourceProvider"]=="osm")["routesCountReported"],27)

    def test_common_name_and_coordinates_never_merge_sources(self):
        release, _ = build([osm(), ob()], checked_at=TS)
        self.assertEqual(len({r["id"] for r in release["records"]}), 2)
        self.assertEqual(len({r["name"] for r in release["records"]}), 1)

    def test_geo_and_access_fail_closed(self):
        r=osm()
        r["geo"]["point"]={"lat": 0, "lon": 0}
        self.assertEqual(normalize(r)[1], "out_of_alpine_scope")
        r=osm()
        r["geo"]["pointMethod"]="estimated_access_point"
        self.assertEqual(normalize(r)[1], "unverified_locator_method")

    def test_exclusion_of_editorial_or_unlicensed(self):
        for key,value in [
            ("slug","some-slug"),("editorialStatus","linked"),
            ("media",[{"url":"https://example.org/image.jpg"}])
        ]:
            r=osm()
            r[key]=value
            self.assertIsNone(normalize(r)[0])
        r=osm()
        r["source"]["licence"]="proprietary"
        self.assertEqual(normalize(r)[1],"licence_mismatch")

    def test_source_url_verified_not_arbitrary(self):
        r=osm()
        r["source"]["url"]="https://evil.example/osm/node/7001"
        self.assertEqual(normalize(r)[1],"invalid_provider_identity")

    def test_rejected_batch_no_publication(self):
        r=osm()
        r["name"]=""
        with self.assertRaises(ValueError):
            build([r],checked_at=TS)
        with self.assertRaises(ValueError):
            build([],checked_at=TS)

    def test_replays_idempotent_despite_refresh_timestamp(self):
        original, _=build([osm()],checked_at=TS)
        fresh=copy.deepcopy(osm())
        fresh["source"]["retrievedAt"]="2026-12-01T06:00:00+00:00"
        newer, audit=build([fresh],previous=original,checked_at="2026-12-01T06:00:00+00:00")
        self.assertEqual(original,newer)
        self.assertEqual(audit["new"],0)
        self.assertEqual(audit["unchanged"],1)

    def test_changed_source_record_requires_review_and_preserves_previous(self):
        release,_=build([osm()],checked_at=TS)
        changed=copy.deepcopy(osm())
        changed["name"]="Changed by source"
        new,audit=build([changed],previous=release,checked_at="2026-12-01T06:00:00+00:00")
        self.assertEqual(new,release)
        self.assertEqual(audit["changedHeldForReview"],1)

    def test_absent_previous_records_not_deleted(self):
        release,_=build([osm(),ob()],checked_at=TS)
        refreshed,audit=build([ob()],previous=release,checked_at="2026-12-01T06:00:00+00:00")
        self.assertEqual(refreshed,release)
        self.assertEqual(audit["notObservedRetained"],1)

    def test_duplicate_source_conflict_fails(self):
        first=osm()
        altered=copy.deepcopy(first)
        altered["name"]="Different name"
        with self.assertRaises(ValueError):
            build([first,altered],checked_at=TS)

    def test_cli_snapshot_replay_and_previous(self):
        root=Path(__file__).resolve().parents[1]
        script=root/"scripts/publish_climbing_source_census_g0_v1.py"
        with tempfile.TemporaryDirectory() as d:
            tmp=Path(d)
            src=tmp/"source.json"
            src.write_text(json.dumps({"schemaVersion":1,"records":[osm(),ob()]}))
            published=tmp/"release.json"
            audit=tmp/"audit.json"
            cmd=[sys.executable,str(script),"--input",str(src),"--output",str(published),
                 "--audit-output",str(audit),"--checked-at",TS]
            one=subprocess.run(cmd,capture_output=True,text=True,cwd=root)
            self.assertEqual(one.returncode,0,one.stderr)
            old=published.read_bytes()
            two=subprocess.run(cmd+["--previous",str(published)],capture_output=True,text=True,cwd=root)
            self.assertEqual(two.returncode,0,two.stderr)
            self.assertEqual(old,published.read_bytes())
            self.assertTrue(audit.exists())

    def test_unsafe_previous_release_rejected(self):
        r={"releaseChannel":CHANNEL,"sourceOnlyCatalogue":True,"seoIndexable":False,
           "records":[{"id":"x","qualityGate":"G2","seoIndexable":True,
                       "individualPageAllowed":True}]}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"bad.json"
            p.write_text(json.dumps(r))
            with self.assertRaises(ValueError):
                read_release(p)


if __name__ == "__main__":
    unittest.main()
