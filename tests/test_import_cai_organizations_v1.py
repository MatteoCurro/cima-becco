"""Offline QA gates for Cima Becco §34 CAI sections importer."""
import copy
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts.import_cai_organizations_v1 import (
    DIRECTORY, discover_candidates, digest, endpoint_url, fetch, key_for,
    minimized_payload, normalize, run, stable_record, validate_registry,
)

AT = "2026-11-28T19:00:00+00:00"
KEY = "cai:sezione:9220008"
URL = endpoint_url("sezione", "9220008")
SEED = {"tipo": "sezione", "codice": "9220008", "sourceKey": KEY,
        "evidenceUrl": URL, "expectedName": "Padova"}


def sample():
    return [
        {"class": "generiche", "titlePage": "SEZ. PADOVA", "contents": [
            {"title": "Informazioni", "datas": [
                {"class": "pec", "value": "padova@pec.cai.it"},
                {"class": "telefono", "value": "0498750842"},
                {"class": "email", "value": "padova@cai.it"},
                {"class": "cf", "value": "80018900284"},
                {"class": "piva", "value": "02262470285"},
                {"class": "numeroiscritti", "value": "4322*"},
                {"class": "regione", "value": "Veneto"},
                {"class": "orari", "value": "<ul><li>lunedì: 17.30-19.30</li></ul>"},
                {"class": "sitoweb", "value": "www.caipadova.it", "href": "http://www.caipadova.it"},
                {"class": "fondazione", "value": "1908"}
            ]}
        ]},
        {"class": "indirizzi", "contents": [
            {"title": "Sede legale", "datas": [
                {"class": "indirizzo1", "value": "Via Giovanni Gradenigo 10"},
                {"class": "indirizzo2", "value": "PADOVA - 35131 (PD)"}
            ]}
        ]}
    ]


