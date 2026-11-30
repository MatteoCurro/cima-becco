"""Contract tests for the real recursive source-only crag.guide importer."""
from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest
from urllib.parse import urlparse

from scripts.import_cragguide_hierarchy_v1 import (
    parse_page, route_rows, read_roots, initialize, crawl, source_id,
    save_atomic, SCHEMA,
)

ROOT = "https://crag.guide/crags/rocca-pendice"
SECTOR = ROOT + "/dinamiche"
SUB = SECTOR + "/alte"

def row(name="Dinosauri", uuid="992f347a-c640-4b8c-ba8e-2506eb1778c8",
        grade="5b", metres=None):
    meta = (f'<span>{metres} m</span>' if metres else '<span>10 ascents</span>')
    return f'''<div class="flex w-full items-center gap-1 border-b border-border-dim"
          data-route-row="true"><button
          aria-describedby="_R_6pf9bsnpfivpfdqivb_-route-{uuid}"
          aria-label="{name}">
          <span aria-hidden="false">1</span>
          <span class="break-words text-[17px] leading-[22px] font-bold text-foreground">{name}</span>
          <span data-route-grade="true"><span>{grade}</span></span>
          <span data-route-meta="true">{meta}</span>
          </button></div>'''

ROOT_HTML = f'''<main><h1>Rocca Pendice climbing</h1>
<div>Sport 24 routes 1 sectors</div>
<h2>Crag information</h2><p>Coordinates 45.3383, 11.6902</p>
<h2>Sectors · 1</h2><a href="/crags/rocca-pendice/dinamiche">Dinamiche</a>
<a href="/crags/rocca-pendice-other">Not child</a>
<a href="/crags/rocca-pendice/dinamiche/alte">Not direct child</a>
<a href="https://evil.example/crags/rocca-pendice/evil">Evil</a>
</main>'''
SECTOR_HTML = f'''<main><h1>Dinamiche, Rocca Pendice</h1>
<h2>Routes · 1 · Sport</h2>
{row()}
<h2>Other sectors in Rocca Pendice</h2>
<a href="/crags/rocca-pendice/palestrina">Sibling, not child</a>
</main>'''
NESTED_HTML = f'''<main><h1>Dinamiche, Rocca Pendice</h1>
<h2>Crag information</h2><p>Coordinates 45.3391, 11.6909</p>
<h2>Sectors · 1</h2><a href="/crags/rocca-pendice/dinamiche/alte">Alte</a></main>'''
LEAF_HTML = f'''<main><h1>Alte, Rocca Pendice</h1>
<h2>Routes · 1</h2>{row(name="El barba",uuid="2541d912-b9e9-4c42-9d99-8cef616e052b",grade="6a+",metres=32)}
</main>'''


class FakeReader:
    def __init__(self, pages):
        self.pages = pages
        self.requests = []

    def html(self, url):
        self.requests.append(url)
        return self.pages.get(url)


