"""Offline deterministic QA for the scheduled CAI release-stage watcher."""
from datetime import datetime, timedelta, timezone
import unittest

from scripts.monitor_cai_progress_v1 import decision, G0, G2, SITE, CAI_BRANCH, G0_RENEW, G2_AUDIT

NOW=datetime(2026,11,29,10,0,tzinfo=timezone.utc)

def run(name, id, status="completed", conclusion="success", minutes=30, branch=None):
    return {"name":name,"id":id,"status":status,"conclusion":conclusion,
            "head_branch": branch or (CAI_BRANCH if name != SITE else "main"),
            "created_at":(NOW-timedelta(minutes=minutes)).isoformat()}

class CaischedulerTests(unittest.TestCase):
    def test_no_runs_never_dispatches(self):
        self.assertEqual(decision([], NOW)["action"],"wait")
    def test_full_completed_gates_dispatch(self):
        result=decision([run(G0,111),run(G2,222)],NOW)
        self.assertEqual(result["action"],"dispatch_g1")
        self.assertEqual(result["g0RunId"],"111")
    def test_failed_or_pending_gate_does_not_dispatch(self):
        self.assertEqual(decision([run(G0,111,conclusion="failure"),run(G2,222)],NOW)["action"],"blocked")
        self.assertEqual(decision([run(G0,111,status="in_progress",conclusion=None),run(G2,222)],NOW)["action"],"wait")
    def test_completed_national_g0_survives_newer_redundant_queue(self):
        runs=[run(G0,111,minutes=30),run(G0,999,status="queued",
                  conclusion=None,minutes=1),run(G2,222,minutes=20)]
        result=decision(runs,NOW)
        self.assertEqual(result["action"],"dispatch_g1")
        self.assertEqual(result["g0RunId"],"111")

    def test_completed_g2_survives_newer_redundant_queue(self):
        runs=[run(G0,111,minutes=30),run(G2,222,minutes=20),
              run(G2,888,status="queued",conclusion=None,minutes=1)]
        result=decision(runs,NOW)
        self.assertEqual(result["action"],"dispatch_g1")
        self.assertEqual(result["g0RunId"],"111")

    def test_in_progress_site_does_not_duplicate(self):
        runs=[run(G0,111),run(G2,222),run(SITE,333,status="in_progress",conclusion=None,minutes=5)]
        self.assertEqual(decision(runs,NOW)["action"],"wait")
    def test_completed_site_hands_off_to_editorial(self):
        runs=[run(G0,111),run(G2,222),run(SITE,333,minutes=5)]
        self.assertEqual(decision(runs,NOW)["action"],"complete")
    def test_daily_retry_still_has_held_national_g0(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=1500)]
        action=decision(runs,NOW,g0_held=378)
        self.assertEqual(action["action"],"dispatch_g1")
        self.assertEqual(action["g0RunId"],"111")
        self.assertEqual(action["g0Held"],378)
    def test_no_daily_retry_when_full_national_g1_identity_complete(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=1500)]
        self.assertEqual(decision(runs,NOW,g0_held=0)["action"],"complete")
    def test_no_daily_retry_on_unverified_or_recent_public_coverage(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=1500)]
        self.assertEqual(decision(runs,NOW)["action"],"complete")
        recent=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
                run(SITE,333,minutes=30)]
        self.assertEqual(decision(recent,NOW,g0_held=378)["action"],"complete")
    def test_failing_site_does_not_run_loop(self):
        runs=[run(G0,111),run(G2,222),run(SITE,333,conclusion="failure",minutes=5)]
        self.assertEqual(decision(runs,NOW)["action"],"blocked")
    def test_stale_site_will_be_rechecked(self):
        runs=[run(G0,111,minutes=20),run(G2,222,minutes=19),run(SITE,333,minutes=45)]
        self.assertEqual(decision(runs,NOW)["action"],"dispatch_g1")

    def test_six_hour_g1_refetch_of_remaining_cai_identities(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=361)]
        self.assertEqual(decision(runs,NOW,g0_held=378,g1_noindex=121)['action'],'dispatch_g1')
    def test_new_successful_official_g0_replaces_expiring_original(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=120),
              run(G0_RENEW,444,minutes=30,branch='main')]
        response=decision(runs,NOW,g0_held=378,g1_noindex=121)
        self.assertEqual(response['action'],'dispatch_g1')
        self.assertEqual(response['g0RunId'],'444')
    def test_pending_renewal_does_not_displace_valid_official_g0(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(G0_RENEW,444,status='in_progress',conclusion=None,minutes=5,branch='main')]
        self.assertEqual(decision(runs,NOW,g0_held=378)['g0RunId'],'111')
    def test_scheduled_g2_can_run_without_any_new_g1_promotion(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=60),
              run(G2_AUDIT,555,minutes=250,branch='main')]
        result=decision(runs,NOW,g0_held=378,g1_noindex=121)
        self.assertEqual(result['action'],'dispatch_g2')
    def test_recent_g2_does_not_repeat_on_ten_minute_monitor_tick(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=60),
              run(G2_AUDIT,555,minutes=30,branch='main')]
        self.assertEqual(decision(runs,NOW,g0_held=378,g1_noindex=121)['action'],'complete')
    def test_pending_g2_prevents_duplicate_audit(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=60),
              run(G2_AUDIT,555,status='in_progress',conclusion=None,minutes=5,branch='main')]
        self.assertEqual(decision(runs,NOW,g0_held=378,g1_noindex=121)['action'],'wait')
    def test_failed_g2_backoff_protects_official_site(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=60),
              run(G2_AUDIT,555,conclusion='failure',minutes=30,branch='main')]
        self.assertEqual(decision(runs,NOW,g0_held=378,g1_noindex=121)['action'],'blocked')
    def test_completed_all_verified_g2_stops_enrichment(self):
        runs=[run(G0,111,minutes=2000),run(G2,222,minutes=1900),
              run(SITE,333,minutes=60)]
        self.assertEqual(decision(runs,NOW,g0_held=0,g1_noindex=0)['action'],'complete')
if __name__=="__main__":
    unittest.main()
