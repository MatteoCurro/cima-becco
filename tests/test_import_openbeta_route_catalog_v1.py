"""OpenBeta Italy CC0 Parquet normalisation - no inferred parent or gear."""
import json
from pathlib import Path
import tempfile
import unittest
from uuid import UUID

from scripts.import_openbeta_route_catalog_v1 import normalize, FIELDS

TS="2026-11-29T07:00:00+00:00"
UUID_EX="005705f1-1b66-43d4-a5dc-cd3d22109417"


def record(**overrides):
    fields={
      "climb_id":UUID(UUID_EX),"climb_name":"Variante Bilici","grade_french":"6c",
      "grade_yds":None,"grade_vscale":None,
      "country":"Italy","state_province":"I Tre Laghi","region":None,
      "area":None,"crag":None,"latitude":None,"longitude":None,
      "length_meters":-1,"bolts_count":-1,
      "is_sport":True,"is_trad":False,"is_boulder":False,
      "is_alpine":False,"is_top_rope":False}
    fields.update(overrides)
    return tuple(fields[k] for k in FIELDS)


class OpenBetaParquetNormalizationTests(unittest.TestCase):
    def test_exact_route_grade_with_no_unsafe_sentinels(self):
        row,err=normalize(record(),"2026-11-29T07:00:00+00:00")
        self.assertIsNone(err)
        self.assertEqual(row["id"],"openbeta:climb:"+UUID_EX)
        self.assertEqual(row["gradesReported"],{"french":"6c"})
        self.assertIsNone(row["lengthM"])
        self.assertIsNone(row["boltsCountReported"])
        self.assertEqual(row["typesReported"],["sport"])
        self.assertIsNone(row["parentSourceId"])
        self.assertFalse(row["parentIdentityVerified"])
        self.assertFalse(row["seoIndexable"])
        self.assertIsNone(row["quickdrawsRecommended"])
        self.assertIsNone(row["anchorType"])

    def test_compound_french_grade_preserved_literal(self):
        row,err=normalize(record(grade_french="7c+/8a",length_meters=25,
                                 bolts_count=12),"2026-11-29T07:00:00+00:00")
        self.assertIsNone(err)
        self.assertEqual(row["gradesReported"]["french"],"7c+/8a")
        self.assertEqual(row["lengthM"],25)
        self.assertEqual(row["boltsCountReported"],12)
        self.assertIsNone(row["quickdrawsRecommended"])

    def test_missing_name_and_grade_remains_a_source_route(self):
        row,err=normalize(record(climb_name=None,grade_french=None,
                                 grade_yds=None,grade_vscale=None),TS)
        self.assertIsNone(err)
        self.assertIsNone(row["name"])
        self.assertEqual(row["gradesReported"],{})
        self.assertEqual(row["id"],"openbeta:climb:"+UUID_EX)
        self.assertFalse(row["parentIdentityVerified"])
        self.assertFalse(row["seoIndexable"])

    def test_other_country_cannot_be_italy(self):
        row,err=normalize(record(country="Austria"),TS)
        self.assertIsNone(row)
        self.assertEqual(err,"not_italy")

    def test_malformed_source_identity_is_rejected(self):
        row,err=normalize(record(climb_id="bad-uuid"),TS)
        self.assertIsNone(row)
        self.assertEqual(err,"invalid_uuid")


if __name__=="__main__":
    unittest.main()
