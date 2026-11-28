"""Single contract for official-source trek registry and existing OSM matches."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import assemble_treks as at

def route(id,name,lat,lon):
    return {"slug":f"osm-hiking-{id}","name":name,"trailRef":"",
            "activity":"hike","coordinates":[[lon,lat,1],[lon+.01,lat+.005,1]]}

class TrekSourcesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry=json.loads(at.REGISTRY.read_text(encoding="utf-8"))
        cls.stages=json.loads(at.STAGES.read_text(encoding="utf-8"))

    def test_every_dossier_has_provenance_and_no_geometry_claim(self):
        projects=at.build([],self.registry,self.stages)
        self.assertEqual(len(projects),29)
        self.assertEqual(len({p["slug"] for p in projects}),29)
        self.assertTrue(all(p["source"]["url"].startswith("https://") for p in projects))
        self.assertTrue(all(p["quality"]["sourceIdentityDocumented"] for p in projects))
        self.assertTrue(all(p["quality"]["sourceStagesSameAsOSMRoutesVerified"] is False
                            for p in projects))
        self.assertTrue(all(p["quality"]["routingAllowed"] is False for p in projects))
        self.assertTrue(all(not p["routeSlugs"] for p in projects))
        self.assertEqual(sum(len(p["documentedStages"]) for p in projects),24)
        self.assertEqual(sum(len(p["documentedVariants"]) for p in projects),4)
        self.assertEqual(next(p for p in projects if p["slug"]=="translagorai")
                         ["metrics"]["publishedStages"],6)
        self.assertEqual(next(p for p in projects if p["slug"]=="alta-via-dolomiti-2")
                         ["metrics"]["publishedStages"],12)

    def test_source_stages_preserve_unknown_values_and_are_not_osm_links(self):
        projects=at.build([],self.registry,self.stages)
        sicai=next(p for p in projects if p["slug"]=="sentiero-italia")
        rows=sicai["documentedStages"]
        self.assertEqual(len(rows),18)
        self.assertEqual(len({r["sourceStageId"] for r in rows}),18)
        self.assertEqual(rows[0]["sourceStageId"],"SI C01")
        self.assertEqual(rows[-1]["sourceStageId"],"SI B01")
        self.assertEqual(rows[7]["sourceStageId"],"SI C08")
        self.assertIsNone(rows[7]["reportedGainM"])
        self.assertEqual(rows[7]["reportedLossM"],800)
        self.assertEqual(rows[0]["reportedDurationMinutes"],330)
        self.assertTrue(all(not r["routeSlugs"] for r in rows))
        self.assertEqual([r["gpxUrl"] for r in rows],
                         ["https://sentieri.sat.tn.it/download/lp/si/si"+
                          str(n).zfill(2)+".gpx" for n in range(1,19)])
        trans=next(p for p in projects if p["slug"]=="translagorai")
        self.assertEqual([r["number"] for r in trans["documentedStages"]],[1,2,3,4,5,6])
        self.assertEqual([r["number"] for r in trans["documentedVariants"]],[1,3,4,6])
        self.assertTrue(all(r["gpxUrl"].startswith(
            "https://sentieri.sat.tn.it/download/lp/tl/")
            for r in trans["documentedStages"]+trans["documentedVariants"]))

    def test_editorial_mother_and_stage_dossiers_are_distinct_and_sequenced(self):
        projects=at.build([],self.registry,self.stages)
        self.assertEqual(len(projects),29)
        self.assertTrue(all(p["quality"]["seoIndexable"] and
                            len(p["editorial"]["overview"])>=240 and
                            len(p["editorial"]["planning"])>=180
                            for p in projects))
        dossiers=[(p,s) for p in projects
                  for s in p["documentedStages"]+p["documentedVariants"]]
        self.assertEqual(len(dossiers),28)
        self.assertEqual(len({(p["slug"],s["slug"]) for p,s in dossiers}),28)
        self.assertEqual(len({s["editorial"]["description"] for _,s in dossiers}),28)
        self.assertTrue(all(s["editorial"]["authoredLanguage"]=="it"
                            and s["quality"]["stageIdentitySourceDocumented"]
                            and not s["quality"]["sourceStageGraphJoinVerified"]
                            and not s["quality"]["openingAndSafetyCurrent"]
                            and len(s["editorial"]["description"])>=280
                            and len(s["editorial"]["passages"])>=2
                            and s["sourceUrl"].startswith("https://")
                            for _,s in dossiers))
        si=next(p for p in projects if p["slug"]=="sentiero-italia")
        rows=si["documentedStages"]
        self.assertEqual(rows[0]["previousStageSlug"],None)
        self.assertEqual(rows[0]["nextStageSlug"],rows[1]["slug"])
        self.assertEqual(rows[7]["previousStageSlug"],rows[6]["slug"])
        self.assertTrue(rows[7]["hasSourceNameContinuityReview"])
        self.assertEqual(rows[-1]["nextStageSlug"],None)
        self.assertEqual(rows[-1]["previousStageSlug"],rows[-2]["slug"])
        self.assertIn("700",rows[6]["editorial"]["sourceDiscrepancy"])
        self.assertEqual(rows[7]["reportedGainM"],None)
        self.assertTrue(all(s["slug"].startswith("tappa-si-") for s in rows))
        tl=next(p for p in projects if p["slug"]=="translagorai")
        self.assertEqual([v["mainStageSlug"] for v in tl["documentedVariants"]],
                         [tl["documentedStages"][k-1]["slug"] for k in (1,3,4,6)])
        self.assertTrue(all(not v["quality"]["isAlgorithmicallyProposed"]
                            for v in tl["documentedVariants"]))

    def test_lodging_is_officially_named_not_nearby_and_canonical_linked_only_if_matched(self):
        projects=at.build([],self.registry,self.stages)
        self.assertTrue(all(isinstance(p["accommodations"],list)
                            and p["accommodationInventoryComplete"] is False
                            for p in projects))
        si=next(p for p in projects if p["slug"]=="sentiero-italia")
        tl=next(p for p in projects if p["slug"]=="translagorai")
        places={a["name"]:a for stage in si["documentedStages"]
                for a in stage["accommodations"]}
        self.assertEqual(places["Rifugio Oltradige"]["verifiedAtlasPlaceLink"],
                         "/rifugi/rifugio-oltradige-osm-w-60972192/")
        self.assertEqual(places["Rifugio Contrin"]["verifiedAtlasPlaceLink"],
                         "/rifugi/rifugio-contrin-osm-w-172896399/")
        self.assertEqual(places["Rifugio Marmolada E. Castiglioni"]["verifiedAtlasPlaceLink"],
                         "/rifugi/rifugio-marmolada-castiglioni-osm-w-107176085/")
        self.assertIsNone(places["Rifugio Malga Conseria"]["verifiedAtlasPlaceLink"])
        self.assertEqual(places["Pejo paese"]["kind"],"localita_ricettiva")
        self.assertFalse(places["Pejo paese"]["specificLodgingVerified"])
        self.assertTrue(all(not x["isLiveAvailabilityConfirmed"] for x in places.values()))
        starts=tl["documentedStages"]
        self.assertEqual(starts[1]["accommodations"][0]["kind"],"bivacco")
        self.assertFalse(starts[1]["accommodations"][0]["overnightManaged"])
        self.assertEqual(starts[4]["accommodations"][0]["role"],"stage_end")
        by={p["slug"]:p for p in projects}
        self.assertTrue(next(r for r in by["alta-via-del-porfido"]["accommodations"]
                             if r["name"]=="Rifugio Tonini")["sourceIndicatedClosed"])
        self.assertTrue(next(r for r in tl["accommodations"]
                             if r["name"]=="Bivacco Aldo Moro")["notPlannedOvernight"])
        self.assertEqual(by["via-alpina"]["accommodations"],[])

    def test_additional_official_trekking_lodging_coverage(self):
        """Do not silently lose independently sourced accommodation references."""
        projects=at.build([],self.registry,self.stages)
        by={p["slug"]:p for p in projects}
        expected={
            "alta-via-dolomiti-3":5,
            "itinerario-marchetti":5,
            "sentiero-della-pace-trentino":6,
            "perimetro-del-trentino":3,
            "gta-grande-traversata-alpi":1,
            "via-vigilius":1,
        }
        for slug,n in expected.items():
            rows=by[slug]["accommodations"]
            self.assertEqual(len(rows),n,slug)
            self.assertTrue(all(row["sourceUrl"].startswith("https://")
                                and row["sourceRelation"]=="explicitly_named_in_stage_or_official_trek"
                                and not row["isLiveAvailabilityConfirmed"]
                                and not row["overnightSuitabilityVerified"]
                                for row in rows),slug)
        av3=by["alta-via-dolomiti-3"]
        self.assertEqual(av3["metrics"]["publishedDistanceKmApprox"],120)
        self.assertEqual(sum(bool(x["verifiedAtlasPlaceLink"])
                             for x in av3["accommodations"]),5)
        self.assertEqual(next(row for row in by["perimetro-del-trentino"]["accommodations"]
                              if "Busa delle Dodese" in row["name"])["kind"],"bivacco")
        self.assertFalse(by["gta-grande-traversata-alpi"]["accommodations"][0]["overnightManaged"])
        self.assertEqual(sum(not p["accommodations"] for p in projects),3)

    def test_reject_missing_lodging_sources_or_broken_canonical_link(self):
        registry=json.loads(at.ACCOMMODATIONS.read_text(encoding="utf-8"))
        del registry["stages"]["SI C01"]
        with self.assertRaisesRegex(ValueError,"Every source-published stage"):
            at.build([],self.registry,self.stages,accommodation_data=registry)
        registry=json.loads(at.ACCOMMODATIONS.read_text(encoding="utf-8"))
        registry["stages"]["SI C06"][0]["matchedPlaceSlug"]="osm-w-12345678"
        with self.assertRaisesRegex(ValueError,"Unresolved or wrong-kind"):
            at.build([],self.registry,self.stages,accommodation_data=registry)

    def test_geographic_boundaries_and_ambiguous_names_never_force_same_as(self):
        input_routes=[
            route(11,"Alta Via n. 1",46.5,12.0),
            route(12,"Alta Via n. 1",45.75,7.3),
            route(13,"Alta Via n. 2",46.5,12.0),
            route(14,"Sentiero Italia CAI",46.5,11.5),
            route(15,"Translagorai",46.2,11.7),
            route(16,"Sentiero 123",46.2,11.7),
            route(17,"Alta Via n. 10",46.5,12.0),
        ]
        projects=at.build(input_routes,self.registry,self.stages)
        by={p["slug"]:p for p in projects}
        self.assertEqual(by["alta-via-dolomiti-1"]["routeSlugs"],["osm-hiking-11"])
        self.assertEqual(by["alta-via-valle-aosta-1"]["routeSlugs"],["osm-hiking-12"])
        self.assertEqual(by["alta-via-dolomiti-2"]["routeSlugs"],["osm-hiking-13"])
        self.assertEqual(by["sentiero-italia"]["routeSlugs"],["osm-hiking-14"])
        self.assertEqual(by["translagorai"]["routeSlugs"],["osm-hiking-15"])
        self.assertTrue(all("osm-hiking-17" not in p["routeSlugs"] for p in projects))
        self.assertTrue(all("osm-hiking-16" not in p["routeSlugs"] for p in projects))
        self.assertFalse(by["translagorai"]["quality"]["completePolylineVerified"])
        self.assertTrue(by["translagorai"]["documentedStages"][0]["routeSlugs"]==[])

    def test_stage_number_does_not_claim_official_stage(self):
        r=route(22,"Translagorai, tappa 4",46.25,11.65)
        project=next(p for p in at.build([r],self.registry,self.stages)
                     if p["slug"]=="translagorai")
        self.assertEqual(len(project["stages"]),1)
        self.assertEqual(project["stages"][0]["number"],4)
        self.assertFalse(project["stages"][0]["officialStageIdentityVerified"])
        self.assertFalse(project["quality"]["sourceStagesSameAsOSMRoutesVerified"])

    def test_reject_duplicate_id_bad_provenance_and_false_stage_identity(self):
        reg=json.loads(json.dumps(self.registry))
        reg["trails"].append(reg["trails"][0])
        with self.assertRaisesRegex(ValueError,"duplicate"):
            at.build([],reg,self.stages)
        bad=json.loads(json.dumps(self.stages))
        bad["projects"]["translagorai"]["mainStages"][0]["routeSlugs"]=["osm-hiking-33"]
        with self.assertRaisesRegex(ValueError,"not claim OSM"):
            at.build([],self.registry,bad)

    def test_run_offline_on_synthetic_files_keeps_deterministic_output(self):
        with tempfile.TemporaryDirectory() as td:
            folder=Path(td)
            (folder/"routes-tiles").mkdir()
            r=route(11,"Alta Via n. 1",46.5,12.0)
            (folder/"routes-tiles/it_46_12_000.json").write_text(
                json.dumps({"routes":[r]}),encoding="utf-8")
            manifest=folder/"routes-manifest.json"
            manifest.write_text(json.dumps({"routeCount":1,"tiles":[
                {"files":["routes-tiles/it_46_12_000.json"]}]}),encoding="utf-8")
            out=folder/"treks.json"
            first=at.run(out=out,data=folder,manifest=manifest)
            previous=out.read_bytes()
            second=at.run(out=out,data=folder,manifest=manifest)
            self.assertEqual(first,second)
            self.assertEqual(out.read_bytes(),previous)
            self.assertEqual(len(first["projects"]),29)

if __name__=="__main__":
    unittest.main()
