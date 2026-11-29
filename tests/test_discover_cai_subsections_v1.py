"""Official CAI subsection discovery: identity and hierarchy are never guessed."""
import unittest
from unittest.mock import patch
from scripts.discover_cai_subsections_v1 import (
    ALLOWED_HOSTS, TARGET_2025, build, entries_from_html,
    fetch_with_coverage_retry, normalized_name, source_ok
)

SAT = {"url": "https://www.sat.tn.it/sezioni/", "mode": "sat_local_sections",
       "region": "Trentino", "parentName": "Società degli Alpinisti Tridentini",
       "minimumCount": 1}
BRESCIA = {"url": "https://organizzazione.cai.it/sez-brescia/chi-siamo/le-sottosezioni/",
           "mode": "parent_section_list", "region": "Lombardia",
           "parentName": "Brescia", "minimumCount": 1}
CALABRIA = {"url": "https://organizzazione.cai.it/gr-calabria/sezioni-e-sottosezioni/",
            "mode": "regional_list", "region": "Calabria", "minimumCount": 1}
AT = "2026-11-29T08:30:00+00:00"

SAT_HTML = """<html><nav><a href="/sezioni/">Sezioni</a>
<a href="/sezioni/ala/">Ala</a></nav><h1>Elenco sezioni SAT</h1>
<a href="https://www.sat.tn.it/sezioni/ala/">Ala</a>
<a href="/sezioni/albiano/">Albiano</a>
<a href="/sezioni/coro-della-sat/">Coro della SAT</a>
<a href="https://offsite.invalid/sezioni/fake/">Fake</a>
<a href="/news/">News</a></html>"""
BRESCIA_HTML = """<h1>Le Sottosezioni</h1>
<a href="https://caibagolino.blogspot.com/">Sottosezione di Bagolino</a>
<p>Sottosezione di Collebeato</p>
<a href="https://www.iseocai.net">Sottosezione di Iseo</a>
<a>Sottosezione Provaglio d’Iseo</a>
<p>Sezione di Brescia</p>"""
CALABRIA_HTML = """<h1>Sezioni e Sottosezioni</h1>
<a>CASTROVILLARI</a>
<a>SOTTOSEZIONE DI CERCHIARA DI CALABRIA (Sez. di Castrovillari)</a>
<a>SOTTOSEZIONE DI SERRA PEDACE (Sez. di Cosenza)</a>
<a>SOTTOSEZIONE SERRE CALABRE (Sez. di Catanzaro)</a>
<p>Questa regione dispone di diverse sottosezioni.</p>"""


