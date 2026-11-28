"""Source-contract tests for official PAT SIAT Alpine Trails ZIP/DBF probe."""
from io import BytesIO
from pathlib import Path
import struct
import sys
import unittest
from zipfile import ZipFile, ZIP_DEFLATED

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from pilot_pat_siat_alpine_source_v1 import (
    inspect_archive, dbf_preview, CHANNEL, SOURCE_REVISION, SOURCE_ID,
)


def synthetic_dbf(*,grade="EEA-D",cat="VF",truncate=False):
    fields=[("SENT_COD","C",8),("CAT_TIPO","C",8),("DIFFICOL","C",8),
            ("ALT","N",6)]
    n=1
    hdr_len=33+32*len(fields)
    rec_len=1+sum(f[2] for f in fields)
    hdr=bytearray(hdr_len)
    hdr[0]=3
    hdr[1:4]=bytes((126,11,28))
    struct.pack_into("<I",hdr,4,n)
    struct.pack_into("<H",hdr,8,hdr_len)
    struct.pack_into("<H",hdr,10,rec_len)
    for i,(name,kind,width) in enumerate(fields):
        offset=32+i*32
        hdr[offset:offset+len(name)]=name.encode()
        hdr[offset+11]=ord(kind)
        hdr[offset+16]=width
    hdr[hdr_len-1]=0x0d
    values=["O305A",cat,grade,"1590"]
    record=bytearray(b" ")
    for (_,_,width),val in zip(fields,values):
        record.extend(val.encode().ljust(width,b" "))
    result=bytes(hdr+record+b"\x1a")
    return result[:-100] if truncate else result


def synthetic_zip(member="folder/tracciati_alpini.dbf", data=None):
    buffer=BytesIO()
    with ZipFile(buffer,"w",compression=ZIP_DEFLATED) as z:
        z.writestr(member,data if data is not None else synthetic_dbf())
        z.writestr("folder/tracciati_alpini.prj",
                   'PROJCS["ETRS89 / UTM zone 32N",PARAMETER["central_meridian",9]]')
        shp=bytearray(100)
        struct.pack_into(">I",shp,0,9994)
        struct.pack_into(">I",shp,24,50)
        struct.pack_into("<I",shp,28,1000)
        struct.pack_into("<I",shp,32,3)
        z.writestr("folder/tracciati_alpini.shp",bytes(shp))
    return buffer.getvalue()


def temporal_dbf():
    fields=[("objectid","N",6),("classid","C",18),
            ("numero","C",10),("competenza","C",18),
            ("difficolta","C",7),("dataagg","C",22),("datafine","C",22)]
    rows=[
        ("1","tur006_E613","E613","SAT","E","2025-11-21 00:00:00","2026-06-04 16:03:16"),
        ("2","tur006_E613","E613","SAT","E","2026-06-04 00:00:00",""),
        ("3","","","progetto DIGIWAY","","2026-06-04 00:00:00",""),
        ("4","tur006_O500","O500","SAT","EE","2026-06-04 00:00:00",""),
    ]
    header_len=33+len(fields)*32
    record_len=1+sum(width for _,_,width in fields)
    header=bytearray(header_len)
    header[0]=3
    struct.pack_into("<I",header,4,len(rows))
    struct.pack_into("<H",header,8,header_len)
    struct.pack_into("<H",header,10,record_len)
    for i,(label,kind,width) in enumerate(fields):
        p=32+i*32
        header[p:p+len(label)]=label.encode()
        header[p+11]=ord(kind)
        header[p+16]=width
    header[-1]=0x0d
    data=bytearray(header)
    for row in rows:
        data+=b" "+b"".join(v.encode().ljust(width,b" ") for (_,_,width),v in zip(fields,row))
    data+=b"\x1a"
    return bytes(data)



