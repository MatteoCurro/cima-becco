#!/usr/bin/env python3
"""PAT SIAT official "Tracciati alpini" original shapefile-schema pilot (G0).

Source from DIGIWAY official user manual §2.1.3, traced to Province Trento
RNDT/GeoNetwork record last revised 2026-06-04 and CC0 1.0 metadata.
This probes the original Shapefile DBF fields and a SMALL raw sample only.
It does not infer SA/SAA/VF from a category field name, write public data,
join SAT records, build OSM network topology, certify safety or route access.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
import struct
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/trail-pat-siat-g0-source-audit"
SOURCE_URL = "https://siatservices.provincia.tn.it/idt/vector/p_TN_f3547bc8-bf1e-4731-85d2-2084d1f4ba07.zip"
METADATA_URL = "https://siatservices.provincia.tn.it/geonetwork/srv/api/records/p_TN:f3547bc8-bf1e-4731-85d2-2084d1f4ba07"
SOURCE_ID = "p_TN:f3547bc8-bf1e-4731-85d2-2084d1f4ba07"
SOURCE_REVISION = "2026-06-04"  # dataset revision, NOT all rows verified current
CHANNEL = "PAT_SIAT_ALPINE_TRAILS_SHAPEFILE_SCHEMA_G0_V1"
MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024
MAX_ZIP_FILES = 80
MAX_UNCOMPRESSED_TOTAL_BYTES = 350 * 1024 * 1024
MAX_DBF_BYTES = 125 * 1024 * 1024
MAX_ROW_SAMPLES = 16
FIELDS_TO_INSPECT = ("TIP", "CAT", "CLASS", "FERR", "ATTR", "DIFFIC", "SENT",
                     "COD", "NUM", "TIPOLOG", "TRAC", "PERC", "VIA")


def fetch_source():
    req = Request(SOURCE_URL, headers={
        "User-Agent":"CimaBecco-PAT-SIAT-source-audit/1.0 (https://www.cimabecco.it)",
        "Accept":"application/zip, application/octet-stream;q=0.8",
    })
    try:
        with urlopen(req, timeout=110) as resp:
            raw=resp.read(MAX_DOWNLOAD_BYTES+1)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise ValueError("PAT official source inaccessible; do not substitute unofficial content: "
                         + str(exc)[:200]) from exc
    if len(raw)>MAX_DOWNLOAD_BYTES or len(raw)<100 or not raw.startswith(b"PK"):
        raise ValueError("PAT official source is not a bounded ZIP archive")
    return raw


def inspect_archive(original, *, sample_rows=MAX_ROW_SAMPLES):
    if not isinstance(original, bytes) or not original.startswith(b"PK"):
        raise ValueError("Original source must be a ZIP, not a guessed WFS result")
    if len(original)>MAX_DOWNLOAD_BYTES or not 1<=sample_rows<=MAX_ROW_SAMPLES:
        raise ValueError("Unsafe original source size/sample limit")
    try:
        z=ZipFile(BytesIO(original))
        members=z.infolist()
    except BadZipFile as exc:
        raise ValueError("Invalid original ZIP") from exc
    if not 1<=len(members)<=MAX_ZIP_FILES:
        raise ValueError("Unbounded/empty original ZIP entries")
    names=set()
    total=0
    entries=[]
    for entry in members:
        p=PurePosixPath(entry.filename.replace("\\", "/"))
        if (entry.flag_bits & 1 or entry.filename.startswith("/") or
            ".." in p.parts or not entry.filename.strip() or
            entry.file_size > MAX_DBF_BYTES or
            entry.compress_size > MAX_DOWNLOAD_BYTES):
            raise ValueError("Unsafe zip member path, encryption, or size")
        key=entry.filename.casefold()
        if key in names:
            raise ValueError("Duplicate source ZIP member")
        names.add(key)
        total+=entry.file_size
        entries.append({"name":entry.filename,"sizeBytes":entry.file_size,
                        "compressedBytes":entry.compress_size})
    if total>MAX_UNCOMPRESSED_TOTAL_BYTES:
        raise ValueError("Unbounded total source unzip size")
    dbfs=[entry for entry in members if entry.filename.lower().endswith(".dbf") and not entry.is_dir()]
    if not dbfs:
        raise ValueError("PAT source ZIP has no DBF field dictionary; do not invent schema")
    if len(dbfs)>6:
        raise ValueError("Ambiguous excessive DBF tables")
    tables=[]
    for member in dbfs:
        data=z.read(member)
        tables.append(dbf_preview(data, member.filename, sample_rows))
    return {
        "sourceArchiveSha256":sha256(original).hexdigest(),
        "sourceArchiveBytes":len(original),
        "sourceEntryCount":len(members),
        "sourceEntries":entries,
        "sourceDbfTables":tables,
        "sourceTableFieldsVerified":True,
        "sourceOriginalRecordTypeCategorized":False,
        "sourceCurrentSA_SAA_VFSubtypeVerified":False,
        "sourceOriginalRowIdentityVerified":False,
        "sourcePhysicalGraphTopologyVerified":False,
    }


def dbf_preview(data, name, n):
    if len(data)<33 or data[0] not in (0x03,0x83,0x8b,0xf5):
        raise ValueError("Unexpected original DBF header " + name)
    count=struct.unpack_from("<I",data,4)[0]
    header_len=struct.unpack_from("<H",data,8)[0]
    record_len=struct.unpack_from("<H",data,10)[0]
    if not (33<=header_len<=len(data) and (header_len-33)%32==0 and
            1<=record_len<=30000 and count <= 5_000_000 and
            header_len+count*record_len<=len(data)+1):
        raise ValueError("Inconsistent DBF record count or offsets")
    if data[header_len-1]!=0x0d:
        raise ValueError("Missing DBF field descriptor terminator")
    fields=[]
    offset=1
    for pos in range(32,header_len-1,32):
        raw=data[pos:pos+32]
        label=raw[:11].split(b"\x00",1)[0].decode("ascii","replace").strip()
        kind=chr(raw[11])
        width=raw[16]
        decimals=raw[17]
        if not label or width<1 or width>254 or kind not in ("C","N","F","L","D","I","M"):
            raise ValueError("Unknown DBF field type/width; no guessed parsing")
        fields.append({"originalName":label,"sourceDbfType":kind,
                       "widthBytes":width,"decimalPlaces":decimals,"offset":offset})
        offset+=width
    if offset>record_len:
        raise ValueError("DBF row smaller than declared fields")
    counts=Counter()
    examples={}
    category_values={}
    for i in range(min(count,n)):
        row=data[header_len+i*record_len:header_len+(i+1)*record_len]
        if len(row)!=record_len or row[0:1] not in (b" ",b"*"):
            raise ValueError("Broken DBF row")
        if row[0:1]==b"*":
            continue
        for f in fields:
            key=f["originalName"]
            raw_field=row[f["offset"]:f["offset"]+f["widthBytes"]]
            value=raw_field.rstrip(b" \x00").lstrip(b" ").decode("utf-8","replace")
            if value:
                counts[key]+=1
                if key not in examples:
                    examples[key]=value[:90]
                if any(tok in key.upper() for tok in FIELDS_TO_INSPECT):
                    category_values.setdefault(key,Counter())[value[:100]]+=1
    # Entire source DBF isn't decoded into candidate entities. This is
    # intentionally a raw schema test; classification mapping is a later gate.
    return {
        "originalDbfFilename":name,
        "recordCountReportedByOriginalHeader":count,
        "originalHeaderLengthBytes":header_len,
        "originalRecordLengthBytes":record_len,
        "originalFields":[{k:v for k,v in f.items() if k!="offset"} for f in fields],
        "sampleSize":min(count,n),
        "sampleNonEmptyCounts":dict(sorted(counts.items())),
        "sourceSampleValuesUninterpreted":dict(sorted(examples.items())),
        "possibleCategoricalFieldSamplesNotValidated":{
            k:dict(sorted(v.items())) for k,v in sorted(category_values.items())
            if len(v)<=20},
        "categorySA_SAA_VFVerified":False,
        "officialPerCodeCrosswalkVerified":False,
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--zip",type=Path,help="Original official ZIP snapshot instead of live download")
    p.add_argument("--out",type=Path,default=OUT)
    args=p.parse_args()
    original=args.zip.read_bytes() if args.zip else fetch_source()
    result=inspect_archive(original)
    output={
        "schemaVersion":"1.0","releaseChannel":CHANNEL,
        "isPublished":False,"seoIndexable":False,"routeCatalogueModified":False,
        "source":{"name":"Provincia autonoma di Trento, Tracciati alpini",
                  "datasetId":SOURCE_ID,"datasetMetadataUrl":METADATA_URL,
                  "downloadUrl":SOURCE_URL,"metadataRevisionDate":SOURCE_REVISION,
                  "metadataLicence":"CC0 1.0",
                  "retrievedAt":datetime.now(timezone.utc).isoformat(timespec="seconds")},
        "audit":result,
        "quality":{"gate":"G0","fileSchemaVerified":True,
                   "sourceRowsNormalized":False,
                   "SA_SAA_VFCurrentClassificationVerified":False,
                   "officialIdentifiersVerified":False,"routingAllowed":False,
                   "graphConnectionsVerified":False,"safetyVerified":False,
                   "publicationAllowed":False},
    }
    args.out.mkdir(parents=True,exist_ok=True)
    (args.out/"source-pat-tracciati-alpini.zip").write_bytes(original)
    (args.out/"pat-siat-original-schema-audit-g0.json").write_text(
        json.dumps(output,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"archiveBytes":len(original),
                      "dbfTables":[{"file":t["originalDbfFilename"],
                                    "records":t["recordCountReportedByOriginalHeader"],
                                    "fields":[f["originalName"] for f in t["originalFields"]]}
                                   for t in result["sourceDbfTables"]]},ensure_ascii=False))


if __name__=="__main__":
    try:
        main()
    except (ValueError,OSError) as exc:
        sys.exit(str(exc))
