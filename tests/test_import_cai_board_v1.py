"""RSS/Atom official CAI course/news board importer safeguards."""
import unittest

from scripts.import_cai_board_v1 import (
    parse_feed, parse_date, within_org_site, valid_url
)

ID = "org:cai:sezione:9220008"
SITE = "https://www.caipadova.it/"
FEED = "https://www.caipadova.it/feed/"
NOW = "2026-11-29T05:05:00+00:00"


def rss():
    return b"""<?xml version="1.0"?>
<rss version="2.0"><channel>
<title>Sezione CAI Padova</title>
<item>
<title>Nuovo corso escursionismo E1</title><link>https://www.caipadova.it/corsi/corso-e1/</link>
<pubDate>Sat, 28 Nov 2026 14:00:00 +0100</pubDate><category>Corsi</category>
<description><![CDATA[<div>Corso riservato a soci, scrivere a nome.cognome@example.org</div>]]></description>
</item>
<item>
<title>Assemblea sezionale</title><link>https://www.caipadova.it/news/assemblea/</link>
<pubDate>Fri, 27 Nov 2026 08:00:00 +0100</pubDate><category>News</category></item>
<item>
<title>Annuncio duplicato</title><link>https://www.caipadova.it/news/assemblea/</link>
<pubDate>Fri, 27 Nov 2026 08:00:00 +0100</pubDate><category>News</category></item>
<item>
<title>Item malevolo</title><link>https://external.test/corsi/</link>
<pubDate>Fri, 27 Nov 2026 08:00:00 +0100</pubDate><category>Corsi</category></item>
<item><title>Senza data</title><link>https://www.caipadova.it/news/undated/</link></item>
</channel></rss>"""


class BoardTests(unittest.TestCase):
    def test_rss_metadata_courses_news_and_no_automatic_calendar(self):
        out = parse_feed(rss(), ID, SITE, FEED, NOW)
        self.assertEqual(len(out["posts"]), 2)
        self.assertEqual(out["ignored"], 3)
        self.assertEqual(out["posts"][0]["category"], "course_announcement")
        self.assertEqual(out["posts"][1]["category"], "news")
        self.assertNotIn("startsAt", out["posts"][0])
        self.assertNotIn("endsAt", out["posts"][0])
        self.assertEqual(out["posts"][0]["publishedAt"], "2026-11-28T14:00:00+01:00")
        self.assertNotIn("nome.cognome", str(out))

    def test_unverifiable_pubdate_or_time_is_absent(self):
        for value in ("", None, "29 novembre 2026", "2026-11-29", "bad"):
            self.assertIsNone(parse_date(value))

    def test_atom_items_and_taxonomy(self):
        atom = """<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
        <title>Attivita giovani</title>
        <link href="https://www.caipadova.it/attivita-giovani" rel="alternate"/>
        <published>2026-11-22T14:15:00+01:00</published>
        <category term="Escursioni"/>
        </entry></feed>"""
        out = parse_feed(atom, ID, SITE, FEED, NOW)
        self.assertEqual(len(out["posts"]), 1)
        self.assertEqual(out["posts"][0]["category"], "activity_announcement")

    def test_multisite_path_ownership_is_required(self):
        section = "https://organizzazione.cai.it/sez-vicenza/"
        self.assertTrue(within_org_site("https://organizzazione.cai.it/sez-vicenza/feed/", section))
        self.assertFalse(within_org_site("https://organizzazione.cai.it/sez-mestre/feed/", section))
        self.assertFalse(within_org_site("https://organizzazione.cai.it/feed/", section))
        self.assertFalse(within_org_site("https://www.caipadova.it/feed/", section))
        self.assertFalse(valid_url("javascript:alert(1)"))
        self.assertFalse(valid_url("http://www.caipadova.it/feed/"))

    def test_invalid_xml_and_doctype_fail_closed(self):
        with self.assertRaises(ValueError):
            parse_feed("<!DOCTYPE rss><rss/>", ID, SITE, FEED, NOW)
        with self.assertRaises(ValueError):
            parse_feed("<html><body>Not a feed</body></html>", ID, SITE, FEED, NOW)


    def test_calendar_feed_rejected_even_for_past_items(self):
        for feed in ("https://www.caipadova.it/event/feed/",
                     "https://www.caipadova.it/events/feed/",
                     "https://www.caipadova.it/?feed=rss2&post_type=tribe_events"):
            with self.subTest(feed=feed), self.assertRaisesRegex(ValueError, "Calendar feed"):
                parse_feed(rss(), ID, SITE, feed, NOW)

    def test_same_site_calendar_self_link_rejected_at_alias(self):
        xml = rss().replace(b"<channel>", b"""<channel>
          <atom:link xmlns:atom="http://www.w3.org/2005/Atom"
            href="https://www.caipadova.it/events/feed/" rel="self"/>
          """)
        with self.assertRaisesRegex(ValueError, "Calendar feed"):
            parse_feed(xml, ID, SITE, FEED, NOW)

    def test_future_publication_not_imported_and_comparison_is_timezone_aware(self):
        xml = rss().replace(b"Sat, 28 Nov 2026 14:00:00 +0100", b"Sun, 29 Nov 2026 06:06:00 +0100")
        out = parse_feed(xml, ID, SITE, FEED, NOW)
        self.assertEqual(len(out["posts"]), 1)
        self.assertEqual(out["ignored"], 4)
        later = "2026-11-29T04:07:00-01:00"
        self.assertEqual(len(parse_feed(xml, ID, SITE, FEED, later)["posts"]), 2)

    def test_editorial_course_category_still_is_only_an_announcement(self):
        feed = "https://www.caipadova.it/category/corsi/feed/"
        out = parse_feed(rss(), ID, SITE, feed, NOW)
        self.assertEqual(out["posts"][0]["category"], "course_announcement")
        self.assertNotIn("startsAt", out["posts"][0])

    def test_feed_from_wrong_site_rejected(self):
        with self.assertRaises(ValueError):
            parse_feed(rss(), ID, SITE, "https://somewhere.com/feed/", NOW)

    def test_invalid_identity_rejected(self):
        with self.assertRaises(ValueError):
            parse_feed(rss(), "wrong", SITE, FEED, NOW)

    def test_caps_posts(self):
        entries = "<item><title>Corso dal portale</title><link>https://www.caipadova.it/corsi/prova/</link><pubDate>Fri, 27 Nov 2026 08:00:00 +0100</pubDate></item>"
        xml = "<rss><channel>" + entries * 50 + "</channel></rss>"
        out = parse_feed(xml, ID, SITE, FEED, NOW, limit=3)
        self.assertEqual(len(out["posts"]), 1)
        self.assertGreaterEqual(out["ignored"], 2)


if __name__ == "__main__":
    unittest.main()