class PATSIATOfficialSourceG0(unittest.TestCase):
    def test_original_dbf_schema_and_raw_values_not_classified(self):
        result=inspect_archive(synthetic_zip())
        self.assertEqual(result["sourceEntryCount"],3)
        self.assertEqual(result["sourceGeometryNativeCrs"],"EPSG:25832")
        self.assertFalse(result["sourceCurrentSA_SAA_VFSubtypeVerified"])
        table=result["sourceDbfTables"][0]
        self.assertEqual(table["recordCountReportedByOriginalHeader"],1)
        self.assertEqual(table["sampleSize"],1)
        self.assertEqual([f["originalName"] for f in table["originalFields"]],
                         ["SENT_COD","CAT_TIPO","DIFFICOL","ALT"])
        self.assertEqual(table["possibleCategoricalFieldSamplesNotValidated"]["CAT_TIPO"],
                         {"VF":1})
        self.assertEqual(table["sourceSampleValuesUninterpreted"]["SENT_COD"],"O305A")
        self.assertFalse(result["sourceCurrentSA_SAA_VFSubtypeVerified"])
        self.assertFalse(table["officialPerCodeCrosswalkVerified"])
        self.assertFalse(result["sourceOriginalRowIdentityVerified"])

    def test_temporal_rows_and_source_objectid_are_not_new_sentiers(self):
        original=synthetic_zip(data=temporal_dbf())
        doc=inspect_archive(original)
        p=doc["sourceDbfTables"][0]["fullSourceTemporalProfile"]
        self.assertTrue(p["profilingAvailable"])
        self.assertTrue(p["originalDbfObjectIdUnique"])
        self.assertEqual(p["sourceCounts"]["originalSourceRows"],4)
        self.assertEqual(p["sourceCounts"]["sourceRowsWithDataFine"],1)
        self.assertEqual(p["sourceCounts"]["sourceRowsWithoutDataFine"],3)
        self.assertEqual(p["sourceCounts"]["rowsWithoutNumberAndNoDataFine"],1)
        self.assertEqual(p["sourceUniqueNumbersWithNoDataFine"],2)
        self.assertEqual(p["originalDataAggDistribution"]["2026-06-04 00:00:00"],3)
        self.assertFalse(p["sourceVersionsResolved"])
        self.assertFalse(p["originalNumeroIsPrimaryKey"])
        self.assertFalse(p["sourceTypeSA_SAA_VFFieldVerified"])
        self.assertFalse(p["dataFineInterpretedAsCurrentSafety"])

    def test_duplicate_original_objectid_rejected(self):
        data=bytearray(temporal_dbf())
        header_len=struct.unpack_from("<H",data,8)[0]
        record_len=struct.unpack_from("<H",data,10)[0]
        data[header_len+record_len+1:header_len+record_len+7]=b"1     "
        with self.assertRaisesRegex(ValueError,"OBJECTID"):
            inspect_archive(synthetic_zip(data=bytes(data)))

    def test_unrecognized_zip_or_dbf_fails_closed(self):
        with self.assertRaisesRegex(ValueError,"ZIP"):
            inspect_archive(b"not a zip")
        with self.assertRaisesRegex(ValueError,"DBF"):
            inspect_archive(synthetic_zip("bad/file.geojson",b"[]"))
        with self.assertRaisesRegex(ValueError,"DBF"):
            inspect_archive(synthetic_zip(data=b"broken dbf"))

    def test_bad_dbf_header_or_row_count_cannot_be_guessed(self):
        with self.assertRaises(ValueError):
            dbf_preview(synthetic_dbf(truncate=True),"x.dbf",1)
        broken=bytearray(synthetic_dbf())
        struct.pack_into("<I",broken,4,100000)
        with self.assertRaisesRegex(ValueError,"record count"):
            dbf_preview(bytes(broken),"x.dbf",1)

    def test_zip_slip_and_duplicate_names_rejected(self):
        with self.assertRaisesRegex(ValueError,"Unsafe"):
            inspect_archive(synthetic_zip("../escaped.dbf"))
        b=BytesIO()
        with ZipFile(b,"w",compression=ZIP_DEFLATED) as z:
            z.writestr("A.DBF",synthetic_dbf())
            z.writestr("a.dbf",synthetic_dbf())
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            inspect_archive(b.getvalue())

    def test_no_automatic_current_subtype_even_when_example_says_vf(self):
        a=inspect_archive(synthetic_zip(data=synthetic_dbf(cat="VF",grade="EEA-D")))
        self.assertFalse(a["sourceOriginalRecordTypeCategorized"])
        self.assertFalse(a["sourcePhysicalGraphTopologyVerified"])
        self.assertFalse(a["sourceCurrentSA_SAA_VFSubtypeVerified"])

    def test_explicit_pilot_bounds(self):
        with self.assertRaisesRegex(ValueError,"sample limit"):
            inspect_archive(synthetic_zip(),sample_rows=17)
        with self.assertRaisesRegex(ValueError,"sample limit"):
            inspect_archive(synthetic_zip(),sample_rows=0)


if __name__=="__main__":
    unittest.main()
