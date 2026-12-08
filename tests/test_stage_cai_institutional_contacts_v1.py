from copy import deepcopy
import unittest

from scripts.stage_cai_institutional_contacts_v1 import stage


class StageCaiContactsTest(unittest.TestCase):
    def setUp(self):
        def row(code, gate):
            oid = f"org:cai:sezione:{code}"
            return {"id": oid, "organizationId": oid, "subtype": "cai_section", "quality": {"gate": gate},
                    "sourceIds": {"cai": {"tipo": "sezione", "codice": code}},
                    "headOffice": {"addressLines": ["Via di prova", "Città"]},
                    "contacts": [{"type": "email", "value": "test@example.org"}],
                    "boardLinks": [{"title": "Keep"}]}
        self.base = {"schemaVersion": "CAI_NATIONAL_SOURCE_PROFILES_V1",
                     "entities": [row("0001", "G0"), row("0002", "G0")]}
        self.dossiers = {"releaseChannel": "CAI_ORGANIZATIONS_G1_G2", "isPublished": True,
                         "entities": [row("0002", "G2")]}
        self.batch = {"schemaVersion": "CAI_PUBLIC_CONTACT_CANDIDATES_V1", "reviewOnly": True,
                      "publishableDataset": False,
                      "rows": [{"organizationId": f"org:cai:sezione:{code}", "onlyWhenNoPublishedTelephone": True,
                                "scope": "Recapito di segreteria della sezione",
                                "contact": {"type": "telefono", "value": "+3906123456",
                                            "sourceId": f"cai:sezione:{code}", "sourceUrl": "https://example.org/contatti",
                                            "checkedAt": "2026-12-08"}} for code in ("0001", "0002")]}

    def test_only_effective_section_contacts_change_and_inputs_are_unmodified(self):
        before = deepcopy((self.base, self.dossiers, self.batch))
        base, dossiers, report = stage(self.base, self.dossiers, self.batch)
        self.assertEqual(before, (self.base, self.dossiers, self.batch))
        self.assertEqual(report["before"], {"profiles": 2, "complete": 0})
        self.assertEqual(report["after"], {"profiles": 2, "complete": 2})
        for row in [base["entities"][0], dossiers["entities"][0]]:
            self.assertEqual(row["contacts"].pop()["type"], "telefono")
        self.assertEqual((base, dossiers), (self.base, self.dossiers))

    def test_keeps_existing_phone_and_reapplication_is_a_noop(self):
        self.base["entities"][0]["contacts"].append({"type": "telefono", "value": "+3906654321"})
        base, dossiers, report = stage(self.base, self.dossiers, self.batch)
        self.assertEqual(report["skippedExistingPhones"], ["org:cai:sezione:0001"])
        self.assertEqual(base, self.base)
        new_base, new_dossiers, again = stage(base, dossiers, self.batch)
        self.assertEqual((new_base, new_dossiers), (base, dossiers))
        self.assertFalse(again["added"])

    def test_rejects_mismatched_unknown_duplicate_or_personal_candidates(self):
        for case in ("mismatch", "unknown", "duplicate", "mobile", "insecure"):
            with self.subTest(case=case):
                batch = deepcopy(self.batch)
                row = batch["rows"][0]
                if case == "mismatch":
                    row["contact"]["sourceId"] = "cai:sezione:0002"
                elif case == "unknown":
                    row["organizationId"] = "org:cai:sezione:0003"
                elif case == "duplicate":
                    batch["rows"].append(row)
                elif case == "mobile":
                    row["contact"]["value"] = "+393331234567"
                else:
                    row["contact"]["sourceUrl"] = "http://example.org/contatti"
                with self.assertRaises(ValueError):
                    stage(self.base, self.dossiers, batch)
