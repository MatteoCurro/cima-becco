"""G2 national source audit retains all existing G1 and rejects false history."""
import copy
import unittest

from scripts.aggregate_cai_history_board_g2_v1 import reconcile
from scripts.enrich_cai_history_board_g2_v1 import g2_evidence_from_verified_g1
from tests.test_enrich_cai_history_board_g2_v1 import sample, fetcher


def fixtures():
    old=sample()
    old["organizationId"]="org:cai:sezione:9220004"
    old["id"]=old["organizationId"]
    row=g2_evidence_from_verified_g1(old,fetcher=fetcher)
    new_g1=copy.deepcopy(old)
    new_g1["organizationId"]="org:cai:sezione:9220005"
    new_g1["id"]=new_g1["organizationId"]
    release={
        "releaseChannel":"CAI_ORGANIZATIONS_G1_G2",
        "isPublished":True,
        "releaseAudit":{"g0HeldOutsidePublic":402},
        "entities":[old,new_g1]
    }
    rest=[{"organizationId":new_g1["organizationId"],"status":"no_independent_dated_section_history",
           "evidence":None}]
    shard={
        "schemaVersion":"CAI_G2_OFFICIAL_HISTORY_BOARD_SHARD_V1",
        "publishAllowed":False, "reviewOnly":True,
        "sourceCount":2,"records":[row]+rest
    }
    return release,[shard]


class G2NationalAuditTests(unittest.TestCase):
    def test_rejects_release_without_verified_national_baseline(self):
        release,shards=fixtures()
        with self.assertRaisesRegex(ValueError,"baseline"):
            reconcile(release,shards)

    def test_fails_on_duplicate_source_row(self):
        release,shards=fixtures()
        release["entities"]=release["entities"]*60
        shards[0]["records"][1]=shards[0]["records"][0]
        with self.assertRaisesRegex(ValueError,"duplicate"):
            reconcile(release,shards)

    def test_rejects_disputed_editorial_provenance(self):
        release,shards=fixtures()
        release["entities"]=release["entities"]*60
        shards[0]["records"][0]["evidence"]["editorial"]["authoredOriginal"]=False
        with self.assertRaises(ValueError):
            reconcile(release,shards)


if __name__=="__main__":
    unittest.main()
