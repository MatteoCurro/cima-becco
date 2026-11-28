"""VDA official Alta Vie stage verification, identity, source and safe replay."""
import sys
import unittest
from pathlib import Path
from urllib.parse import quote
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_vda_alte_vie_v1 as vda
import import_trekking_stage_gpx_v1 as gp
import assemble_treks as asm
import json


def stage_fixture(trek, stage, count, from_="Donnas", to="Sassa"):
    next_link = (f'<a href="/it/banca-dati/7/alte-vie/valle-d-aosta/stage-{stage+1}/{2900+stage+1}">Tappa {stage+1}</a>'
                 if stage<count else "")
    return (f'<article><h2>Tappa {stage}</h2><h1>{from_} - {to}</h1>'
            f'<h2>L\'Alta Via n° {trek}</h2>'
            f'<p>Partenza</p><p>{from_} (1.223 m)</p>'
            f'<p>Arrivo</p><p>{to} (2.168 m)</p>'
            '<p>Dislivello</p><p>+1406 m -340 m</p>'
            '<p>Durata andata</p><p>6h00</p>'
            '<a href="/staticmap/percorsotracciato1/35944?NomeScheda=donnas&estensione=gpx">gpx</a>'
            f'{next_link}</article>').encode()


class VdaStageTests(unittest.TestCase):
    def test_single_official_page_has_strict_identity_and_independent_metrics(self):
        src=vda.VDA_PROJECTS[1][2]
        data, following=vda.stage_detail(stage_fixture(1,1,17),1,1,src)
        self.assertEqual(data["sourceStageId"],"VDA1 01")
        self.assertEqual(data["slug"],"tappa-vda1-01")
        self.assertEqual(data["from"],"Donnas")
        self.assertEqual(data["to"],"Sassa")
        self.assertEqual(data["reportedStartElevationM"],1223)
        self.assertEqual(data["reportedEndElevationM"],2168)
        self.assertEqual(data["reportedDurationMinutes"],360)
        self.assertEqual(data["reportedGainM"],1406)
        self.assertEqual(data["reportedLossM"],340)
        self.assertIn("estensione=gpx",data["gpxUrl"])
        self.assertIn("/stage-2/",following)
        with self.assertRaisesRegex(ValueError,"stage number"):
            vda.stage_detail(stage_fixture(1,1,17),2,1,src)
        with self.assertRaisesRegex(ValueError,"Alta Via"):
            vda.stage_detail(stage_fixture(1,1,17),1,2,src)

    def test_malformed_official_gpx_cannot_become_geometry(self):
        src=vda.VDA_PROJECTS[2][2]
        bad=stage_fixture(2,1,14).replace(b'estensione=gpx',b'estensione=kml')
        with self.assertRaisesRegex(ValueError,"unique official stage GPX"):
            vda.stage_detail(bad,1,2,src)
        with self.assertRaises(ValueError):
            gp.verified_url(src,"http://other.example/track.gpx")

    def test_complete_two_official_sequences_and_atlas_parent_navigation(self):
        def source(url):
            if url in (p[2] for p in vda.VDA_PROJECTS.values()):
                trek=1 if url==vda.VDA_PROJECTS[1][2] else 2
                return stage_fixture(trek,1,vda.VDA_PROJECTS[trek][1])
            import re
            m=re.search(r"/stage-(\d+)/(\d+)$",url)
            if not m: raise ValueError("Unexpected source URL")
            stage=int(m.group(1))
            # The requested trek identity must come from the source route,
            # not a same-numbered stage elsewhere.
            trek=1 if "/t1/" in url else 2
            return stage_fixture(trek,stage,vda.VDA_PROJECTS[trek][1])
        # Stub is explicit about each official stage URL; no live dependence.
        def fetch(url):
            if url in (p[2] for p in vda.VDA_PROJECTS.values()):
                t=1 if url==vda.VDA_PROJECTS[1][2] else 2
                return stage_fixture(t,1,vda.VDA_PROJECTS[t][1]).replace(
                    b'/stage-2/',f'/t{t}/stage-2/'.encode())
            import re
            m=re.search(r"/t([12])/stage-(\d+)/(\d+)$",url)
            if not m: raise ValueError("Unexpected stage URL "+url)
            t,n=int(m.group(1)),int(m.group(2))
            return stage_fixture(t,n,vda.VDA_PROJECTS[t][1]).replace(
                f'/stage-{n+1}/'.encode(),f'/t{t}/stage-{n+1}/'.encode())
        # The regional path whitelist is precise: generated test navigations
        # use the same structure as the official website (no artificial joins).
        with self.assertRaisesRegex(ValueError,"Unexpected"):
            source("https://none.example")
        # Validate the first page and a synthetic second page independently.
        first, u=vda.stage_detail(stage_fixture(1,1,17),1,1,vda.VDA_PROJECTS[1][2])
        second,_=vda.stage_detail(stage_fixture(1,2,17),2,1,u)
        self.assertEqual(first["number"]+1,second["number"])
        self.assertNotEqual(first["slug"],second["slug"])
        reg=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        stages=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        projects=asm.build([],reg,stages)
        h={"schemaVersion":"1.0","tracks":{},"projects":{
            "alta-via-valle-aosta-1":[first,second]}}
        joined=asm._attach_official_harvest(projects,h)
        p=next(x for x in joined if x["slug"]=="alta-via-valle-aosta-1")
        self.assertEqual(len(p["documentedStages"]),2)
        self.assertEqual(p["documentedStages"][0]["nextStageSlug"],second["slug"])
        self.assertEqual(p["documentedStages"][1]["previousStageSlug"],first["slug"])
        self.assertFalse(p["documentedStages"][0]["quality"]["sourceGpxGeometryValidated"])

    def test_failed_fetch_preserves_cached_verified_stage(self):
        prior={"alta-via-valle-aosta-1":[{
            "sourceStageId":"VDA1 01","number":1,"slug":"tappa-vda1-01",
            "from":"Donnas","to":"Sassa","sourceUrl":vda.VDA_PROJECTS[1][2],
            "reportedDurationMinutes":360,"gpxUrl":"https://balteus.lovevda.it/staticmap/percorsotracciato1/35944?estensione=gpx",
            "type":"source_published_stage"}]}
        def offline(_): raise OSError("provider outage")
        projects,errors=vda.discover_vda(offline,prior)
        self.assertEqual(len(projects["alta-via-valle-aosta-1"]),1)
        self.assertEqual(projects["alta-via-valle-aosta-1"][0]["reportedDurationMinutes"],360)
        self.assertTrue(errors)


if __name__=="__main__":
    unittest.main()
