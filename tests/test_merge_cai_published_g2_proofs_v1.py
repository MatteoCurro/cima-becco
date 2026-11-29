"""Verifiable G1->G2 evidence promotion while retaining original G2 editorial."""
import copy
import unittest
from scripts.merge_cai_published_g2_proofs_v1 import combine

ROOT="https://organizzazione.cai.it/sez-vicenza/"
AT="2026-11-29T10:00:00+00:00"

def published_org(i,g2=False):
    oid=f"org:cai:sezione:{9000000+i}"
    entry={
        "id":oid,"organizationId":oid,"kind":"organization",
        "name":f"SEZIONE {i}",
        "source":{"provider":"cai"},
        "sourceIds":{"cai":{"tipo":"sezione","codice":str(9000000+i)}},
        "quality":{"gate":"G2" if g2 else "G1",
                   "identityVerified":True,"headOfficeVerified":True,
                   "publishable":True,
                   "sourceEditorialVerified":bool(g2)},
        "headOffice":{"addressLines":["Via Ufficio 10","Vicenza - 36100 (VI)"]},
        "verifiedHomepage":{"url":ROOT,"checkedAt":AT},
        "description":"Storia originale documentata e pubblicata. "*9 if g2 else None,
        "history":"La Sezione ha un percorso storico verificato." if g2 else None,
        "textSources":[{"textReuse":"original_editorial_synthesis",
                        "licence":"original_editorial",
                        "sourceUrl":ROOT+"storia/",
                        "retrievedAt":AT}] if g2 else [],
        "boardLinks":[{"kind":"news","name":"Notizie",
                       "url":ROOT+"news/","checkedAt":AT}] if g2 else [],
    }
    return entry

def fixture():
    entities=[published_org(i,i<3) for i in range(104)]
    release={"releaseChannel":"CAI_ORGANIZATIONS_G1_G2",
             "isPublished":True,"entities":entities}
    first=entities[3]
    proof={"organizationId":first["organizationId"],"identityName":first["name"],
           "sourceUrl":ROOT,"checkedAt":AT,"identityVerified":True,
           "headOfficeConfirmed":True,"officialSiteVerified":True,
           "historyFactsVerified":True,
           "boardLinks":[{"kind":"news","sourceUrl":ROOT+"news/"},
                         {"kind":"courses","sourceUrl":ROOT+"corsi/"}],
           "editorial":{"authoredOriginal":True,"sourceUrl":ROOT+"storia/"},
           "media":[],"relations":[]}
    evidence={"schemaVersion":"CAI_G2_OFFICIAL_HISTORY_EDITORIAL_EVIDENCE_V1",
              "organizations":[proof]}
    return release,evidence

class PublishedEvidenceReconciliationTests(unittest.TestCase):
    def test_preserves_original_g2_and_promotes_source_proven_new_one(self):
        release,new=fixture()
        result=combine(release,new)
        self.assertEqual(result["report"]["publishedOrganizationsPreserved"],104)
        self.assertEqual(result["report"]["existingG2Preserved"],3)
        self.assertEqual(result["report"]["newG2EvidenceAccepted"],1)
        self.assertEqual(result["report"]["newG2Ids"],[release["entities"][3]["organizationId"]])
        self.assertEqual(len(result["evidence"]["organizations"]),104)
        self.assertFalse(result["report"]["publicationAuthorized"])

    def test_refuses_unnamed_g0_candidate_without_current_publication(self):
        release,new=fixture()
        new["organizations"][0]["organizationId"]="org:cai:sezione:9999999"
        with self.assertRaisesRegex(ValueError,"not in previously verified"):
            combine(release,new)

    def test_rejects_cross_section_historical_source(self):
        release,new=fixture()
        new["organizations"][0]["editorial"]["sourceUrl"]="https://organizzazione.cai.it/sez-udine/storia/"
        with self.assertRaisesRegex(ValueError,"False G2"):
            combine(release,new)

    def test_rejects_unverified_history(self):
        release,new=fixture()
        new["organizations"][0]["historyFactsVerified"]=False
        with self.assertRaisesRegex(ValueError,"False G2"):
            combine(release,new)

    def test_rejects_missing_previous_editorial(self):
        release,new=fixture()
        release["entities"][0]["textSources"]=[]
        with self.assertRaisesRegex(ValueError,"source/editorial"):
            combine(release,new)

    def test_rejects_duplicates_or_dropped_existing_g2(self):
        release,new=fixture()
        release["entities"].append(copy.deepcopy(release["entities"][0]))
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            combine(release,new)
        release,new=fixture()
        release["entities"][0]["quality"]["gate"]="G1"
        with self.assertRaisesRegex(ValueError,"baseline"):
            combine(release,new)


if __name__=="__main__":
    unittest.main()