class TestSourceHierarchy(unittest.TestCase):
    def test_one_parent_one_sector_stable_source_uuid(self):
        result = parse_page(ROOT_HTML, ROOT)
        self.assertEqual(result["entity"]["name"], "Rocca Pendice")
        self.assertEqual(result["entity"]["kind"], "site")
        self.assertEqual(result["entity"]["latitude"], 45.3383)
        self.assertEqual(result["children"], [SECTOR])
        sector = parse_page(SECTOR_HTML, SECTOR, ROOT)
        self.assertEqual(sector["entity"]["kind"], "sector")
        self.assertEqual(sector["entity"]["parentSourceKey"], source_id(ROOT))
        self.assertEqual(len(sector["routes"]), 1)
        route = sector["routes"][0]
        self.assertEqual(route["sourceKey"],
                         "cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8")
        self.assertEqual(route["name"], "Dinosauri")
        self.assertEqual(route["gradeReported"], "5b")
        self.assertIsNone(route["lengthReportedM"])
        self.assertIsNone(sector["entity"]["latitude"])

    def test_real_html_selector_meta_and_stable_uuid(self):
        doc = f'<h1>Dinamiche, Rocca Pendice</h1><h2>Routes · 1</h2>{row(name="El barba",uuid="2541d912-b9e9-4c42-9d99-8cef616e052b",grade="6a+",metres=32)}'
        result = parse_page(doc, SECTOR, ROOT)
        route = result["routes"][0]
        self.assertEqual(route["gradeReported"], "6a+")
        self.assertEqual(route["lengthReportedM"], 32)
        self.assertEqual(route["sourceRouteUuid"],
                         "2541d912-b9e9-4c42-9d99-8cef616e052b")

    def test_unnamed_real_uuid_stays_source_only_and_review(self):
        page = f'<h1>Dinamiche, Rocca Pendice</h1><h2>Routes · 1</h2>{row(name="s.n. 2",grade="4c")}'
        res = parse_page(page, SECTOR, ROOT)
        self.assertEqual(len(res["routes"]), 1)
        self.assertFalse(res["routes"][0]["identityConfirmed"])
        self.assertIn("unidentifiable_route_name", res["routes"][0]["reviewReasons"])

    def test_missing_uuid_is_review_not_synthetic_route(self):
        raw = row().replace('aria-describedby="_R_6pf9bsnpfivpfdqivb_-route-992f347a-c640-4b8c-ba8e-2506eb1778c8"','aria-describedby="missing"')
        res = parse_page(f'<h1>Dinamiche</h1><h2>Routes · 1</h2>{raw}', SECTOR, ROOT)
        self.assertEqual(len(res["routes"]), 1)
        self.assertIsNone(res["routes"][0]["sourceRouteUuid"])
        self.assertFalse(res["routes"][0]["identityConfirmed"])
        self.assertIn("unresolved:", res["routes"][0]["sourceKey"])
        self.assertEqual(res["issues"][0]["reason"], "missing_source_route_uuid")
        self.assertEqual(res["entity"]["sourceRouteRowsExtracted"], 1)
        self.assertNotIn("source_route_count_mismatch", res["entity"]["reviewReasons"])

    def test_recursive_and_checkpoint_resume_without_rereads(self):
        pages = {ROOT:ROOT_HTML,SECTOR:NESTED_HTML,SUB:LEAF_HTML}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/"build"/"source-stage.json"
            state = initialize([ROOT], "pilot:abc", 0, 1)
            reader = FakeReader(pages)
            crawl(state, reader, 1, path)
            self.assertEqual(state["stats"]["pendingPages"], 1)
            self.assertEqual(len(reader.requests), 1)
            resumed = initialize([ROOT], "pilot:abc", 0, 1, path)
            crawl(resumed, reader, 5, path)
            self.assertEqual(len(reader.requests), 3)
            self.assertEqual(resumed["stats"]["pendingPages"], 0)
            self.assertEqual(resumed["stats"]["byKind"], {"route":1,"sector":1,"site":1,"subsector":1})
            self.assertEqual(resumed["stats"]["publishedCanonicalEntities"], 0)
            self.assertEqual(resumed["status"], "source_only_snapshot_complete")
            self.assertNotIn("publishedG2",path.read_text())

    def test_broad_district_must_not_appear_as_a_site(self):
        page = '<h1>Finale Ligure climbing</h1><div>4,360 routes</div><h2>Sectors · 11</h2>'
        page += '<a href="/crags/finale-ligure/rocca-di-perti">Rocca di Perti</a>'
        d = parse_page(page,"https://crag.guide/crags/finale-ligure")
        self.assertEqual(d["entity"]["kind"],"area")
        self.assertFalse(d["entity"]["identityConfirmed"])

    def test_id_is_unique_even_same_route_name_in_two_sectors(self):
        r1, _ = route_rows(
            __import__("bs4").BeautifulSoup(row(),"html.parser"), SECTOR)
        r2, _ = route_rows(
            __import__("bs4").BeautifulSoup(row().replace("992f347a-c640-4b8c-ba8e-2506eb1778c8","11111111-2222-3333-4444-555555555555"),"html.parser"),SUB)
        self.assertNotEqual(r1[0]["sourceKey"],r2[0]["sourceKey"])

    def test_snapshot_national_shards_stable_and_no_data_loss(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/"source.json"
            rows=[{"sourceId":f"cragguide:/crags/s{i}",
                   "sourceUrl":f"https://crag.guide/crags/s{i}"}
                  for i in range(1500)]
            path.write_text(json.dumps({"schema":"cimabecco.external-crag-location-inventory.g0.v1",
                                        "siteRecords":rows}))
            p0, hash0=read_roots(path,0,3)
            p1, hash1=read_roots(path,1,3)
            p2, hash2=read_roots(path,2,3)
            self.assertEqual(len(set(p0+p1+p2)),1500)
            self.assertEqual((len(p0),len(p1),len(p2)),(500,500,500))
            self.assertEqual(hash0,hash1)
            self.assertEqual(hash1,hash2)

    def test_staging_cannot_be_written_to_public_or_dist(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                save_atomic(Path(d)/"public"/"stage.json",{"x":1})
            with self.assertRaises(ValueError):
                save_atomic(Path(d)/"dist"/"stage.json",{"x":1})
            checkpoint = Path(d)/"stage.json"
            save_atomic(checkpoint, initialize([ROOT],"pilot:correct",0,1))
            with self.assertRaises(ValueError):
                initialize([ROOT],"different-sha",0,1,checkpoint)

if __name__=="__main__":
    unittest.main()
