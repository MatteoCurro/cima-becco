"""Regression: captured rock/length/bolts must survive the parser→G1→national combiner."""
import unittest
from scripts.import_cragguide_hierarchy_v1 import parse_page
from scripts.reconcile_cragguide_curated_stage_v1 import stage
from scripts.combine_curated_climbing_batch_v1 import approved_shape, combine

SITE="https://crag.guide/crags/rocca-pendice"
SECTOR=SITE+"/dinamiche"
UUID="992f347a-c640-4b8c-ba8e-2506eb1778c8"
ROUTE_ID="cragguide:route:"+UUID
SITE_ID="cragguide:/crags/rocca-pendice"
SECTOR_ID=SITE_ID+"/dinamiche"


def example():
    root=f"""<h1>Rocca Pendice climbing</h1>
    <p>Coordinates 45.3383, 11.6902</p>
    <p data-rock-type="trachite">Trachite</p>
    <a href="/crags/rocca-pendice/dinamiche">Dinamiche</a>"""
    leaf=f"""<h1>Dinamiche, Rocca Pendice</h1><h2>Routes · 1</h2>
    <div data-route-row="true"><button aria-describedby="widget-route-{UUID}">
      <span class="break-words font-bold text-foreground">Dinosauri</span>
      <span data-route-grade>5b</span><span data-route-meta>
      <span>27 m</span><span>8 bolts</span><span>2 pitches</span>
      <span>14 ascents</span></span></button></div>"""
    site=parse_page(root,SITE)["entity"]
    sector=parse_page(leaf,SECTOR,SITE)
    source={
       "schema":"cimabecco.cragguide-recursive-source-snapshot.g0.v1",
       "status":"source_only_snapshot_complete",
       "indexSha256":"pilot:technical-fields",
       "shard":0,"shards":1,
       "pages":{SITE_ID:{"status":"parsed"},SECTOR_ID:{"status":"parsed"}},
       "records":{SITE_ID:site,SECTOR_ID:sector["entity"],
                  ROUTE_ID:sector["routes"][0]},
       "issues":[]}
    return source

class TestSourceToRelease(unittest.TestCase):
    def test_e2e_keeps_all_verified_facts(self):
        source=example()
        raw=source["records"][ROUTE_ID]
        self.assertEqual((raw["lengthReportedM"],raw["boltsCountReported"],raw["pitchesReported"]),(27,8,2))
        self.assertEqual(source["records"][SITE_ID]["rockTypeReported"],"Trachite")
        staging=stage(source)
        a=staging["audit"]
        self.assertEqual(a["approvedCandidateCount"],3)
        by_id={r["id"]:r for r in staging["approvedCandidates"]}
        route=by_id[ROUTE_ID]
        self.assertEqual((route["lengthReportedM"],route["boltsCountReported"],route["pitchesReported"]),(27,8,2))
        self.assertEqual(by_id[SITE_ID]["rockTypeReported"],"Trachite")
        self.assertEqual(route["factProvenance"]["boltsCountReported"]["sourceProvider"],"cragguide")
        self.assertTrue(all(approved_shape(r) for r in staging["approvedCandidates"]))
        baseline={"schema":"cimabecco.climbing-curated-public.v1",
                  "qualityGate":"G1","publicationEnabled":True,
                  "seoIndexable":False,
                  "heldForPrivateReviewCount":0,"records":staging["approvedCandidates"]}
        published, audit=combine(baseline,[],{"review":0},"pilot:technical-fields")
        self.assertEqual(audit["added"],0)
        self.assertEqual(published["records"][0]["rockTypeReported"],"Trachite")
    def test_malformed_spit_is_not_a_number(self):
        source=example()
        source["records"][ROUTE_ID]["boltsCountReported"]="yes"
        staging=stage(source)
        self.assertEqual(staging["audit"]["approvedCandidateCount"],2)
        self.assertEqual(staging["audit"]["requiresPrivateReviewCount"],1)
    def test_missing_aria_recovers_real_uuid_from_explicit_id(self):
        html=(f'<h1>Dinamiche</h1><h2>Routes · 1</h2>'
              f'<div data-route-row="true" data-route-uuid="{UUID}">'
              f'<button aria-describedby="not-a-uuid">'
              f'<span class="break-words font-bold text-foreground">Dinosauri</span>'
              f'<span data-route-grade>5b</span>'
              f'<span data-route-meta><span>27 m</span></span>'
              f'</button></div>')
        result=parse_page(html,SECTOR,SITE)
        r=result["routes"][0]
        self.assertEqual(r["sourceRouteUuid"],UUID)
        self.assertTrue(r["identityConfirmed"])
        self.assertEqual(r["sourceEvidence"]["sourceRouteUuidMethod"],
                         "explicit_html_id_or_route_link")

    def test_missing_aria_recovers_real_uuid_from_route_link(self):
        html=(f'<h1>Dinamiche</h1><h2>Routes · 1</h2>'
              f'<div data-route-row="true">'
              f'<a href="/routes/{UUID}">Dinosauri</a>'
              f'<button aria-describedby="not-a-uuid">'
              f'<span class="break-words font-bold text-foreground">Dinosauri</span>'
              f'<span data-route-grade>5b</span></button></div>')
        result=parse_page(html,SECTOR,SITE)
        self.assertEqual(result["routes"][0]["sourceRouteUuid"],UUID)

    def test_conflicting_uuid_sources_stay_provisional(self):
        other="11111111-2222-3333-4444-555555555555"
        html=(f'<h1>Dinamiche</h1><h2>Routes · 1</h2>'
              f'<div data-route-row="true" data-route-uuid="{UUID}">'
              f'<a href="/routes/{other}">Dinosauri</a>'
              f'<button aria-describedby="not-a-uuid">'
              f'<span class="break-words font-bold text-foreground">Dinosauri</span>'
              f'<span data-route-grade>5b</span></button></div>')
        result=parse_page(html,SECTOR,SITE)
        r=result["routes"][0]
        self.assertIsNone(r["sourceRouteUuid"])
        self.assertFalse(r["identityConfirmed"])

    def test_route_count_does_not_become_bolts(self):
        source=example()
        row=source["records"][ROUTE_ID]
        row["boltsCountReported"]=None
        self.assertEqual(row["lengthReportedM"],27)
        self.assertIsNone(row["boltsCountReported"])

if __name__=="__main__":
    unittest.main()
