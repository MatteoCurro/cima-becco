import unittest

from scripts.stage_cai_course_refresh_v1 import (
    audit_org, candidates_from_page, detail_candidate, eligible, scoped, day,
    SectionRedirect
)

HOME="https://organizzazione.cai.it/sez-padova/"
BOARD=HOME+"corsi/"
ONE=BOARD+"corso-a1/"
TWO=BOARD+"corso-e1/"
OID="org:cai:sezione:9220008"

def org():
    return {"organizationId":OID,"quality":{"gate":"G1","identityVerified":True},
            "verifiedHomepage":{"url":HOME},
            "boardLinks":[{"kind":"courses","url":BOARD}],
            "courseListings":[{"id":"legacy-id","sourceUrl":ONE,"title":"Corso A1",
                                "startsOn":"2027-01-03"}],
            "boardItems":[]}

def card(url,title,start):
    return f'<article><h3>{title}</h3><div>Data di inizio corsi: {start}</div><a href="{url}">Continua a leggere</a></article>'

class Courses(unittest.TestCase):
    def test_explicit_card_dates_and_links(self):
        raw=card(ONE,"Corso A1","04/01/2027")+card(TWO,"Corso E1","05/02/2027")
        self.assertCountEqual(candidates_from_page(raw,HOME,BOARD),
           [("Corso A1","2027-01-04",ONE),("Corso E1","2027-02-05",TWO)])

    def test_do_not_use_enrolment_publication_or_invalid_dates(self):
        raw=f'<article><h3>Corso A1</h3><p>Iscrizioni: 12/01/2027</p><time datetime="2026-12-01">Pubblicato</time><a href="{ONE}">Corso</a></article>'
        self.assertEqual(candidates_from_page(raw,HOME,BOARD),[])
        self.assertIsNone(detail_candidate(raw,HOME,ONE))
        self.assertIsNone(day("31/02/2027"))

    def test_scope_and_cross_section(self):
        other="https://organizzazione.cai.it/sez-udine/corsi/a1/"
        self.assertFalse(scoped(HOME,other))
        self.assertFalse(scoped(HOME,HOME+"../sez-udine/corsi"))
        self.assertFalse(scoped(HOME,HOME+"%2e%2e/sez-udine/corsi"))
        self.assertEqual(candidates_from_page(card(other,"Corso A1","04/01/2027"),HOME,BOARD),[])
        with self.assertRaises(ValueError):
            SectionRedirect(HOME).redirect_request(None,None,302,"",{},other)

    def test_explicit_course_jsonld_not_news(self):
        raw='<script type="application/ld+json">{"@type":"Course","name":"Corso A1","hasCourseInstance":{"@type":"CourseInstance","startDate":"2027-01-04"}}</script>'
        self.assertEqual(detail_candidate(raw,HOME,ONE),("Corso A1","2027-01-04",ONE))
        raw='<script type="application/ld+json">{"@type":"NewsArticle","name":"Corso A1","datePublished":"2027-01-04"}</script>'
        self.assertIsNone(detail_candidate(raw,HOME,ONE))

    def test_conflicting_dates_do_not_promote(self):
        raw=card(ONE,"Corso A1","04/01/2027")+card(ONE,"Corso A1","05/01/2027")
        self.assertEqual(candidates_from_page(raw,HOME,BOARD),[])

    def test_audit_new_changed_stable_id_g1_no_mutation(self):
        entity=org()
        self.assertTrue(eligible(entity))
        sources={HOME:'<a href="corsi/">Corsi</a>',
                 BOARD:card(ONE,"Corso A1","04/01/2027")+card(TWO,"Corso E1","05/02/2027")}
        def fetch(url,home):
            if url not in sources:
                raise OSError("offline detail")
            return sources[url],url
        row=audit_org(entity,fetch)
        self.assertEqual(len(row["records"]),2)
        by_url={x["sourceUrl"]:x for x in row["records"]}
        self.assertEqual(by_url[ONE]["id"],"legacy-id")
        self.assertEqual(by_url[ONE]["change"],"changed")
        self.assertEqual(by_url[TWO]["change"],"new")
        self.assertEqual(by_url[ONE]["registrationStatus"],"unverified")
        self.assertEqual(entity["courseListings"][0]["startsOn"],"2027-01-03")
        self.assertEqual(audit_org(entity,fetch)["records"][1]["id"],row["records"][1]["id"])

    def test_outage_retains_existing_as_unconfirmed(self):
        def fetch(*args):
            raise OSError("offline")
        row=audit_org(org(),fetch)
        self.assertEqual(row["records"],[])
        self.assertEqual(row["unconfirmedExistingIds"],["legacy-id"])
        self.assertTrue(row["errors"])

    def test_unverified_not_eligible(self):
        entity=org()
        entity["quality"]["identityVerified"]=False
        self.assertFalse(eligible(entity))
        with self.assertRaises(ValueError):
            audit_org(entity)

if __name__=="__main__":
    unittest.main()
