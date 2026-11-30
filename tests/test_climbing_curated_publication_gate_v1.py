"""Selective climbing gate: only verified site/sector/routes are public."""
import copy
import unittest

from scripts.climbing_curated_publication_gate_v1 import curated_publication_gate


def site(key="cragguide:rocca-pendice", **kwargs):
    base = {
        "sourceKey":key, "kind":"site", "name":"Rocca Pendice",
        "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice",
        "identityMethod":"source_documented_entity",
        "identityConfirmed":True,
        "sourceReuseAllowed":True,
        "parentSourceKey":None, "parentMethod":None,
        "latitude":45.3383,"longitude":11.6902,
        "coordinateMethod":"source_site_coordinates",
        "reviewNote":"PRIVATE NEVER EXPOSE",
        "originalSourceFacts":{"notes":"PRIVATE NEVER EXPOSE"},
    }
    base.update(kwargs)
    return base


def sector(key="cragguide:rocca-pendice/dinamiche", **kwargs):
    base={
        "sourceKey":key,"kind":"sector","name":"Dinamiche",
        "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche",
        "identityMethod":"source_documented_child",
        "identityConfirmed":True,"sourceReuseAllowed":True,
        "parentSourceKey":"cragguide:rocca-pendice",
        "parentMethod":"source_explicit",
        "latitude":45.337,"longitude":11.688,
        "coordinateMethod":"source_sector_coordinates",
    }
    base.update(kwargs)
    return base


def route(key="cragguide:rocca-pendice/dinamiche/route-11", **kwargs):
    base={
        "sourceKey":key,"kind":"route",
        "name":"Via del test",
        "sourceProvider":"cragguide",
        "sourceUrl":"https://crag.guide/crags/rocca-pendice/dinamiche",
        "identityMethod":"source_documented_child",
        "identityConfirmed":True,"sourceReuseAllowed":True,
        "parentSourceKey":"cragguide:rocca-pendice/dinamiche",
        "parentMethod":"source_explicit",
        "sourceRouteIdentityConfirmed":True,
        "gradeReported":None,
        "gradeSystemReported":None,
        "sourceEvidence":{"private":"NEVER PUBLIC"},
    }
    base.update(kwargs)
    return base


class TestPublicationGate(unittest.TestCase):
    def test_hierarchy_and_ungraded_route_can_publish(self):
        rows=[route(),site(),sector()]
        original=copy.deepcopy(rows)
        d=curated_publication_gate(rows)
        self.assertEqual(d.summary["approved"],3)
        self.assertEqual(d.summary["review"],0)
        self.assertEqual(len(d.public),3)
        self.assertEqual(rows,original)
        s=next(x for x in d.public if x["kind"]=="route")
        self.assertIsNone(s["gradeReported"])
        self.assertEqual(s["parentId"],"cragguide:rocca-pendice/dinamiche")
        self.assertFalse(any("PRIVATE" in str(x) for x in d.public))
        self.assertFalse(any("sourceEvidence" in x for x in d.public))

    def test_bad_site_causes_sector_and_route_to_be_private(self):
        rows=[route(),sector(),site(coordinateMethod="cluster_medoid")]
        result=curated_publication_gate(rows)
        self.assertEqual(result.summary["approved"],0)
        self.assertEqual(result.summary["review"],3)
        self.assertIn("uncertain_position",result.review_reasons[
            "cragguide:rocca-pendice"])
        self.assertIn("parent_unapproved_or_cyclic",result.review_reasons[
            "cragguide:rocca-pendice/dinamiche"])

    def test_ambiguous_route_is_not_published(self):
        d=curated_publication_gate([site(),sector(),
            route(sourceRouteIdentityConfirmed=False, conflicts=[
                "duplicate_route_name_in_same_sector"])])
        self.assertEqual(d.summary["approved"],2)
        self.assertEqual(d.summary["review"],1)
        self.assertIn("source_conflict",d.review_reasons[
            "cragguide:rocca-pendice/dinamiche/route-11"])

    def test_sector_with_individual_route_facts_is_reviewed_not_published_as_sector(self):
        for field, value in (
            ("lengthReportedM", 24),
            ("boltsCountReported", 9),
            ("pitchesReported", 2),
            ("gradeReported", "6a"),
            ("sourceRouteUuid", "992f347a-c640-4b8c-ba8e-2506eb1778c8"),
        ):
            with self.subTest(field=field):
                s=sector(**{field:value})
                d=curated_publication_gate([site(),s,route()])
                self.assertEqual(d.summary["approved"],1)
                self.assertEqual(d.summary["review"],2)
                self.assertIn("individual_route_facts_on_nonroute",
                    d.review_reasons["cragguide:rocca-pendice/dinamiche"])
                self.assertNotIn(s["sourceKey"], [x["id"] for x in d.public])
        # A documented count of the routes CONTAINED by the sector is
        # different from a grade, a 24-m route or nine bolts on the entity.
        d=curated_publication_gate([site(),sector(sourceReportedRoutes=17),route()])
        self.assertEqual(d.summary["approved"],3)

    def test_geo_missing_from_site_cannot_be_replaced_by_parking(self):
        result=curated_publication_gate([
            site(latitude=45.34,longitude=11.68,
                 coordinateMethod="parking_location")])
        self.assertEqual(result.summary["approved"],0)
        self.assertEqual(result.summary["review"],1)
        self.assertIn("uncertain_position",next(iter(result.review_reasons.values())))

    def test_public_whitelist_and_no_private_fields(self):
        d=curated_publication_gate([
            site(sourceEvidence={"secret":"NEVER"},reviewReasons=["NEVER"],
                 reviewNote="PRIVATE"),sector(),route()])
        allowed_site={"id","kind","name","sourceProvider",
                      "sourceUrl","parentId","sourceOnly","point"}
        self.assertEqual(set(d.public[0]),allowed_site)
        self.assertFalse(any("NEVER" in str(item) for item in d.public))

    def test_duplicates_are_reviewed_not_dropped_silently(self):
        a=site()
        d=curated_publication_gate([a,copy.deepcopy(a)])
        self.assertEqual(d.summary["inputRecords"],2)
        self.assertEqual(d.summary["inputUnique"],1)
        self.assertEqual(d.summary["approved"],0)
        self.assertEqual(d.summary["review"],1)
        self.assertIn("duplicate_source_key",
                      d.review_reasons["cragguide:rocca-pendice"])

    def test_parent_cycle_in_subsectors_is_rejected(self):
        a=sector("cragguide:x/a",kind="subsector",
                 parentSourceKey="cragguide:x/b",name="Settore A")
        b=sector("cragguide:x/b",kind="subsector",
                 parentSourceKey="cragguide:x/a",name="Settore B")
        d=curated_publication_gate([site(),a,b])
        self.assertEqual(d.summary["approved"],1)
        self.assertEqual(d.summary["review"],2)
        self.assertEqual(d.summary["sourceRowsDestroyed"],0)

    def test_missing_identity_and_source_rights_is_review(self):
        d=curated_publication_gate([site(
            identityConfirmed=False,sourceReuseAllowed=False,
            name="Falesia")])
        self.assertEqual(d.summary["approved"],0)
        self.assertIn("uncertain_name",
                      d.review_reasons["cragguide:rocca-pendice"])
        self.assertIn("reuse_not_confirmed",
                      d.review_reasons["cragguide:rocca-pendice"])


if __name__ == "__main__":
    unittest.main()
