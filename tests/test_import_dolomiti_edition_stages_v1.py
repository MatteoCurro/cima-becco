"""Source edition census and factual gating for Alta Vie Dolomiti 1–8."""
import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"scripts"))
import import_dolomiti_edition_stages_v1 as imp
import assemble_treks as asm

DOC=json.loads(imp.REGISTRY.read_text(encoding="utf-8"))
ROMANS=["I","II","III","IV","V","VI","VII","VIII","IX",
        "X","XI","XII","XIII"]

def fixture(entry):
    chunks=["<main>"]
    for i in range(1,entry["expectedSourceStages"]+1):
        route=f"Rifugio {i} - Rifugio {i+1}"
        if entry["trekNumber"]==7 and i==1:
            route="Rifugio Dolada al Passo di Valbona"
        if entry["trekNumber"]==1 and i==1:
            route="Lago di Braies - Rifugio Biella - Croda del Becco"
        duration="2 + 5 ore" if entry["trekNumber"]==2 and i==6 else "3 ore e 30 minuti"
        chunks.append(
            f"<h3>{ROMANS[i-1]} tappa: {route}</h3>"
            f"<p>Dislivello: 900 m in salita, 60 m in discesa</p>"
            f"<p>Lunghezza: 6 km circa</p>"
            f"<p>Tempo di percorrenza: {duration}</p>"
            f"<p>Sentiero: n. 1</p>"
            f"<p>Difficoltà: EEA con tratti attrezzati</p>"
        )
    return ("".join(chunks)+"</main>").encode()

