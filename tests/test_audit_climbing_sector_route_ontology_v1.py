import copy
import unittest

from scripts.audit_climbing_sector_route_ontology_v1 import audit

SITE="cragguide:/crags/example"
SECTOR=SITE+"/north"
ROUTE="cragguide:route:992f347a-c640-4b8c-ba8e-2506eb1778c8"

def manifest(include_route=True):
    rows=[
        {"id":SITE,"kind":"site","name":"Example","parentId":None},
        {"id":SECTOR,"kind":"sector","name":"North wall","parentId":SITE}]
    if include_route:
        rows.append({"id":ROUTE,"kind":"route","name":"South ridge","parentId":SECTOR})
    return {"schema":"cimabecco.climbing-curated-public.v1",
            "qualityGate":"G1","publicationEnabled":True,"seoIndexable":False,
            "records":rows}

def source(routes=1,rows=1,route_self=None):
    s={SECTOR:{"sourceKey":SECTOR,"kind":"sector","name":"North wall",
           "parentSourceKey":SITE,"sourceUrl":"https://crag.guide/crags/example/north",
           "sourceReportedRoutes":routes,"sourceRouteRowsExtracted":rows}}
    if route_self is not None:
        s[SECTOR]["lengthReportedM"]=route_self
    return s

class TestAuditOntology(unittest.TestCase):
    def test_no_children_but_source_route_rows_is_missing_approved_routes_not_autoclassification(self):
        m=manifest(False)
        previous=copy.deepcopy(m)
        a=audit(m,source(routes=3,rows=3))
        self.assertEqual(a["sectorCounts"]["rows_acquired_but_no_approved_route"],1)
        self.assertEqual(a["criticalMisclassificationEvidenceCount"],0)
        self.assertEqual(a["autoReclassified"],0)
        self.assertEqual(m,previous)
    def test_declared_routes_but_no_rows(self):
        a=audit(manifest(False),source(routes=10,rows=0))
        self.assertEqual(a["sectorCounts"]["declared_routes_without_parsed_rows"],1)
        self.assertEqual(a["criticalMisclassificationEvidenceCount"],0)
    def test_empty_sector_is_only_a_review_signal(self):
        a=audit(manifest(False),source(routes=0,rows=0))
        self.assertEqual(a["sectorCounts"]["no_route_evidence_or_not_reported"],1)
        self.assertEqual(a["criticalMisclassificationEvidenceCount"],0)
    def test_route_specific_length_on_sector_forces_critical_review(self):
        a=audit(manifest(False),source(routes=0,rows=0,route_self=27))
        self.assertEqual(a["sectorCounts"]["self_route_technical_evidence"],1)
        self.assertEqual(a["criticalPublishedIds"],[SECTOR])
        self.assertEqual(a["autoReclassified"],0)
    def test_source_kind_conflict_forces_review_not_silent_conversion(self):
        s=source()
        s[SECTOR]["kind"]="route"
        a=audit(manifest(),s)
        self.assertEqual(a["sectorCounts"]["source_kind_or_parent_conflict"],1)
    def test_children_validate_parent_and_kind(self):
        m=manifest()
        m["records"][-1]["parentId"]="missing"
        with self.assertRaises(ValueError):
            audit(m,source())
    def test_verified_child_route_is_not_a_draft(self):
        a=audit(manifest(),source())
        self.assertEqual(a["sectorCounts"]["with_approved_children"],1)
        self.assertEqual(a["sectorCounts"].get("no_approved_children",0),0)
        self.assertEqual(a["draftRowsExported"],0)
    def test_single_name_wrapper_is_more_suspicious_than_a_real_multi_route_sector(self):
        m=manifest()
        m["records"][1]["name"]="South ridge"
        out=audit(m,source())
        self.assertEqual(out["sameNameSectorRouteCount"],1)
        self.assertEqual(out["sameNameSectorRouteSingleChildCount"],1)
        second=copy.deepcopy(m["records"][-1])
        second["id"]="cragguide:route:172f347a-c640-4b8c-ba8e-2506eb1778c8"
        second["name"]="Another route"
        m["records"].append(second)
        out=audit(m,source(routes=2,rows=2))
        self.assertEqual(out["sameNameSectorRouteCount"],1)
        self.assertEqual(out["sameNameSectorRouteSingleChildCount"],0)
        self.assertEqual(out["autoReclassified"],0)

    def test_duplicate_names_never_automerge(self):
        m=manifest()
        second=copy.deepcopy(m["records"][-1])
        second["id"]="cragguide:route:172f347a-c640-4b8c-ba8e-2506eb1778c8"
        m["records"].append(second)
        a=audit(m,source())
        self.assertEqual(a["duplicateNamesWithinSameParent"],1)
        self.assertEqual(a["publicRecordMutations"],0)

if __name__=="__main__":
    unittest.main()
