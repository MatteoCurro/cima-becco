"""Strict offline tests: CAI G1/G2, event board, emblems, typed links and provenance."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

from scripts.build_cai_organizations_g1_g2_v1 import (
    build, normalize_one, verified_media, verified_relation, news_item, slugify
)
from scripts.import_cai_organizations_v1 import normalize

NOW = "2026-11-29T04:40:00+00:00"
ORG = "org:cai:sezione:9220008"
URL = "https://www.caipadova.it/sezione/"
API = "https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9220008&tipo=sezione"


def g0_record():
    seed = {"tipo": "sezione", "codice": "9220008",
            "sourceKey": "cai:sezione:9220008", "evidenceUrl": API,
            "expectedName": "Padova"}
    payload = [{"class": "generiche", "titlePage": "SEZ. PADOVA",
                "contents": [{"title": "Informazioni", "datas": [
                    {"class": "regione", "value": "Veneto"},
                    {"class": "fondazione", "value": "1908"}]}]},
               {"class": "indirizzi", "contents": [
                   {"title": "Sede legale", "datas": [
                       {"class": "indirizzo1", "value": "Via Giovanni Gradenigo 10"},
                       {"class": "indirizzo2", "value": "PADOVA 35131"}]}]}]
    return normalize(seed, payload, NOW)[0]


def evidence():
    return {"organizationId": ORG, "identityName": "Padova", "identityVerified": True,
            "headOfficeConfirmed": True, "officialSiteVerified": True,
            "historyFactsVerified": True,
            "sourceUrl": URL, "checkedAt": NOW,
            "boardLinks": [
                {"kind": "courses", "name": "Corsi", "sourceUrl": "https://www.caipadova.it/corsi/", "checkedAt": NOW},
                {"kind": "news", "name": "Notizie", "sourceUrl": "https://www.caipadova.it/news/", "checkedAt": NOW}
            ], "boardItems": [], "media": [], "relations": [],
            "editorial": {"description": "La sezione del Club Alpino Italiano di Padova, fondata nel 1908, dispone di una sede legale nel quartiere Porta Portello. L'organizzazione propone percorsi formativi ed escursioni attraverso gruppi e commissioni. Le attività e le rispettive date sono pubblicate nei canali ufficiali sezionali. La consultazione dei programmi è necessaria prima di qualsiasi iscrizione o partecipazione.",
                          "history": "Fondazione 1908", "authoredOriginal": True,
                          "sourceUrl": "https://www.caipadova.it/gruppi/commissione-rifugi-e-bivacchi/storia/",
                          "checkedAt": NOW}}


class G1G2Tests(unittest.TestCase):
    def test_padova_promotes_to_g2_with_original_verified_facts(self):
        doc = normalize_one(g0_record(), evidence(), NOW)
        self.assertEqual(doc["quality"]["gate"], "G2")
        self.assertTrue(doc["quality"]["seoIndexable"])
        self.assertEqual(doc["id"], ORG)
        self.assertEqual(doc["slug"], "cai-padova")
        self.assertEqual(doc["textSources"][0]["licence"], "original_editorial")
        self.assertIsNone(doc["headOffice"]["geo"])
        self.assertEqual(len(doc["boardLinks"]), 2)
        self.assertEqual(doc["relations"], [])

    def test_g1_can_exist_without_editorial_and_must_be_noindex(self):
        e = evidence()
        e.pop("editorial")
        doc = normalize_one(g0_record(), e, NOW)
        self.assertEqual(doc["quality"]["gate"], "G1")
        self.assertFalse(doc["quality"]["seoIndexable"])
        self.assertIsNone(doc["description"])

    def test_bad_identity_cannot_get_a_page(self):
        for change in ({"identityName": "Padova Falsa"},
                       {"identityVerified": False},
                       {"headOfficeConfirmed": False},
                       {"sourceUrl": "http://www.caipadova.it"}):
            e = dict(evidence(), **change)
            with self.assertRaises(ValueError):
                normalize_one(g0_record(), e, NOW)

    def test_nearby_refuges_are_never_inferred(self):
        doc = normalize_one(g0_record(), evidence(), NOW)
        self.assertEqual(doc["relations"], [])
        self.assertEqual(doc["ownedFacilities"], [])
        self.assertEqual(doc["managedTrails"], [])

    def test_unlicensed_or_unverified_logo_is_rejected(self):
        rec = {"kind": "institutional_logo", "organizationId": ORG,
               "url": "https://example.it/logo.png", "sourceUrl": URL,
               "checkedAt": NOW, "subjectVerified": True,
               "reuseAllowed": False, "author": "Section", "licence": None}
        image, reason = verified_media(rec, ORG)
        self.assertIsNone(image)
        self.assertEqual(reason, "media_licence_or_identity_unverified")
        rec["reuseAllowed"] = True
        rec["licence"] = "CC BY 4.0"
        image, reason = verified_media(rec, ORG)
        self.assertIsNone(reason)
        self.assertEqual(image["kind"], "institutional_logo")
        self.assertTrue(image["subjectVerified"])

    def test_unverified_media_blocks_g2(self):
        e = evidence()
        e["media"] = [{"organizationId": ORG, "url": "https://example.it/logo.png",
                       "kind": "institutional_logo", "sourceUrl": URL,
                       "checkedAt": NOW, "subjectVerified": False,
                       "reuseAllowed": True, "licence": "unknown", "author": "unknown"}]
        doc = normalize_one(g0_record(), e, NOW)
        self.assertEqual(doc["quality"]["gate"], "G1")
        self.assertEqual(len(doc["media"]), 0)
        self.assertIn("media_subject_unverified", doc["mediaReview"])

    def test_subsection_parent_is_not_guessed(self):
        x = g0_record()
        x["id"] = x["organizationId"] = "org:cai:sottosezione:123456"
        x["subtype"] = "cai_subsection"
        x["sourceIds"]["cai"]["tipo"] = "sottosezione"
        x["sourceIds"]["cai"]["codice"] = "123456"
        e = evidence()
        e["organizationId"] = x["id"]
        doc = normalize_one(x, e, NOW)
        self.assertIsNone(doc["parentOrganizationId"])

    def test_typed_facility_relation_requires_explicit_identity_evidence(self):
        candidate = {"organizationId": ORG, "relation": "owned_by",
                     "targetId": "refuge:cai:sample-123",
                     "targetIdentityVerified": False,
                     "sourceUrl": URL, "checkedAt": NOW}
        link, issue = verified_relation(candidate, ORG)
        self.assertIsNone(link)
        self.assertEqual(issue, "relation_role_or_target_unverified")
        candidate["targetIdentityVerified"] = True
        link, issue = verified_relation(candidate, ORG)
        self.assertEqual(link["type"], "owned_by")
        self.assertEqual(link["toId"], ORG)
        self.assertIsNone(issue)

    def test_course_post_requires_publication_date_not_future_event_assumption(self):
        post = {"organizerOrganizationId": ORG, "category": "course_announcement",
                "title": "Corso di escursionismo base",
                "sourceUrl": "https://www.caipadova.it/corsi/escursionismo-base/",
                "checkedAt": NOW, "publishedAt": "2026-11-29T12:00:00+01:00"}
        item, issue = news_item(post, ORG)
        self.assertIsNone(issue)
        self.assertEqual(item["category"], "course_announcement")
        self.assertIsNone(item["startsAt"])
        self.assertIsNone(item["endsAt"])
        self.assertNotEqual(item["status"], "scheduled")

    def test_day_only_publication_preserved_without_hour_invention(self):
        post={"organizerOrganizationId":ORG,"category":"news",
              "title":"Programma della sezione 2027",
              "sourceUrl":"https://www.caipadova.it/news/",
              "publishedOn":"2026-11-28","checkedAt":NOW}
        item,issue=news_item(post,ORG)
        self.assertIsNone(issue)
        self.assertIsNone(item["publishedAt"])
        self.assertEqual(item["publishedOn"],"2026-11-28")
        self.assertEqual(item["datePrecision"],"day")
        self.assertIsNone(item["startsAt"])
        bad=dict(post,publishedOn="2026-02-30")
        item,issue=news_item(bad,ORG)
        self.assertIsNone(item)
        self.assertEqual(issue,"news_missing_required_metadata")

    def test_undated_board_post_is_rejected(self):
        post = {"organizerOrganizationId": ORG, "category": "course_announcement",
                "title": "Corso di arrampicata", "sourceUrl": URL,
                "checkedAt": NOW, "publishedAt": None}
        item, issue = news_item(post, ORG)
        self.assertIsNone(item)
        self.assertEqual(issue, "news_missing_required_metadata")

    def test_duplicates_and_slug_collisions_fail_closed(self):
        x = g0_record()
        with self.assertRaisesRegex(ValueError, "Duplicate CAI"):
            build({"organizations": [x, x]}, {"organizations": [evidence()]}, NOW)
        y = copy.deepcopy(x)
        y["id"] = y["organizationId"] = "org:cai:sezione:99999"
        y["sourceIds"]["cai"]["codice"] = "99999"
        ev = evidence()
        ev["organizationId"] = y["id"]
        with self.assertRaisesRegex(ValueError, "Slug collision"):
            build({"organizations": [x, y]}, {"organizations": [evidence(), ev]}, NOW)

    def test_missing_evidence_held_without_overwriting(self):
        release = build({"organizations": [g0_record()]}, {"organizations": []}, NOW)
        self.assertEqual(release["stats"]["held"], 1)
        self.assertEqual(release["stats"]["g2"], 0)
        self.assertFalse(release["isPublished"])
        self.assertEqual(release["entities"], [])

    def test_verified_feed_snapshot_merges_into_section_board(self):
        entry = {"organizerOrganizationId": ORG, "category": "course_announcement",
                 "title": "Corso base di escursionismo",
                 "sourceUrl": "https://www.caipadova.it/corsi/escursionismo-base/",
                 "feedSourceUrl": "https://www.caipadova.it/feed/",
                 "sourceMethod": "official_feed_metadata",
                 "checkedAt": NOW, "publishedAt": NOW}
        snapshot = {"records": [{"organizationId": ORG,
                   "feedUrl": "https://www.caipadova.it/feed/",
                   "posts": [entry]}]}
        doc = build({"organizations": [g0_record()]},
                    {"organizations": [evidence()]}, NOW, snapshot)["entities"][0]
        self.assertEqual(len(doc["boardItems"]), 1)
        self.assertEqual(doc["boardItems"][0]["category"], "course_announcement")
        self.assertIsNone(doc["boardItems"][0]["startsAt"])
        self.assertEqual(doc["quality"]["gate"], "G2")

    def test_date_only_official_course_is_not_a_full_calendar_event(self):
        e = evidence()
        e["courseListings"] = [{
            "organizationId": ORG,
            "title": "13° Corso EAI1 2027",
            "startsOn": "2027-01-21",
            "startDateSource": "official_course_directory",
            "sourceUrl": "https://www.caipadova.it/attivita/dettaglio/corsi/13-corso-eai1-2027/",
            "checkedAt": NOW
        }]
        doc = normalize_one(g0_record(), e, NOW)
        self.assertEqual(doc["quality"]["gate"], "G2")
        item = doc["courseListings"][0]
        self.assertEqual(item["startsOn"], "2027-01-21")
        self.assertEqual(item["datePrecision"], "day")
        self.assertIsNone(item["startsAt"])
        self.assertIsNone(item["endsAt"])
        self.assertEqual(item["registrationStatus"], "unverified")

    def test_invalid_course_or_cross_section_url_demotes_g2(self):
        base = {"organizationId": ORG, "title": "Corso CAI di prova",
                "startDateSource": "official_course_directory",
                "startsOn": "2027-01-21", "checkedAt": NOW}
        for bad in ({"startsOn": "2027-02-30",
                     "sourceUrl": "https://www.caipadova.it/corsi/prova/"},
                    {"startsOn": "2027-01-21",
                     "sourceUrl": "https://organizzazione.cai.it/sez-vicenza/corsi/"}):
            e = evidence()
            e["courseListings"] = [dict(base, **bad)]
            doc = normalize_one(g0_record(), e, NOW)
            self.assertEqual(doc["quality"]["gate"], "G1")
            self.assertFalse(doc["quality"]["seoIndexable"])
            self.assertTrue(doc["boardReview"])

    def test_feed_from_another_organization_fails_closed(self):
        wrong = {"records": [{"organizationId": ORG,
                "feedUrl": "https://organizzazione.cai.it/sez-vicenza/feed/", "posts": []}]}
        with self.assertRaisesRegex(ValueError, "does not belong"):
            build({"organizations": [g0_record()]},
                  {"organizations": [evidence()]}, NOW, wrong)

    def test_invalid_evidence_date_holds_record(self):
        e = dict(evidence(), checkedAt="2026-11-29")
        release = build({"organizations": [g0_record()]},
                        {"organizations": [e]}, NOW)
        self.assertEqual(release["stats"]["held"], 1)

    def test_normalized_source_provenance_survives(self):
        rec = normalize_one(g0_record(), evidence(), NOW)
        self.assertEqual(rec["facts"]["foundationYearReported"]["sourceId"], "cai:sezione:9220008")
        self.assertEqual(rec["sourceIds"]["cai"]["codice"], "9220008")
        self.assertTrue(rec["quality"]["sourceEditorialVerified"])

    def test_unicode_slug_is_human_readable(self):
        self.assertEqual(slugify("C.A.I. Val di Fassa / Ladìnia"), "c-a-i-val-di-fassa-ladinia")


if __name__ == "__main__":
    unittest.main()
