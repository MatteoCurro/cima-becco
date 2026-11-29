"""Ferrata OSM physical-way source audit: no relation-wide fake ferrata graph."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from audit_ferrata_legacy_routes_g0_v1 import CHANNEL as LEGACY_CHANNEL
from audit_ferrata_osm_physical_ways_g0_v1 import (
    CHANNEL, api_url, physical_ferrata, parse_relation_full, run_audit,
    _component_groups,
)

FIXTURE = b'''<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6">
 <node id="1" lat="46.400" lon="11.700"/>
 <node id="2" lat="46.401" lon="11.701"/>
 <node id="3" lat="46.402" lon="11.702"/>
 <node id="4" lat="46.403" lon="11.703"/>
 <node id="5" lat="46.410" lon="11.711"/>
 <node id="6" lat="46.411" lon="11.712"/>
 <way id="10" timestamp="2026-10-03T12:00:00Z">
  <nd ref="1"/><nd ref="2"/>
  <tag k="highway" v="via_ferrata"/><tag k="via_ferrata_scale" v="3+"/>
 </way>
 <way id="11"><nd ref="2"/><nd ref="3"/>
  <tag k="highway" v="path"/><tag k="name" v="Approach only"/>
 </way>
 <way id="12"><nd ref="2"/><nd ref="4"/>
  <tag k="highway" v="path"/><tag k="via_ferrata_scale" v="2"/>
 </way>
 <way id="13"><nd ref="5"/><nd ref="6"/>
  <tag k="highway" v="via_ferrata"/><tag k="name" v="NOT A MEMBER"/>
 </way>
 <relation id="122" timestamp="2026-10-04T12:00:00Z">
  <member type="way" ref="10" role=""/>
  <member type="way" ref="11" role="approach"/>
  <member type="way" ref="12" role=""/>
  <tag k="type" v="route"/><tag k="route" v="via_ferrata"/>
  <tag k="name" v="Ferrata Magico Alverman"/>
  <tag k="via_ferrata_scale" v="5"/>
 </relation>
</osm>'''
POINT = {"lat":46.42,"lng":11.74}


def docs():
    official = {
        "releaseChannel":"FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1",
        "isPublished":True,
        "entities":[{
            "id":"cb-ferrata-0001",
            "slug":"magico-alverman-col-rodella",
            "name":"Via ferrata Magico Alverman al Col Rodella",
            "aliases":[],
            "geo":{"point":POINT},
            "sources":[{"url":"https://www.valgardena.it/it/outdoor/base/outdoor/rodella-magico-alverman/800053937/"}],
            "quality":{"gate":"G2","officialDocumentIdentityVerified":True},
        }],
    }
    legacy = {
        "releaseChannel":LEGACY_CHANNEL,"isPublished":False,
        "records":[{
            "sourceIds":{"osmRelation":"relation/122"},
            "sourceUrl":"https://www.openstreetmap.org/relation/122",
            "nameFromSource":"Ferrata Magico Alverman",
            "qualityGate":"G0",
            "evidence":"name_only",
        }],
    }
    return official,legacy


class FerrataPhysicalEvidenceTests(unittest.TestCase):
    def test_physical_way_tags_only_not_relation_type(self):
        self.assertTrue(physical_ferrata({"highway":"via_ferrata"}))
        self.assertTrue(physical_ferrata({"highway":"path","via_ferrata_scale":"0"}))
        self.assertTrue(physical_ferrata({"highway":"path","via_ferrata":"yes"}))
        self.assertFalse(physical_ferrata({"highway":"path","route":"via_ferrata"}))
        self.assertFalse(physical_ferrata({"highway":"path","name":"Via ferrata"}))
        self.assertFalse(physical_ferrata({"highway":"path","via_ferrata":"no"}))
        self.assertFalse(physical_ferrata({"highway":"path","via_ferrata_scale":"unknown"}))

    def test_relation_full_only_explicit_direct_member_segments(self):
        result = parse_relation_full(
            FIXTURE,relation_id="122",source_point=POINT,
            captured_at="2026-11-29T05:00:00+00:00",
        )
        self.assertEqual(result["relationDirectWayMembers"],3)
        self.assertEqual(result["physicalExplicitFerrataWayCount"],2)
        self.assertEqual(result["nonExplicitDirectWayCount"],1)
        self.assertEqual(result["nonExplicitDirectWayIdsNotRoute"],["11"])
        self.assertEqual([x["osmWayId"] for x in result["physicalWayEvidence"]],["10","12"])
        self.assertEqual(result["physicalWayComponentsBySharedNodeId"],[[10,12]])
        segment=result["physicalWayEvidence"][0]
        self.assertEqual(segment["wayTagsRelevant"]["via_ferrata_scale"],"3+")
        self.assertEqual(result["relationTagsRelevant"]["via_ferrata_scale"],"5")
        self.assertNotEqual(segment["wayTagsRelevant"]["via_ferrata_scale"],
                            result["relationTagsRelevant"]["via_ferrata_scale"])
        self.assertEqual(segment["geometry"]["type"],"LineString")
        self.assertEqual(segment["geometry"]["coordinates"],[[11.7,46.4],[11.701,46.401]])
        self.assertGreater(segment["lengthAsOSMPolylineM"],0)
        self.assertTrue(result["sourceReferencePointIsNotFerrataEntrance"])
        for key in ("wholeRouteGeometryAssembled","technicalStartEndVerified",
                    "osmToOfficialIdentityVerified","routingAllowed"):
            self.assertFalse(result[key])
        for seg in result["physicalWayEvidence"]:
            for key in ("isCompleteTechnicalFerrata","technicalEntranceVerified",
                        "technicalExitVerified","osmToOfficialIdentityVerified","navigable"):
                self.assertFalse(seg[key])

    def test_exact_osm_node_components_never_nearby_point_snap(self):
        self.assertEqual(_component_groups([
            {"osmWayId":"10","osmNodeIds":["1","2"]},
            {"osmWayId":"12","osmNodeIds":["3","4"]},
        ]),[[10],[12]])
        self.assertEqual(_component_groups([
            {"osmWayId":"10","osmNodeIds":["1","2"]},
            {"osmWayId":"12","osmNodeIds":["2","3"]},
        ]),[[10,12]])

    def test_fails_absent_way_missing_nodes_or_fake_relation_id(self):
        fake = FIXTURE.replace(b'<relation id="122"',b'<relation id="999"')
        with self.assertRaises(ValueError):
            parse_relation_full(fake,relation_id="122",source_point=POINT)
        missing = FIXTURE.replace(b'<node id="4" lat="46.403" lon="11.703"/>',b'')
        with self.assertRaises(ValueError):
            parse_relation_full(missing,relation_id="122",source_point=POINT)
        no_way = FIXTURE.replace(b'<way id="12">',b'<way id="99">')
        with self.assertRaises(ValueError):
            parse_relation_full(no_way,relation_id="122",source_point=POINT)
        with self.assertRaises(ValueError):
            parse_relation_full(FIXTURE,relation_id="122",source_point={"lat":0})
        with self.assertRaises(ValueError):
            parse_relation_full(b'<!DOCTYPE doc><osm></osm>',relation_id="122",source_point=POINT)

    def test_url_and_host_safety(self):
        self.assertEqual(api_url("122"),"https://api.openstreetmap.org/api/0.6/relation/122/full")
        for fake in ("0","-1","122/../../foo","https://evil.example/",""):
            with self.assertRaises(ValueError):api_url(fake)

    def test_first_party_name_match_is_only_a_hint(self):
        official,legacy=docs()
        report=run_audit(official,legacy,fetcher=lambda _:FIXTURE)
        self.assertEqual(report["releaseChannel"],CHANNEL)
        self.assertEqual(report["counts"]["reviewOnlyNamePairs"],1)
        self.assertEqual(report["counts"]["fetchedFullRelations"],1)
        self.assertEqual(report["counts"]["physicalExplicitWaySegments"],2)
        self.assertEqual(report["counts"]["pairsWithPhysicalWayEvidence"],1)
        self.assertEqual(report["counts"]["verifiedOfficialOsmCrosswalks"],0)
        self.assertEqual(report["newG1IdentityLinks"],0)
        self.assertEqual(report["newG2Dossiers"],0)
        self.assertEqual(report["newG3TechnicalRoutes"],0)
        self.assertFalse(report["isPublished"])
        self.assertFalse(report["routingAllowed"])
        self.assertFalse(report["isRouteGraph"])
        self.assertFalse(report["physicalWayReviewEvidence"][0]["osmToOfficialIdentityVerified"])

    def test_upstream_error_is_reported_without_geometry_assumption(self):
        official,legacy=docs()
        def inaccessible(url):
            raise OSError("source not available")
        report=run_audit(official,legacy,fetcher=inaccessible)
        self.assertEqual(report["counts"]["fetchedFullRelations"],0)
        self.assertEqual(report["counts"]["sourceFetchOrIntegrityErrors"],1)
        self.assertEqual(report["counts"]["physicalExplicitWaySegments"],0)
        self.assertFalse(report["sourceErrors"][0]["promoted"])

    def test_generic_route_without_way_tags_has_no_technical_geometry(self):
        source=FIXTURE.replace(b'<tag k="highway" v="via_ferrata"/>',
                              b'<tag k="highway" v="path"/>')
        source=source.replace(b'<tag k="via_ferrata_scale" v="3+"/>',b'')
        source=source.replace(b'<tag k="via_ferrata_scale" v="2"/>',b'')
        row=parse_relation_full(source,relation_id="122",source_point=POINT)
        self.assertEqual(row["physicalWayEvidence"],[])
        self.assertEqual(row["physicalExplicitFerrataWayCount"],0)
        self.assertEqual(row["nonExplicitDirectWayCount"],3)

    def test_source_provenance_checksum_stable_per_same_xml(self):
        a=parse_relation_full(FIXTURE,relation_id="122",source_point=POINT,captured_at="T")
        b=parse_relation_full(FIXTURE,relation_id="122",source_point=POINT,captured_at="T")
        self.assertEqual(json.dumps(a,sort_keys=True),json.dumps(b,sort_keys=True))
        self.assertEqual(len(a["sourceSha256"]),64)

    def test_real_osm_evidence_snapshot_is_anchored_but_not_promoted(self):
        snapshot=json.loads((ROOT/"data/snapshots/ferrata-osm-way-evidence-2026-11-29-g0.json").read_text(encoding="utf-8"))
        release=json.loads((ROOT/"public/data/atlas/ferrata-dossiers-v1.json").read_text(encoding="utf-8"))
        self.assertEqual(snapshot["qualityGate"],"G0")
        self.assertFalse(snapshot["isPublished"])
        self.assertFalse(snapshot["seoIndexable"])
        self.assertEqual(snapshot["officialG2DossiersScanned"],17)
        self.assertEqual(snapshot["reviewOnlySourceNamePairs"],3)
        self.assertEqual(snapshot["explicitWayTagsObserved"],4)
        self.assertEqual(snapshot["confirmedFerrataPhysicalCrosswalks"],0)
        indexed={d["slug"]:d for d in release["entities"]}
        expected={
            "amicizia-cima-sat":("3178524",{"37725543"}),
            "fausto-susatti-cima-capi":("2227233",{"76618437"}),
            "magico-alverman-col-rodella":("13281842",{"40883911","1408128234"}),
        }
        self.assertEqual(set(expected),{e["officialFerrataSlug"] for e in snapshot["entries"]})
        for e in snapshot["entries"]:
            slug=e["officialFerrataSlug"]
            rid,ids=expected[slug]
            self.assertEqual(e["officialFerrataId"],indexed[slug]["id"])
            self.assertEqual(e["officialSourceUrl"],indexed[slug]["sources"][0]["url"])
            self.assertEqual(e["osmRelationId"],rid)
            self.assertEqual(set(e["osmWayIdsWithExplicitPhysicalFerrataTag"]),ids)
            for key in ("claimedSameFerrataIdentity","technicalLineComplete",
                        "entranceVerified","exitVerified","approachOrReturnVerified",
                        "routingAllowed","closureVerified"):
                self.assertFalse(e[key],key)
            self.assertIn("ODbL",e["provenance"]["licence"])

    def test_no_more_than_bounded_review_pair_count(self):
        official,legacy=docs()
        for idx in range(124,137):
            record=deepcopy(legacy["records"][0])
            record["sourceIds"]["osmRelation"]=f"relation/{idx}"
            record["sourceUrl"]=f"https://www.openstreetmap.org/relation/{idx}"
            legacy["records"].append(record)
        with self.assertRaises(ValueError):
            run_audit(official,legacy,fetcher=lambda _:FIXTURE)


if __name__=="__main__":
    unittest.main()
