"""G2 national source audit covers all G1, keeps existing G2 and blocks false evidence."""
import copy
import unittest

from scripts.aggregate_cai_history_board_g2_v1 import reconcile


ROOT="https://organizzazione.cai.it/sez-vicenza/"
AT="2026-11-29T10:00:00+00:00"

def fixtures():
    g1=[]
    for i in range(101):
        g1.append({
            "organizationId":f"org:cai:sezione:{9000000+i}",
            "name":f"SEZIONE {i}",
            "quality":{"gate":"G1", "identityVerified":True, "headOfficeVerified":True,
                       "seoIndexable":False},
            "verifiedHomepage":{"url":ROOT},
            "facts":{"foundationYearReported":{"value":1875}},
        })
    g2=[{"organizationId":f"org:cai:sezione:{8000000+i}",
         "quality":{"gate":"G2"}} for i in range(3)]
    release={"releaseChannel":"CAI_ORGANIZATIONS_G1_G2","isPublished":True,
             "releaseAudit":{"g0HeldOutsidePublic":429},"entities":g1+g2}
    proof={
        "organizationId":g1[0]["organizationId"], "identityName":g1[0]["name"],
        "identityVerified":True,"headOfficeConfirmed":True,
        "officialSiteVerified":True, "historyFactsVerified":True,
        "sourceUrl":ROOT, "checkedAt":AT,
        "boardLinks":[{"kind":"news","sourceUrl":ROOT+"news/"},
                      {"kind":"courses","sourceUrl":ROOT+"corsi/"}],
        "boardItems":[],"courseListings":[],"organizationEvents":[],
        "media":[],"relations":[],
        "editorial":{"authoredOriginal":True,
                     "sourceUrl":ROOT+"storia/","checkedAt":AT,
                     "description":"La storia della sezione e la sede legale documentate da fonti istituzionali. "*8}
    }
    records=[{"organizationId":e["organizationId"],"status":"no_independent_dated_section_history",
              "evidence":None} for e in g1]
    records[0]={"organizationId":g1[0]["organizationId"],
                "status":"source_verified_g2_editorial_candidate",
                "foundingYearIndependentlyMatched":1875,
                "evidence":proof}
    shards=[{"schemaVersion":"CAI_G2_OFFICIAL_HISTORY_BOARD_SHARD_V1",
             "publishAllowed":False,"reviewOnly":True,
             "sourceCount":len(records),"records":records}]
    return release,shards


class G2NationalAuditTests(unittest.TestCase):
    def test_one_g2_candidate_and_all_g1_accounted(self):
        report=reconcile(*fixtures())
        self.assertEqual(report["report"]["g1Crawled"],101)
        self.assertEqual(report["report"]["previousG2Preserved"],3)
        self.assertEqual(report["report"]["sourceVerifiedG2Candidates"],1)
        self.assertEqual(report["report"]["remainingG1Review"],100)
        self.assertFalse(report["report"]["published"])
        self.assertEqual(len(report["evidence"]["organizations"]),1)

    def test_fails_on_duplicate_source_row(self):
        release,shards=fixtures()
        shards[0]["records"][1]=copy.deepcopy(shards[0]["records"][0])
        with self.assertRaisesRegex(ValueError,"duplicate"):
            reconcile(release,shards)

    def test_fails_when_a_g1_is_not_audited(self):
        release,shards=fixtures()
        shards[0]["records"].pop()
        shards[0]["sourceCount"]-=1
        with self.assertRaisesRegex(ValueError,"missed"):
            reconcile(release,shards)

    def test_rejects_disputed_editorial_provenance(self):
        release,shards=fixtures()
        shards[0]["records"][0]["evidence"]["editorial"]["authoredOriginal"]=False
        with self.assertRaisesRegex(ValueError,"Unverified G2"):
            reconcile(release,shards)

    def test_rejects_other_cai_organizations_history(self):
        release,shards=fixtures()
        shards[0]["records"][0]["evidence"]["editorial"]["sourceUrl"]=(
            "https://organizzazione.cai.it/sez-udine/storia/")
        with self.assertRaisesRegex(ValueError,"Unverified G2"):
            reconcile(release,shards)

    def test_missing_board_sources_cannot_be_g2(self):
        release,shards=fixtures()
        shards[0]["records"][0]["evidence"]["boardLinks"]=[]
        with self.assertRaisesRegex(ValueError,"Unverified G2"):
            reconcile(release,shards)


if __name__=="__main__":
    unittest.main()