class CaiSubsectionDiscoveryTests(unittest.TestCase):
    def test_2025_targets_are_not_fake_entities(self):
        self.assertEqual(TARGET_2025, {"sections": 524, "subsections": 308})

    def test_sat_local_sections_are_distinct_from_national_cai_sections(self):
        rows = entries_from_html(SAT_HTML, SAT)
        self.assertEqual({r["name"] for r in rows},
                         {"Ala", "Albiano", "Coro della SAT"})
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(r["parentName"] ==
                            "Società degli Alpinisti Tridentini" for r in rows))
        self.assertTrue(all(r["hierarchyEvidence"].startswith("SAT_") for r in rows))

    def test_brescia_parent_scope_proves_parent_without_cai_code(self):
        rows = entries_from_html(BRESCIA_HTML, BRESCIA)
        self.assertEqual({r["name"] for r in rows},
                         {"Bagolino", "Collebeato", "Iseo", "Provaglio d’Iseo"})
        self.assertTrue(all(r["parentName"] == "Brescia" for r in rows))

    def test_regional_evidence_requires_explicit_parent(self):
        rows = entries_from_html(CALABRIA_HTML, CALABRIA)
        self.assertEqual({(r["name"].casefold(), r["parentName"].casefold()) for r in rows},
                         {("cerchiara di calabria", "castrovillari"),
                          ("serra pedace", "cosenza"),
                          ("serre calabre", "catanzaro")})

    def test_calabria_nested_markup_preserves_explicit_parent(self):
        html = ('<section>SOTTOSEZIONE <strong>SERRE CALABRE</strong>'
                ' (Sez. di Catanzaro)</section>')
        rows = entries_from_html(html, CALABRIA)
        self.assertEqual([(row["name"], row["parentName"]) for row in rows],
                         [("SERRE CALABRE", "Catanzaro")])

    def test_torino_parent_anchor_labels_only_not_groups(self):
        src = {"url": "https://www.caitorino.it/gruppi-sottosezioni/",
               "mode": "parent_section_links", "region": "Piemonte",
               "parentName": "Torino", "minimumCount": 2}
        html = '''<nav><a href="/sottosezione-geat/">Sottosezione GEAT</a>
        <a href="/sottosezione-geb/">Sottosezione GEB</a>
        <a href="/gruppo-santena/">Gruppo Santena</a>
        <a href="https://untrusted.invalid/x">Sottosezione FALSA</a></nav>
        <main><a href="/sottosezione-geat/">Sottosezione GEAT - Gruppo Excelsior Alpinisti Torino &gt;</a>
        <a href="/sottosezione-geb/">Sottosezione GEB - Gruppo Escursionisti Bancari &gt;</a>
        </main>'''
        rows = entries_from_html(html, src)
        self.assertEqual({x["name"] for x in rows}, {"GEAT", "GEB"})
        self.assertTrue(all(x["parentName"] == "Torino" for x in rows))
        doc = build([src], {src["url"]: html}, AT)
        self.assertEqual(doc["quality"]["candidateCount"], 2)
        self.assertEqual(doc["quality"]["verifiedSubsectionCodes"], 0)
        self.assertFalse(doc["publishable"])

    def test_calabria_exact_visible_witness_recovers_split_markup_only(self):
        src = dict(CALABRIA, explicitLabelWitnesses=[
            "SOTTOSEZIONE SERRE CALABRE (Sez. di Catanzaro)"])
        html = ('<p>SOTTOSEZIONE <span>SERRE CALABRE</span>'
                ' (Sez. di Catanzaro)</p>')
        rows = entries_from_html(html, src)
        self.assertEqual([(x["name"], x["parentName"]) for x in rows],
                         [("SERRE CALABRE", "Catanzaro")])
        self.assertEqual(entries_from_html("<p>Le Sezioni e Sottosezioni</p>", src), [])

    def test_calabria_format_character_and_full_section_label_are_visible_evidence(self):
        src = dict(CALABRIA, explicitLabelWitnesses=[
            "SOTTOSEZIONE SERRE CALABRE (Sez. di Catanzaro)"])
        html = ('<p>SOTTOSEZIONE\u200b di <strong>SERRE CALABRE</strong>'
                ' <small>(sezione di Catanzaro)</small></p>')
        rows = entries_from_html(html, src)
        self.assertEqual([(x["name"], x["parentName"]) for x in rows],
                         [("SERRE CALABRE", "Catanzaro")])
        doc = build([src], {src["url"]: html}, AT)
        self.assertEqual(doc["quality"]["candidateCount"], 1)
        self.assertFalse(doc["publishable"])
        self.assertIsNone(doc["subsections"][0]["sourceIds"]["cai"])

    def test_actual_calabria_split_sottose_zione_is_exact_source_witness(self):
        src = dict(CALABRIA, explicitLabelWitnesses=[
            "SOTTOSEZIONE SERRE CALABRE (Sez. di Catanzaro)"])
        html = ('<a href="https://www.facebook.com/">SOTTOSE '
                '<strong>ZIONE SERRE CALABRE</strong> (Sez. di Catanzaro)</a>')
        rows = entries_from_html(html, src)
        self.assertEqual([(x["name"], x["parentName"]) for x in rows],
                         [("SERRE CALABRE", "Catanzaro")])
        misleading = ('<p>SOTTOSE ZIONE SERRE CALABRE '
                      '(Sez. di Reggio Calabria)</p>')
        self.assertEqual(entries_from_html(misleading, src), [])

    def test_calabria_witness_cannot_join_unrelated_source_blocks(self):
        src = dict(CALABRIA, explicitLabelWitnesses=[
            "SOTTOSEZIONE SERRE CALABRE (Sez. di Catanzaro)"])
        wrong_parent = ('<p>Sottosezione Serre Calabre (Sezione di Cosenza)</p>')
        self.assertEqual(entries_from_html(wrong_parent, src), [])
        unrelated = ('<p>Sottosezione Serre Calabre, notizia e informazioni'
                     ' sulle escursioni e sul turismo locale</p>'
                     '<p>Sezione di Catanzaro</p>')
        self.assertEqual(entries_from_html(unrelated, src), [])

    def test_soft_200_undercoverage_retried_once_and_not_promoted(self):
        src = dict(SAT, minimumCount=2)
        empty = "<html><h1>Sezioni SAT</h1></html>"
        with patch("scripts.discover_cai_subsections_v1.fetch",
                   side_effect=[empty, SAT_HTML]) as client:
            with patch("scripts.discover_cai_subsections_v1.time.sleep") as delay:
                recovered = fetch_with_coverage_retry(src)
        self.assertEqual(recovered, SAT_HTML)
        self.assertEqual(client.call_count, 2)
        delay.assert_called_once_with(1)
        with patch("scripts.discover_cai_subsections_v1.fetch",
                   side_effect=[empty, empty]) as client:
            with patch("scripts.discover_cai_subsections_v1.time.sleep"):
                still_degraded = fetch_with_coverage_retry(src)
        self.assertEqual(client.call_count, 2)
        self.assertFalse(build([src], {src["url"]: still_degraded}, AT)
                         ["quality"]["allSourceFloorsPassed"])

    def test_healthy_source_does_not_retry(self):
        with patch("scripts.discover_cai_subsections_v1.fetch",
                   return_value=SAT_HTML) as client:
            with patch("scripts.discover_cai_subsections_v1.time.sleep") as delay:
                self.assertEqual(fetch_with_coverage_retry(SAT), SAT_HTML)
        client.assert_called_once()
        delay.assert_not_called()

    def test_all_candidates_remain_nonpublishable_and_uncoded(self):
        sources = [SAT, BRESCIA, CALABRIA]
        htmls = {SAT["url"]: SAT_HTML, BRESCIA["url"]: BRESCIA_HTML,
                 CALABRIA["url"]: CALABRIA_HTML}
        doc = build(sources, htmls, AT)
        self.assertFalse(doc["publishable"])
        self.assertFalse(doc["nationalCurrentCoverageVerified"])
        self.assertEqual(doc["quality"]["candidateCount"], 10)
        self.assertEqual(doc["quality"]["verifiedSubsectionCodes"], 0)
        self.assertEqual(doc["quality"]["verifiedParentLinks"], 0)
        self.assertTrue(doc["quality"]["allSourceFloorsPassed"])
        self.assertEqual(doc["quality"]["conflicts"], [])
        self.assertEqual(len({e["candidateId"] for e in doc["subsections"]}), 10)
        for item in doc["subsections"]:
            self.assertIsNone(item["sourceIds"]["cai"])
            self.assertIsNone(item["parentOrganizationId"])
            self.assertFalse(item["quality"]["seoIndexable"])

    def test_verified_current_cai_parent_can_be_linked_but_child_remains_candidate(self):
        parent = {"organizationId": "org:cai:sezione:9200001",
                  "name": "BRESCIA", "sourceIds": {"cai": {
                      "tipo": "sezione", "codice": "9200001"}},
                  "identityEvidence": {
                      "crosscheck": "same_CAI_code+same_subtype+exact_name",
                      "verifiedAgainstCurrentKeyedApiAt": AT}}
        doc = build([BRESCIA], {BRESCIA["url"]: BRESCIA_HTML},
                    AT, {"organizations": [parent]})
        self.assertEqual(doc["quality"]["verifiedParentLinks"], 4)
        for item in doc["subsections"]:
            self.assertEqual(item["parentOrganizationId"],
                             "org:cai:sezione:9200001")
            self.assertIn("official_subsection_code_unverified",
                          item["reviewReasons"])
            self.assertNotIn("parent_current_cai_code_unverified",
                             item["reviewReasons"])
            self.assertFalse(item["quality"]["publishable"])

    def test_unverified_or_ambiguous_parent_must_not_link(self):
        parent = {"organizationId": "org:cai:sezione:9200001",
                  "name": "Brescia", "sourceIds": {"cai": {"tipo": "sezione"}},
                  "identityEvidence": {}}
        doc = build([BRESCIA], {BRESCIA["url"]: BRESCIA_HTML},
                    AT, {"organizations": [parent]})
        self.assertEqual(doc["quality"]["verifiedParentLinks"], 0)

    def test_no_untrusted_source_or_fake_sat_path(self):
        with self.assertRaises(ValueError):
            source_ok(dict(SAT, url="https://evil.example/sezioni/"))
        with self.assertRaises(ValueError):
            source_ok(dict(SAT, url="http://www.sat.tn.it/sezioni/"))
        with self.assertRaises(ValueError):
            source_ok(dict(SAT, url="https://www.sat.tn.it/sezioni/ala/"))
        with self.assertRaises(ValueError):
            source_ok(dict(CALABRIA, mode="sat_local_sections"))

    def test_source_minimum_failure_reported_not_relabelled_complete(self):
        src = dict(SAT, minimumCount=200)
        result = build([src], {src["url"]: SAT_HTML}, AT)
        self.assertFalse(result["quality"]["allSourceFloorsPassed"])
        self.assertFalse(result["publishable"])

    def test_normalized_names_consistent(self):
        self.assertEqual(normalized_name("  BRESCIA  "), normalized_name("Brescia"))
        self.assertEqual(normalized_name("Provaglio d’Iseo"),
                         normalized_name("Provaglio d’Iseo"))


    def test_campania_explicit_heading_parents_and_no_personal_data(self):
        src = {"url": "https://www.caicampania.it/chi-siamo/sottosezioni/",
               "mode": "regional_heading_blocks", "region": "Campania",
               "minimumCount": 2}
        html = """<nav><a>Sottosezioni</a></nav><main>
          <h1>Sottosezione di NUSCO</h1>
          <h2>sottosezione della sezione di AVELLINO</h2>
          <p>Reggente: Mario Rossi, telefono 333-111111</p>
          <h1>Sottosezione di ISCHIA e PROCIDA</h1>
          <h2>sottosezione della sezione di NAPOLI</h2>
          <h1>Sottosezione di PROVA</h1><p>Sezione di Milano</p>
          </main>"""
        rows = entries_from_html(html, src)
        self.assertEqual({(r["name"], r["parentName"]) for r in rows},
                         {("NUSCO", "AVELLINO"), ("ISCHIA e PROCIDA", "NAPOLI")})
        doc = build([src], {src["url"]: html}, AT)
        self.assertEqual(doc["quality"]["candidateCount"], 2)
        self.assertNotIn("Mario Rossi", str(doc))
        self.assertNotIn("333-111111", str(doc))
        self.assertTrue(all(r["parentOrganizationId"] is None
                            and r["sourceIds"]["cai"] is None
                            for r in doc["subsections"]))

    def test_invalid_campania_hostname_and_path_fail_closed(self):
        src = {"url": "https://www.caicampania.it/chi-siamo/sottosezioni/",
               "mode": "regional_heading_blocks", "region": "Campania"}
        source_ok(src)
        with self.assertRaises(ValueError):
            source_ok(dict(src, url="https://organizzazione.cai.it/gr-campania/"))
        with self.assertRaises(ValueError):
            source_ok(dict(src, url="https://www.caicampania.it/chi-siamo/sezioni/"))

if __name__ == "__main__":
    unittest.main()