class DolomitiStageEditionTests(unittest.TestCase):
    def test_source_edition_has_66_numbered_facts_without_dmo_conflation(self):
        self.assertEqual(len(DOC["projects"]),8)
        self.assertEqual(sum(x["expectedSourceStages"] for x in DOC["projects"]),66)
        self.assertEqual(DOC["projects"][1]["expectedSourceStages"],13)
        self.assertEqual(len({x["sourceIndex"] for x in DOC["projects"]}),8)
        rows,errors=imp.run(lambda url:fixture(next(
            entry for entry in DOC["projects"] if entry["sourceIndex"]==url)))
        self.assertFalse(errors,errors)
        self.assertEqual(sum(len(x) for x in rows.values()),66)
        self.assertEqual(len(rows["alta-via-dolomiti-2"]),13)
        self.assertTrue(all(s["sourceStageNumberVerified"] for r in rows.values() for s in r))
        self.assertTrue(all(not s.get("gpxUrl") for r in rows.values() for s in r))
        self.assertTrue(all(not s.get("geometryPath") for r in rows.values() for s in r))
        self.assertTrue(all(s.get("sourceEditionDiscrepancy") for s in rows["alta-via-dolomiti-2"]))

    def test_ambiguous_multiplace_titles_stay_g0(self):
        e=DOC["projects"][0]
        rows=imp.parse_publisher_page(fixture(e),e)
        self.assertFalse(rows[0]["detailVerified"])
        self.assertTrue(rows[0]["reviewRequired"])
        self.assertIsNone(rows[0]["from"])
        self.assertIn("Croda del Becco",rows[0]["sourceStageTitle"])
        self.assertTrue(rows[1]["detailVerified"])
        self.assertEqual(rows[1]["reportedDistanceKm"],6)
        self.assertEqual(rows[1]["reportedDurationMinutes"],210)
        self.assertEqual(rows[1]["reportedGainM"],900)
        self.assertEqual(rows[1]["reportedLossM"],60)
        self.assertEqual(rows[1]["reportedDifficulty"],"EEA con tratti attrezzati")
        self.assertNotIn("geometryPath",rows[1])

    def test_source_ambiguous_al_titles_and_composite_times_not_promoted(self):
        p7=DOC["projects"][6]
        rows=imp.parse_publisher_page(fixture(p7),p7)
        self.assertFalse(rows[0]["detailVerified"])
        self.assertTrue(rows[0]["reviewRequired"])
        p2=DOC["projects"][1]
        stages=imp.parse_publisher_page(fixture(p2),p2)
        self.assertIsNone(stages[5]["reportedDurationMinutes"])
        self.assertEqual(stages[5]["reportedDurationRaw"],"2 + 5 ore")

    def test_exact_audited_alta_via7_stage_endpoints(self):
        entry=DOC["projects"][6]
        modified=fixture(entry).replace(
            b"I tappa: Rifugio Dolada al Passo di Valbona",
            b"I tappa: Rifugio Dolomieu al Dolada al Passo di Valbona")
        rows=imp.parse_publisher_page(modified,entry)
        self.assertEqual(rows[0]["from"],"Rifugio Dolomieu al Dolada")
        self.assertEqual(rows[0]["to"],"Passo di Valbona")
        self.assertTrue(rows[0]["detailVerified"])
        self.assertEqual(rows[0]["sourceEndpointResolution"],
                         "exact_publisher_title_audited_endpoints")
        self.assertFalse(rows[1]["detailVerified"])
        self.assertTrue(rows[1].get("reviewRequired",False))
        self.assertEqual(rows[1]["sourceEndpointResolution"],"manual_source_title_conflict_g0")

    def test_explicit_final_refuge_and_route_note_qualifiers(self):
        self.assertEqual(imp.endpoint_title(
            "Sesto - Rifugio Emilio-Comici - Rifugio Carducci")[:3],
            ("Sesto","Rifugio Carducci",["Rifugio Emilio-Comici"]))
        self.assertEqual(imp.endpoint_title(
            "Feltre - Malga Pàoda attraverso il Monte Tomatico")[:2],
            ("Feltre","Malga Pàoda"))
        self.assertEqual(imp.endpoint_title(
            "Rifugio Bassano - Bassano del Grappa per la Val dei Lebi")[:2],
            ("Rifugio Bassano","Bassano del Grappa"))
        self.assertEqual(imp.endpoint_title(
            "Lago di Braies - Rifugio Biella - Croda del Becco")[:2],
            (None,None))
        self.assertEqual(imp.parse_duration_range(
            "da 7 ore a 7 ore e 30 minuti a seconda del percorso scelto"),
            (420,450))

    def test_ambiguous_alternative_overnight_destination_stays_g0(self):
        source="Bivacco Toffolon al Rifugio Semenza – Bivacco Lastè"
        start,end,parts,note=imp.endpoint_title(source)
        self.assertIsNone(start)
        self.assertIsNone(end)
        self.assertTrue(note)
        self.assertIn("Rifugio Semenza",parts[0])

    def test_missing_or_duplicate_official_source_rows_fail_closed(self):
        p=DOC["projects"][0]
        good=fixture(p)
        with self.assertRaisesRegex(ValueError,"expected"):
            imp.parse_publisher_page(good.replace(b"XII tappa:",b"Section:"),p)
        with self.assertRaisesRegex(ValueError,"order"):
            imp.parse_publisher_page(good.replace(b"XII tappa:",b"XI tappa:"),p)

    def test_cache_cannot_be_dropped_during_source_outage(self):
        p=DOC["projects"][0]
        saved=imp.parse_publisher_page(fixture(p),p)
        errors=[]
        def offline(url):
            raise OSError("source down")
        rows,errors=imp.run(offline,prior={p["trekSlug"]:saved})
        self.assertEqual(len(rows[p["trekSlug"]]),12)
        self.assertTrue(errors)

    def test_compile_g1_to_existing_atlas_and_exclude_g0(self):
        source=json.loads(asm.REGISTRY.read_text(encoding="utf-8"))
        stages=json.loads(asm.STAGES.read_text(encoding="utf-8"))
        projects=asm.build([],source,stages)
        p=DOC["projects"][0]
        rows=imp.parse_publisher_page(fixture(p),p)
        appended=asm._attach_official_harvest(projects,{
            "schemaVersion":"1.0",
            "projects":{p["trekSlug"]:rows},
            "tracks":{}})
        mother=next(x for x in appended if x["slug"]==p["trekSlug"])
        self.assertEqual(len(mother["documentedStages"]),11)
        self.assertNotIn("tappa-avd1-01",{x["slug"] for x in mother["documentedStages"]})
        self.assertFalse(any(x["quality"]["sourceGpxGeometryValidated"]
                             for x in mother["documentedStages"]))
        self.assertTrue(all(x["editorial"]["authoringMethod"]==
                   "editorial_template_from_verified_stage_facts"
                   for x in mother["documentedStages"]))

if __name__=="__main__":
    unittest.main()
