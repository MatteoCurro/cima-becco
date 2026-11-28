"""PAT source-only geometry normalization, with real SHP/DBF fixture alignment."""
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
import unittest
from zipfile import ZipFile, ZIP_DEFLATED

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from normalize_pat_siat_physical_geometry_g0_v1 import (
    normalize_archive, original_shp_geometries, CHANNEL,
)
from test_pilot_pat_siat_alpine_source_v1 import temporal_dbf

PRJ = 'PROJCS["ETRS89 / UTM zone 32N",PARAMETER["central_meridian",9]]'
A = (650000.0, 5150000.0)
B = (650010.0, 5150010.0)
C = (650030.0, 5150020.0)
D = (651000.0, 5150500.0)
E = (651010.0, 5150520.0)


def shape_line(parts):
    flat = [point for part in parts for point in part]
    values = struct.pack("<I4dII", 3, min(p[0] for p in flat),
                         min(p[1] for p in flat), max(p[0] for p in flat),
                         max(p[1] for p in flat), len(parts), len(flat))
    cursor = 0
    for part in parts:
        values += struct.pack("<I", cursor)
        cursor += len(part)
    for point in flat:
        values += struct.pack("<dd", *point)
    return values


def shapefile(shapes):
    stream = bytearray(100)
    struct.pack_into(">I", stream, 0, 9994)
    struct.pack_into("<I", stream, 28, 1000)
    struct.pack_into("<I", stream, 32, 3)
    for n, shape in enumerate(shapes, 1):
        stream += struct.pack(">II", n, len(shape) // 2) + shape
    struct.pack_into(">I", stream, 24, len(stream) // 2)
    return bytes(stream)


def source_zip(*, lines=None, dbf=None, shp=None):
    if lines is None:
        lines = [
            [[A, B]],
            [[B, C]],
            [[D, E]],
            [[B, (650011.0, 5150015.0)]],
        ]
    raw_shp = shp if shp is not None else shapefile([shape_line(x) for x in lines])
    b = BytesIO()
    with ZipFile(b, "w", compression=ZIP_DEFLATED) as z:
        z.writestr("Tracciati_alpini.dbf", dbf if dbf is not None else temporal_dbf())
        z.writestr("Tracciati_alpini.prj", PRJ)
        z.writestr("Tracciati_alpini.shp", raw_shp)
    return b.getvalue()


class PATPhysicalGeometryG0(unittest.TestCase):
    def test_original_rows_version_and_source_geometries_preserved(self):
        audit, records = normalize_archive(source_zip(), retrieved_at="2026-11-28T18:00:00Z")
        self.assertEqual(audit["releaseChannel"], CHANNEL)
        self.assertFalse(audit["isPublished"])
        self.assertFalse(audit["quality"]["publicationAllowed"])
        self.assertFalse(audit["quality"]["SATCrosswalkVerified"])
        self.assertFalse(audit["quality"]["OSMNodeIdentityVerified"])
        self.assertFalse(audit["quality"]["candidateEndpointsAreVerifiedConnections"])
        self.assertEqual(audit["counts"]["sourceRows"], 4)
        self.assertEqual(audit["counts"]["withDataFine"], 1)
        self.assertEqual(audit["counts"]["withoutDataFine"], 3)
        self.assertEqual(audit["counts"]["withNumeroWithoutDataFine"], 2)
        self.assertEqual(audit["counts"]["withoutNumeroWithoutDataFine"], 1)
        self.assertEqual(audit["counts"]["geometryParts"], 4)
        self.assertEqual(audit["counts"]["exactEndpointCandidatesAcrossObjects"], 1)
        self.assertEqual(audit["exactEndpointCandidateExamples"][0]["sourceObjectIds"],
                         ["1", "2", "4"])
        self.assertEqual(records[0]["sourceIds"]["patClassId"], "tur006_E613")
        self.assertEqual(records[0]["sourceIds"]["patNumero"], "E613")
        self.assertEqual(records[0]["originalTemporal"]["datafine"], "2026-06-04 16:03:16")
        self.assertFalse(records[1]["originalTemporal"]["hasDataFine"])
        self.assertIsNone(records[2]["sourceIds"]["patNumero"])
        self.assertEqual(records[0]["geo"]["geometry"]["coordinates"],
                         [list(A), list(B)])
        self.assertEqual(records[0]["geo"]["crs"], "EPSG:25832")
        self.assertAlmostEqual(records[0]["lengthProjectedM"]["value"], 14.14)
        self.assertFalse(records[0]["quality"]["routingAllowed"])
        self.assertFalse(records[0]["quality"]["currentOfficialCategoryVerified"])

    def test_multi_parts_do_not_create_fake_connection_inside_record(self):
        source = source_zip(lines=[
            [[A, B], [D, E]], [[B, C]], [[D, E]], [[B, C]],
        ])
        audit, rows = normalize_archive(source, retrieved_at="2026-11-28T18:00:00Z")
        self.assertEqual(rows[0]["geo"]["geometry"]["type"], "MultiLineString")
        self.assertEqual(audit["counts"]["geometryParts"], 5)
        self.assertFalse(audit["quality"]["routingAllowed"])

    def test_shp_dbf_row_alignment_mandatory(self):
        source = source_zip(lines=[[[A, B]]])
        with self.assertRaisesRegex(ValueError, "counts differ"):
            normalize_archive(source, retrieved_at="2026-11-28T18:00:00Z")

    def test_truncated_shp_and_wrong_length_rejected(self):
        broken = bytearray(shapefile([shape_line([[A, B]])]))
        struct.pack_into(">I", broken, 24, 1)
        with self.assertRaisesRegex(ValueError, "declared length"):
            list(original_shp_geometries(bytes(broken)))
        broken = shapefile([shape_line([[A, B]])])[:-5]
        with self.assertRaises(ValueError):
            list(original_shp_geometries(broken))

    def test_geometry_outside_crs_rejected(self):
        source = source_zip(lines=[
            [[A, (25.0, 12.0)]], [[B, C]], [[D, E]], [[B, C]],
        ])
        with self.assertRaisesRegex(ValueError, "coordinates outside"):
            normalize_archive(source, retrieved_at="2026-11-28T18:00:00Z")

    def test_parts_with_one_vertex_rejected(self):
        malformed = shape_line([[A, B]])
        offset = 4 + 32 + 4
        bad = bytearray(malformed)
        struct.pack_into("<I", bad, offset, 2)
        with self.assertRaisesRegex(ValueError, "offsets/point count"):
            list(original_shp_geometries(shapefile([bytes(bad)])))

    def test_original_id_not_replaced_by_number(self):
        _, rows = normalize_archive(source_zip(), retrieved_at="2026-11-28T18:00:00Z")
        self.assertEqual(len({x["sourceRecordId"] for x in rows}), 4)
        self.assertTrue(all(x["sourceRecordId"].startswith("pat-siat:objectid/")
                            for x in rows))
        self.assertTrue(all(x["quality"]["sourceRecordNotCanonicalTrail"]
                            for x in rows))


if __name__ == "__main__":
    unittest.main()
