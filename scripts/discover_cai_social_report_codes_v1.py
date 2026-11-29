#!/usr/bin/env python3
"""Discover published CAI section IDs from CAI national 2023 institutional social report.

Historical discovery only. Every candidate must be validated against the
current keyed CAI API before it may become an organization record.
Never store membership counts or personal data.
"""
from __future__ import annotations
import argparse
from datetime import datetime,timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from urllib.request import Request,urlopen

SOURCE="https://www.cai.it/wp-content/uploads/2024/11/Impaginato-Bilancio-WEB-pagine-singole.pdf"
REGIONS=("ABRUZZO","BASILICATA","CALABRIA","CAMPANIA","EMILIA ROMAGNA","EMILIA-ROMAGNA",
"FRIULI VENEZIA GIULIA","FRIULI-VENEZIA GIULIA","LAZIO","LIGURIA","LOMBARDIA","MARCHE",
"MOLISE","PIEMONTE","PUGLIA","SARDEGNA","SICILIA","TOSCANA","TRENTINO ALTO ADIGE",
"TRENTINO-ALTO ADIGE","UMBRIA","VALLE D'AOSTA","VALLE D’ AOSTA","VENETO","TRENTINO","ALTO ADIGE","EXTRA REGIONE")
REGIONS_RE="|".join(re.escape(r) for r in sorted(REGIONS,key=len,reverse=True))
MAX_BYTES=30_000_000

def parse_text(value):
    parsed={}; conflicts=[]; matching=0
    for line in value.splitlines():
        line=re.sub(r"[\u00a0|]+"," ",line).strip()
        m=re.match(r"^(\d{7,10})\s+(.*?)\s+("+REGIONS_RE+r")(?=\s|$)",line,re.I)
        if not m:continue
        code,raw,region=m.groups()
        if re.search(r"\bSOTTOSEZ",raw,re.I):continue
        name=re.sub(r"^(?:SEZ\.?|SEZIONE)\s+","",raw,flags=re.I).strip()
        if not name or len(name)>115 or re.search(r"\d{4,}",name):continue
        matching+=1
        info={"tipo":"sezione","codice":code,"expectedName":name,
              "regionHistorical":region,"historicalSource":SOURCE,"referenceYear":2023,
              "currentIdentityVerified":False}
        prior=parsed.get(code)
        if prior is not None and (prior["expectedName"].casefold()!=name.casefold()
                                   or prior["regionHistorical"].casefold()!=region.casefold()):
            conflicts.append(code)
        else:
            parsed.setdefault(code,info)
    return sorted(parsed.values(),key=lambda x:x["codice"]),{"matchingRows":matching,
        "uniquePublishedCodes":len(parsed),"conflicts":sorted(set(conflicts)),
        "includesPadovaCode":"9220008" in parsed}

def fetch_text():
    request=Request(SOURCE,headers={"User-Agent":"CimaBecco-CAI-Historical/1.0 (+https://www.cimabecco.it)","Accept":"application/pdf"})
    with urlopen(request,timeout=30) as response:
        if response.status!=200 or urlparse(response.geturl()).hostname!="www.cai.it":
            raise RuntimeError("Unexpected CAI report location/status")
        data=response.read(MAX_BYTES+1)
    if len(data)>MAX_BYTES or b"%PDF-" not in data[:1024]:
        raise ValueError("Invalid/oversized CAI PDF")
    with TemporaryDirectory() as tmp:
        source=Path(tmp)/"source.pdf";source.write_bytes(data)
        result=subprocess.run(["pdftotext","-layout","-enc","UTF-8",str(source),"-"],
                              capture_output=True,text=True,timeout=60,check=True)
    return result.stdout,{"url":SOURCE,"sha256":sha256(data).hexdigest(),"bytes":len(data)}

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--text",help="Offline pdftotext -layout fixture")
    ap.add_argument("--output",default="build/cai-organizations-g0-v1/historical-code-discovery.json")
    ap.add_argument("--limit",type=int,default=600)
    args=ap.parse_args()
    if not 1<=args.limit<=1000:ap.error("Invalid candidate cap")
    value,source=(Path(args.text).read_text(encoding="utf-8"),{"url":SOURCE,"fixture":True}) if args.text else fetch_text()
    records,counts=parse_text(value)
    counts["looksNational"]=counts["uniquePublishedCodes"]>=300 and counts["includesPadovaCode"] and not counts["conflicts"]
    out=Path(args.output)
    if "public" in out.parts or "dist" in out.parts:ap.error("Never publish historical registry")
    payload={"schemaVersion":"CAI_HISTORICAL_SECTION_CODES_V1",
             "checkedAt":datetime.now(timezone.utc).isoformat(timespec="seconds"),
             "sourceYear":2023,"source":source,"quality":counts,
             "nationalCurrentCoverageVerified":False,"subsectionsCoverageVerified":False,
             "publishable":False,"candidates":records[:args.limit],"capped":len(records)>args.limit}
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"quality":counts,"source":source},ensure_ascii=False))
    if not args.text and not counts["looksNational"]:raise RuntimeError("Historical code table incomplete or parser mismatch")

if __name__=="__main__":main()
