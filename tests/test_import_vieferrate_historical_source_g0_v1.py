"""Full index G0 VieFerrate: source URLs and role evidence only, never copied articles."""
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_vieferrate_historical_source_g0_v1 as m


def page(items):
    raw=["<html><body><h4>GRUPPO SELLA</h4>"]
    for i in items:
        raw.append(f'<h5><a href="/pag-relazioni/veneto/gruppo/1{i:03d}-test.html">FERRATA TEST {i}</a></h5>')
    raw.append("</body></html>")
    return "".join(raw)


def detail():
    return """<html><body><h3>Caratteristiche</h3><p>Difficile</p>
    <h4>AVVICINAMENTO</h4><p>Rifugio locale lungo sentiero, 2 ore.</p>
    <h4>LA FERRATA</h4><p>Un itinerario storico.</p>
    <h4>DISCESA</h4><p>Da valutare in base alle condizioni.</p>
    <h4>CONSIDERAZIONI</h4><p>Informazioni d'archivio.</p>
    <div class="comments"><p>Non archiviare commenti personali, email e foto.</p></div>
    </body></html>"""


class TestSource(unittest.TestCase):
    def test_index_heading_and_exact_source_url(self):
        p=m.ROOT+m.INDEXES[0]
        rows=m.parse_index(page(range(2)),p)
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]["sourceGroupOriginal"],"GRUPPO SELLA")
        self.assertEqual(rows[0]["sourceNameOriginal"],"FERRATA TEST 0")
        self.assertTrue(rows[0]["sourceUrl"].startswith(m.ROOT+"/pag-relazioni/veneto/gruppo/"))
        self.assertEqual(rows[0]["sourceId"],m.source_id(rows[0]["sourceUrl"]))

    def test_no_external_or_unapproved_source_path(self):
        for url in ("https://bad.example.com/pag-relazioni/it/1-test.html",
                    "http://www.vieferrate.it/relazioni.html",
                    "https://www.vieferrate.it/wp-admin/admin.php",
                    "https://www.vieferrate.it/relazioni.html?hack=yes"):
            with self.assertRaises(ValueError):
                m.approved_url(url)

    def test_detail_uses_headings_and_no_long_text(self):
        d=m.parse_detail(detail())
        self.assertTrue(d["hasApproachNarrative"])
        self.assertTrue(d["hasFerrataNarrative"])
        self.assertTrue(d["hasDescentNarrative"])
        self.assertIn("Difficile",d["historicalDifficultyWordsInCharacteristics"])
        self.assertNotIn("Rifugio locale",str(d))
        self.assertNotIn("archiviare commenti",str(d))

    def test_complete_census_3_pages_and_50_docs(self):
        url0=m.ROOT+m.INDEXES[0]
        url1=m.ROOT+m.INDEXES[1]
        url2=m.ROOT+m.INDEXES[2]
        idx={url0:page(range(0,20)),url1:page(range(20,40)),
             url2:page(range(40,50))}
        urls={row["sourceUrl"] for u,h in idx.items()
              for row in m.parse_index(h,u)}
        self.assertEqual(len(urls),50)
        data={url:detail() for url in urls}
        result=m.build(idx,data,captured_at="2026-11-29T14:00:00+00:00")
        self.assertEqual(result["counts"]["sourceArticlesParsed"],50)
        self.assertEqual(result["counts"]["withApproachNarrative"],50)
        self.assertEqual(result["counts"]["G1Promoted"],0)
        self.assertEqual(result["counts"]["G2Promoted"],0)
        self.assertFalse(result["seoIndexable"])
        self.assertEqual(len({x["sourceId"] for x in result["records"]}),50)
        self.assertTrue(all(x["geo"] is None for x in result["records"]))
        self.assertTrue(all(x["routingAllowed"] is False for x in result["records"]))
        self.assertNotIn("sourceDescriptions",str(result))

    def test_missing_detail_and_page_are_hard_failures(self):
        index={m.ROOT+p:page(range(i*20,(i+1)*20)) for i,p in enumerate(m.INDEXES)}
        with self.assertRaisesRegex(ValueError,"Incomplete details"):
            m.build(index,{},captured_at="2026-11-29")
        index.pop(m.ROOT+m.INDEXES[-1])
        with self.assertRaisesRegex(ValueError,"Missing index"):
            m.build(index,{},captured_at="2026-11-29")


if __name__=="__main__":
    unittest.main()
