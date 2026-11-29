"""Bounded G2 RSS autodiscovery, original source and non-event board publication."""
import copy
import unittest

from scripts.stage_cai_g2_board_feeds_v1 import (
    advertised_feed_urls, audit_one, stage
)
from scripts.merge_cai_g2_board_feeds_v1 import (
    apply_board_items, reconcile
)
from scripts.import_cai_board_v1 import parse_feed

AT="2026-11-29T11:00:00+00:00"
SITE="https://organizzazione.cai.it/sez-vicenza/"
FEED=SITE+"feed/"
ID="org:cai:sezione:9220004"

def organization():
    return {
        "id":ID,"organizationId":ID,"name":"VICENZA","kind":"organization",
        "quality":{"gate":"G2","identityVerified":True,
                   "sourceEditorialVerified":True,"seoIndexable":True},
        "verifiedHomepage":{"url":SITE,"checkedAt":AT},
        "boardItems":[],
    }

def release():
    e=organization()
    return {
        "isPublished":True,
        "releaseChannel":"CAI_ORGANIZATIONS_G1_G2",
        "generatedAt":AT,
        "releaseAudit":{"sourceG0Count":533,"g1Noindex":0,
                        "g2Indexable":3,"g0HeldOutsidePublic":530},
        "entities":[e,
                    {**organization(),"id":"org:cai:sezione:9220008",
                     "organizationId":"org:cai:sezione:9220008"},
                    {**organization(),"id":"org:cai:sezione:9220021",
                     "organizationId":"org:cai:sezione:9220021"}],
    }

def rss():
    return f"""<rss version="2.0"><channel>
    <item><title>Nuovo corso per escursionisti</title>
    <link>{SITE}news/corso/</link>
    <pubDate>Fri, 27 Nov 2026 08:00:00 +0100</pubDate>
    <category>Corsi</category></item>
    <item><title>Riunione della sezione</title>
    <link>{SITE}news/assemblea/</link>
    <pubDate>Thu, 26 Nov 2026 08:00:00 +0100</pubDate>
    <category>News</category></item>
    </channel></rss>""".encode()

def feed_record():
    return parse_feed(rss(),ID,SITE,FEED,AT)

def shards():
    records=[]
    for e in release()["entities"]:
        oid=e["organizationId"]
        records.append({
            "organizationId":oid,
            "status":"official_feed_verified" if oid==ID else "no_verified_advertised_feed",
            "record":feed_record() if oid==ID else None
        })
    return [{"schemaVersion":"CAI_G2_OFFICIAL_FEED_SHARD_V1",
             "sourceOnly":True,"publicationAuthorized":False,
             "calendarEventsAuthorized":False,
             "sourceCount":len(records),"records":records}]


class CAIG2BoardsTests(unittest.TestCase):
    def test_only_official_advertised_feeds_same_section(self):
        html=('''<head>
        <link rel="alternate" type="application/rss+xml" href="/sez-vicenza/feed/">
        <link rel="alternate" type="application/atom+xml" href="https://organizzazione.cai.it/sez-udine/feed/">
        <link rel="alternate" type="application/rss+xml" href="https://attacker.test/feed/">
        <link rel="alternate" type="application/rss+xml" href="/feed/">
        </head>''')
        self.assertEqual(advertised_feed_urls(html,SITE),[FEED])

    def test_one_feed_only_original_metadata_and_no_course_event(self):
        result=audit_one(organization(),
                         discover=lambda _: [FEED],
                         feed_fetch=lambda _:rss())
        self.assertEqual(result["status"],"official_feed_verified")
        self.assertEqual(len(result["record"]["posts"]),2)
        self.assertEqual(result["record"]["posts"][0]["category"],"course_announcement")
        self.assertNotIn("startsAt",result["record"]["posts"][0])
        self.assertNotIn("endsAt",result["record"]["posts"][0])

    def test_wrong_section_feed_not_fetched(self):
        called=[]
        result=audit_one(organization(),
            discover=lambda _:["https://organizzazione.cai.it/sez-udine/feed/"],
            feed_fetch=lambda url:called.append(url))
        self.assertEqual(called,[])
        self.assertIsNone(result["record"])

    def test_offline_and_no_advertised_feed_preserves_g2(self):
        row=audit_one(organization(),discover=lambda _:[])
        self.assertEqual(row["status"],"no_verified_advertised_feed")
        self.assertIsNone(row["record"])

    def test_stage_source_is_bounded_unpublished(self):
        data=stage(release(),0,20,
                   discover=lambda _:[],
                   feed_fetch=lambda _:rss())
        self.assertEqual(data["sourceCount"],3)
        self.assertFalse(data["publicationAuthorized"])
        self.assertFalse(data["calendarEventsAuthorized"])
        with self.assertRaises(ValueError):
            stage(release(),0,50,discover=lambda _:[])

    def test_full_g2_feed_review_and_safe_publication(self):
        data=release()
        meta=reconcile(data,shards())
        self.assertEqual(meta["report"]["g2Covered"],3)
        self.assertEqual(meta["report"]["feedsVerified"],1)
        self.assertEqual(meta["report"]["postsAccepted"],2)
        result=apply_board_items(data,meta["snapshot"])
        self.assertEqual(len(result["entities"][0]["boardItems"]),2)
        self.assertEqual(result["releaseAudit"]["newOfficialFeedArticlesAdded"],2)
        self.assertEqual(result["releaseAudit"]["g0HeldOutsidePublic"],530)
        self.assertTrue(all(i["startsAt"] is None and i["endsAt"] is None
                            for i in result["entities"][0]["boardItems"]))
        updated=apply_board_items(result,meta["snapshot"])
        self.assertEqual(updated,result)  # repeated feed report produces byte-stable live JSON

    def test_unverified_source_and_calendar_invention_rejected(self):
        data=release()
        bad=shards()
        bad[0]["records"][0]["record"]["posts"][0]["sourceUrl"]="https://organizzazione.cai.it/sez-udine/news/"
        with self.assertRaises(ValueError):
            reconcile(data,bad)
        data=release()
        bad=shards()
        bad[0]["records"][0]["record"]["posts"][0]["startsAt"]="2026-11-29T12:00:00+01:00"
        with self.assertRaises(ValueError):
            reconcile(data,bad)

    def test_missing_g2_audit_identity_blocks(self):
        data=release()
        broken=shards()
        broken[0]["records"].pop()
        broken[0]["sourceCount"]-=1
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            reconcile(data,broken)

    def test_g1_or_downgraded_g2_cannot_get_board_items(self):
        data=release()
        evidence=reconcile(data,shards())["snapshot"]
        data["entities"][0]["quality"]["gate"]="G1"
        with self.assertRaises(ValueError):
            apply_board_items(data,evidence)


if __name__=="__main__":
    unittest.main()