class CaiNormalizationTests(unittest.TestCase):
    def test_agai_national_section_exact_current_official_crosswalk(self):
        # CAI explicitly lists AGAI as a national section; its current keyed
        # endpoint abbreviates the name and omits the "SEZ." label.
        seed = {"tipo": "sezione", "codice": "9200002",
                "sourceKey": "cai:sezione:9200002",
                "expectedName": "Associazione Guide Alpine Italiane",
                "evidenceUrl": DIRECTORY + "sezione?codice=9200002"}
        payload = sample()
        payload[0]["titlePage"] = "ASSOC.GUIDE ALPINE ITAL."
        org, minimized = normalize(seed, payload, AT)
        self.assertEqual(org["organizationId"], "org:cai:sezione:9200002")
        self.assertEqual(org["subtype"], "cai_section")
        self.assertEqual(org["name"], "Associazione Guide Alpine Italiane")
        self.assertEqual(org["aliases"], ["ASSOC.GUIDE ALPINE ITAL."])
        self.assertEqual(org["facts"]["sectionScope"]["value"], "national")
        self.assertTrue(org["facts"]["sectionScope"]["sourceUrl"].startswith(
            "https://www.cai.it/sezioni-territoriali/sezioni-nazionali/"))
        self.assertFalse(org["quality"]["publishable"])
        self.assertFalse(org["quality"]["seoIndexable"])

    def test_agai_alias_does_not_allow_name_or_code_guessing(self):
        payload = sample()
        payload[0]["titlePage"] = "ASSOC.GUIDE ALPINE ITAL."
        seed = {"tipo": "sezione", "codice": "9200002",
                "sourceKey": "cai:sezione:9200002",
                "expectedName": "Associazione Guide Alpine Italiane",
                "evidenceUrl": DIRECTORY + "sezione?codice=9200002"}
        for tamper in ({"expectedName": "Falsa Associazione"},
                       {"codice": "9200003", "sourceKey": "cai:sezione:9200003"},
                       {"evidenceUrl": "https://evil.example/sezione?codice=9200002"},
                       {"tipo": "sottosezione", "sourceKey": "cai:sottosezione:9200002"}):
            with self.subTest(tamper=tamper):
                with self.assertRaises(ValueError):
                    normalize({**seed, **tamper}, payload, AT)
        other = sample()
        other[0]["titlePage"] = "ASSOC.GUIDE ALPINE ALTRE."
        with self.assertRaises(ValueError):
            normalize(seed, other, AT)

    def test_id_is_source_key_and_g0_does_not_publish(self):
        record, _ = normalize(SEED, sample(), AT)
        self.assertEqual(record["id"], "org:" + KEY)
        self.assertEqual(record["kind"], "organization")
        self.assertEqual(record["subtype"], "cai_section")
        self.assertIsNone(record["slug"])
        self.assertIsNone(record["headOffice"]["geo"])
        self.assertFalse(record["quality"]["seoIndexable"])
        self.assertFalse(record["quality"]["publishable"])
        self.assertEqual(record["quality"]["gate"], "G0")
        self.assertEqual(record["relations"], [])

    def test_does_not_leak_tax_ids_members_or_undated_hours(self):
        record, raw = normalize(SEED, sample(), AT)
        raw_text = json.dumps(raw)
        record_text = json.dumps(record)
        for excluded in ("80018900284", "02262470285", "4322*", "17.30-19.30"):
            self.assertNotIn(excluded, raw_text + record_text)
        self.assertIn("members_count_reference_year_not_confirmed",
                      record["quality"]["reviewReasons"])
        self.assertIn("opening_hours_dated_validity_not_confirmed",
                      record["quality"]["reviewReasons"])

    def test_source_and_date_attached_to_foundation(self):
        record, _ = normalize(SEED, sample(), AT)
        fact = record["facts"]["foundationYearReported"]
        self.assertEqual(fact["value"], 1908)
        self.assertEqual(fact["unit"], "year")
        self.assertEqual(fact["sourceId"], KEY)
        self.assertEqual(fact["sourceUrl"], URL)
        self.assertEqual(fact["retrievedAt"], AT)
        self.assertIsNone(fact["licence"])

    def test_institutional_address_is_not_geocoded_or_treated_as_facility(self):
        record, _ = normalize(SEED, sample(), AT)
        self.assertEqual(record["headOffice"]["officeType"], "legal_office_reported")
        self.assertEqual(len(record["headOffice"]["addressLines"]), 2)
        self.assertEqual(record["physicalOffices"], [])
        self.assertEqual(record["ownedFacilities"], [])
        self.assertEqual(record["operatedFacilities"], [])
        self.assertEqual(record["managedTrails"], [])

    def test_contact_and_site_are_source_reported(self):
        record, _ = normalize(SEED, sample(), AT)
        self.assertEqual({x["type"] for x in record["contacts"]},
                         {"pec", "email", "telefono"})
        self.assertEqual(record["websites"][0]["url"], "http://www.caipadova.it")
        self.assertEqual(record["contacts"][0]["sourceId"], KEY)

    def test_mismatched_name_is_rejected_not_merged(self):
        wrong = dict(SEED, expectedName="Venezia")
        with self.assertRaisesRegex(ValueError, "mismatch"):
            normalize(wrong, sample(), AT)

    def test_section_and_subsection_cannot_be_swapped(self):
        wrong = dict(SEED, tipo="sottosezione", codice="12345",
                     sourceKey="cai:sottosezione:12345")
        with self.assertRaisesRegex(ValueError, "subtype"):
            normalize(wrong, sample(), AT)

    def test_subsection_has_no_guessed_parent(self):
        payload = copy.deepcopy(sample())
        payload[0]["titlePage"] = "SOTTOSEZ. ESEMPIO"
        seed = dict(SEED, tipo="sottosezione", codice="12345",
                    sourceKey="cai:sottosezione:12345", expectedName="Esempio")
        rec, _ = normalize(seed, payload, AT)
        self.assertEqual(rec["subtype"], "cai_subsection")
        self.assertIsNone(rec["parentOrganizationId"])
        self.assertIn("parent_organization_unverified", rec["quality"]["reviewReasons"])

    def test_invalid_year_is_not_converted_to_zero_or_now(self):
        bad = copy.deepcopy(sample())
        bad[0]["contents"][0]["datas"][-1]["value"] = "-1"
        record, _ = normalize(SEED, bad, AT)
        self.assertNotIn("foundationYearReported", record["facts"])

    def test_duplicate_source_field_rejects(self):
        bad = copy.deepcopy(sample())
        bad[0]["contents"][0]["datas"].append({"class": "regione", "value": "Lazio"})
        with self.assertRaisesRegex(ValueError, "duplicate"):
            normalize(SEED, bad, AT)

    def test_multiple_official_phones_and_contacts_are_valid(self):
        payload = copy.deepcopy(sample())
        datas = payload[0]["contents"][0]["datas"]
        datas.extend([
            {"class": "telefono", "value": "+39 049 8750842"},
            {"class": "telefono", "value": "049 701122"},
            {"class": "email", "value": "segreteria@caipadova.it"},
            {"class": "email", "value": "SEGreteria@caipadova.it"},
        ])
        entity, _ = normalize(SEED, payload, AT)
        contacts = entity["contacts"]
        self.assertEqual(len([v for v in contacts if v["type"] == "telefono"]), 3)
        self.assertEqual(len([v for v in contacts if v["type"] == "email"]), 2)
        self.assertEqual({v["value"] for v in contacts if v["type"] == "telefono"},
                         {"0498750842", "+39 049 8750842", "049 701122"})
        self.assertTrue(all(v["sourceUrl"] == URL for v in contacts))
        self.assertEqual(entity["quality"]["gate"], "G0")
        self.assertFalse(entity["quality"]["seoIndexable"])

    def test_multiple_hours_and_membership_values_do_not_poison_identity(self):
        payload = copy.deepcopy(sample())
        datas = payload[0]["contents"][0]["datas"]
        datas.extend([
            {"class": "orari", "value": "lunedi 18-20"},
            {"class": "orari", "value": "mercoledi 18-20"},
            {"class": "numeroiscritti", "value": "123"},
            {"class": "numeroiscritti", "value": "124"},
        ])
        entity, _ = normalize(SEED, payload, AT)
        self.assertEqual(entity["quality"]["gate"], "G0")
        self.assertIn("multiple_official_opening_hours_unresolved",
                      entity["quality"]["reviewReasons"])
        self.assertIn("multiple_membership_counts_year_unresolved",
                      entity["quality"]["reviewReasons"])
        self.assertNotIn("openingHours", entity["facts"])
        self.assertNotIn("membersCount", entity["facts"])
        self.assertFalse(entity["quality"]["seoIndexable"])

    def test_registry_blocks_guesses_duplicates_and_external_urls(self):
        entry = {"tipo": "sezione", "codice": "9220008", "evidenceUrl": URL}
        with self.assertRaises(ValueError):
            validate_registry([entry, entry])
        with self.assertRaises(ValueError):
            validate_registry([dict(entry, codice="9220009", evidenceUrl="http://example.org")])
        with self.assertRaises(ValueError):
            key_for("unknown", "9220008")
        with self.assertRaises(ValueError):
            key_for("sezione", "abc")

    def test_invalid_cai_schema_rejected(self):
        with self.assertRaisesRegex(ValueError, "root"):
            minimized_payload({"generiche": []})
        with self.assertRaisesRegex(ValueError, "duplicate"):
            minimized_payload([sample()[0], sample()[0]])

    def test_directory_probe_is_not_an_id_generator(self):
        html = ('<a href="' + URL.replace("&", "&amp;") + '">Padova</a>'
                '<p>9220009</p><a href="/other?codice=9220010">No</a>')
        self.assertEqual(discover_candidates(html.encode()), [KEY])

    def test_projection_digest_stable_for_same_snapshot(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            registry = base / "registry.json"
            registry.write_text(json.dumps([{
                "tipo": "sezione", "codice": "9220008",
                "evidenceUrl": URL, "expectedName": "Padova"
            }]), encoding="utf-8")
            snapshot = base / "snapshot.json"
            snapshot.write_text(json.dumps({
                "retrievedAt": AT, "records": {KEY: sample()}
            }), encoding="utf-8")
            def args(output, previous=None, publish=False):
                return SimpleNamespace(registry=str(registry), snapshot=str(snapshot),
                                       previous=previous, output=str(output), pilot=True,
                                       dry_run=True, publish=publish,
                                       probe_directory=False, limit=1)
            first = base / "first"
            r1 = run(args(first))
            second = base / "second"
            r2 = run(args(second, str(first / "normalized.json")))
            self.assertEqual(r1["projectionDigest"], r2["projectionDigest"])
            self.assertEqual(r1["new"], 1)
            self.assertEqual(r2["new"], 0)
            self.assertEqual(r2["unchanged"], 1)
            self.assertEqual(r2["missing"], 0)
            self.assertEqual(r2["publishedG2"], 0)
            self.assertEqual(r2["seoPagesCreated"], 0)
            self.assertEqual((first / "normalized.json").read_bytes(),
                             (second / "normalized.json").read_bytes())
            with self.assertRaisesRegex(RuntimeError, "blocked"):
                run(args(base / "blocked", publish=True))
            self.assertFalse((base / "blocked" / "public").exists())

    def test_failed_snapshot_keeps_no_records_and_flags_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            reg = base / "registry.json"
            reg.write_text(json.dumps([{"tipo": "sezione", "codice": "9220008",
                                        "evidenceUrl": URL, "expectedName": "Padova"}]))
            snap = base / "snapshot.json"
            snap.write_text(json.dumps({"retrievedAt": AT, "records": {
                KEY: [{"class": "generiche", "titlePage": "SEZ. PADOVA",
                       "contents": [{"datas": "unexpected"}]}]
            }}))
            args = SimpleNamespace(registry=str(reg), snapshot=str(snap),
                                   previous=None, output=str(base / "out"),
                                   pilot=True, dry_run=True, publish=False,
                                   probe_directory=False, limit=1)
            with self.assertRaisesRegex(RuntimeError, "rejected"):
                run(args)
            report = json.loads((base / "out" / "report.json").read_text())
            self.assertEqual(report["rejected"], 1)
            self.assertEqual(report["feedStatus"], "degraded")
            self.assertEqual(report["parsedCount"], 0)


class CaiHttpFailureTests(unittest.TestCase):
    class FakeResponse:
        status = 200
        headers = {"ETag": '"a-test-etag"', "Last-Modified": "Sat, 28 Nov 2026 00:00:00 GMT"}

        def __init__(self, data=b"[]", final_url=URL):
            self.data = data
            self.final_url = final_url

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def geturl(self):
            return self.final_url

        def read(self, _maximum):
            return self.data

    def test_429_retries_but_within_limit(self):
        blocked = HTTPError(URL, 429, "rate limited", {}, None)
        with patch("scripts.import_cai_organizations_v1.urlopen",
                   side_effect=[blocked, self.FakeResponse()]) as mocked, \
             patch("scripts.import_cai_organizations_v1.time.sleep") as sleep:
            body, info = fetch(URL, retries=2)
        self.assertEqual(body, b"[]")
        self.assertEqual(info["status"], 200)
        self.assertEqual(mocked.call_count, 2)
        self.assertEqual(sleep.call_count, 1)

    def test_403_is_fail_closed_without_retry(self):
        with patch("scripts.import_cai_organizations_v1.urlopen",
                   side_effect=HTTPError(URL, 403, "forbidden", {}, None)) as mocked:
            with self.assertRaisesRegex(RuntimeError, "403"):
                fetch(URL, retries=2)
        self.assertEqual(mocked.call_count, 1)

    def test_503_exhaustion_is_finite_and_fail_closed(self):
        with patch("scripts.import_cai_organizations_v1.urlopen",
                   side_effect=HTTPError(URL, 503, "unavailable", {}, None)) as mocked, \
             patch("scripts.import_cai_organizations_v1.time.sleep"):
            with self.assertRaisesRegex(RuntimeError, "503"):
                fetch(URL, retries=2)
        self.assertEqual(mocked.call_count, 3)

    def test_external_redirect_never_accepted(self):
        with patch("scripts.import_cai_organizations_v1.urlopen",
                   return_value=self.FakeResponse(final_url="https://example.com/json")):
            with self.assertRaisesRegex(ValueError, "redirect"):
                fetch(URL, retries=0)

    def test_non_cai_url_is_blocked_before_request(self):
        with patch("scripts.import_cai_organizations_v1.urlopen") as mocked:
            with self.assertRaises(ValueError):
                fetch("https://example.com/cai")
        mocked.assert_not_called()


if __name__ == "__main__":
    unittest.main()
