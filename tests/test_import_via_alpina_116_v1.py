"""Modern Via Alpina source edition: 116 independent factual stages, no GPX fiction."""
import json,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_via_alpina_116_v1 as va
import assemble_treks as asm
CONF=json.loads(va.REGISTRY.read_text(encoding="utf-8"))

def index_html():
    html=["<article><h1>(New) Via Alpina stage by stage</h1>"]
    for number in range(1,117):
        part=1 if number<=55 else 2 if number<=82 else 3
        title=f"VA{part} Stage {number}: Rifugio {number} to Rifugio {number+1}"
        html.append(f"<h3>{title}</h3>")
        html.append(f"<p>{12+(number%10)+.5:.1f} km · {400+number} m ascent · {300+number} m descent</p>")
        html.append(f"<p>Independent route description of this day.</p>")
    return ("".join(html)+"</article>").encode()

def current_source_html():
    stages=["<div data-embed-tab=\"stages\"><div class=\"stage-list\">"]
    for n in range(1,117):
        stages.append(
            f'<div class="stage" id="stage-{n}">'
            f'<h3 class="stage-head"><img src="/flags/it.png">Stage {n}: Rifugio {n} to Rifugio {n+1}</h3>'
            f'<div class="stage-stats"><strong><span class="u">13.5 km</span></strong>'
            f' · <strong><span>451 m</span></strong> ascent · '
            f'<strong><span>351 m</span></strong> descent</div></div>'
        )
    return ("".join(stages)+"</div></div>").encode()


class ViaAlpinaStages(unittest.TestCase):
    def test_116_source_facts_sections_unique_ids_and_metadata(self):
        stages=va.source_stages(index_html(),CONF)
        self.assertEqual(len(stages),116)
        self.assertEqual(len({x["sourceStageId"] for x in stages}),116)
        self.assertTrue(all(x["detailVerified"] for x in stages))
        self.assertEqual(stages[0]["sourceStageId"],"VA26 001")
        self.assertEqual(stages[55]["sourceEditionSection"],"VA2")
        self.assertEqual(stages[-1]["sourceEditionSection"],"VA3")
        self.assertTrue(all(x["sourcePublisherIsOfficial"] is False for x in stages))
        self.assertTrue(all(not x.get("gpxUrl") for x in stages))
        self.assertTrue(all("geometryPath" not in x for x in stages))
        self.assertEqual(stages[-1]["number"],116)
        self.assertEqual(stages[0]["reportedGainM"],401)

    def test_current_publisher_markup_116_stage_cards_not_navigational_anchors(self):
        rows=va.source_stages(current_source_html(),CONF)
        self.assertEqual(len(rows),116)
        self.assertTrue(all(x["detailVerified"] for x in rows))
        self.assertEqual(rows[0]["reportedDistanceKm"],13.5)
        self.assertEqual(rows[-1]["reportedLossM"],351)
        self.assertFalse(any(x.get("gpxUrl") for x in rows))
        corrupt=current_source_html().replace(
            b'<div class="stage" id="stage-56">',b'<div class="stage" id="stage-55">')
        with self.assertRaisesRegex(ValueError,"116 independent"):
            va.source_stages(corrupt,CONF)
        wrong=current_source_html().replace(
            b'451 m</span></strong> ascent',b'unknown m</span></strong> ascent',1)
        rec=va.source_stages(wrong,CONF)
        self.assertFalse(rec[0]["detailVerified"])
        self.assertTrue(rec[1]["detailVerified"])

    def test_duplicate_missing_wrong_stages_fail_closed(self):
        with self.assertRaisesRegex(ValueError,"116"):
            va.source_stages(index_html().replace(b"VA3 Stage 116:",b"New Stage 116:"),CONF)
        with self.assertRaisesRegex(ValueError,"numbered series"):
            va.source_stages(index_html().replace(b"VA3 Stage 116:",b"VA3 Stage 115:"),CONF)

    def test_missing_one_metric_stays_g0_and_no_phantom_geometry(self):
        html=index_html().replace(b"13.5 km",b"unknown km",1)
        rows=va.source_stages(html,CONF)
        self.assertFalse(rows[0]["detailVerified"])
        self.assertIsNone(rows[0]["reportedDistanceKm"])
        self.assertIsNone(rows[0]["reportedGainM"])
        self.assertTrue(rows[0]["sourceReviewRequired"])
        self.assertTrue(rows[1]["detailVerified"])

    def test_source_failure_preserves_only_existing_verified_cache(self):
        def offline(url):raise OSError("provider down")
        first=va.source_stages(index_html(),CONF)[0]
        rows,issues=va.run(offline,cached={"via-alpina":[first]})
        self.assertEqual(len(rows["via-alpina"]),1)
        self.assertEqual(len(issues),1)
        rows,issues=va.run(offline)
        self.assertFalse(rows)
        self.assertEqual(len(issues),1)

    def test_real_ci_upstream_js_challenge_preserves_cache_and_never_forges_g1(self):
        challenge=(b'<!DOCTYPE html><html lang="en"><head>'
                   b'<script nonce="example">window.location.reload()</script>'
                   b'<title>One moment, please...</title></head></html>')
        self.assertTrue(va.looks_like_upstream_js_challenge(challenge))
        prior=[{**stage,"sourceLastVerifiedOn":"2025-01-01"}
               for stage in va.source_stages(current_source_html(),CONF)]
        result,issues=va.run(lambda _:challenge,cached={"via-alpina":prior})
        self.assertEqual(len(result["via-alpina"]),116)
        self.assertTrue(issues)
        self.assertFalse(any(row.get("gpxUrl") for row in result["via-alpina"]))
        result,issues=va.run(lambda _:challenge)
        self.assertFalse(result)
        self.assertIn("JavaScript",issues[0])

    def test_source_card_transport_recovers_only_original_verified_publisher_page(self):
        challenge=(b'<!DOCTYPE html><html lang="en"><head>'
                   b'<script nonce="example">window.location.reload()</script>'
                   b'<title>One moment, please...</title></head></html>')
        looked=[]
        def source_browser(url):
            looked.append(url)
            return current_source_html()
        result,issues=va.run(lambda _:challenge,browser_fetcher=source_browser)
        self.assertFalse(issues,issues)
        self.assertEqual(len(result["via-alpina"]),116)
        self.assertTrue(all(row["detailVerified"] for row in result["via-alpina"]))
        self.assertTrue(all(row["sourceFetchTransport"]==
            "publisher_direct_browser_user_agent_retry" for row in result["via-alpina"]))
        self.assertEqual(looked,[CONF["sourceUrl"]])
        self.assertFalse(any(row.get("gpxUrl") for row in result["via-alpina"]))

    def test_atlas_116_page_entities_have_provenance_and_no_false_gpx(self):
        base=asm.build([],json.loads(asm.REGISTRY.read_text()),
                       json.loads(asm.STAGES.read_text()))
        items=va.source_stages(index_html(),CONF)
        result=asm._attach_official_harvest(base,{
            "schemaVersion":"1.0","projects":{"via-alpina":items},"tracks":{}})
        p=next(x for x in result if x["slug"]=="via-alpina")
        self.assertEqual(len(p["documentedStages"]),116)
        self.assertEqual(p["documentedStages"][0]["nextStageSlug"],"tappa-via-alpina-002")
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"]
                             for x in p["documentedStages"]))
        self.assertTrue(all("TrailLegs" in x["sourceProvider"]
                            for x in p["documentedStages"]))

if __name__=="__main__":
    unittest.main()
