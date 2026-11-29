#!/usr/bin/env python3
"""Source-only browsing index of 533 CAI sections with verified current keyed IDs.

NOT a G1 or G2 publication: no individual G0 pages, sitemap links,
geocoding, media, named delegates, site-owner attribution or SEO.
It complements, but cannot replace, independently verified G1/G2 dossiers.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re

EXPECTED_COUNT=533
OUTPUT=Path("public/data/atlas/cai-organizations-g0-census-v1.json")
ID=re.compile(r"^org:cai:sezione:([1-9][0-9]{3,14})$")
ALLOWED_DIRECTORY="https://www.cai.it/sezioni-territoriali/sezioni-e-sottosezioni/"


def prepare_national_census(g0:dict, audit:dict)->dict:
    if (audit.get("completeCurrentG0") is not True
            or audit.get("verifiedCurrentG0")!=EXPECTED_COUNT
            or audit.get("sourceReview")!=0
            or audit.get("notYetAttempted")!=0
            or audit.get("allDirectoryCodesAttempted") is not True
            or audit.get("publishAllowed") is not False
            or audit.get("seoIndexable") is not False):
        raise ValueError("CAI current-national G0 certificate missing or compromised")
    records=g0.get("organizations")
    if not isinstance(records,list) or len(records)!=EXPECTED_COUNT:
        raise ValueError("G0 must contain 533 current official CAI section IDs")
    rows=[]
    found=set()
    for record in records:
        oid=record.get("organizationId")
        match=ID.fullmatch(str(oid))
        raw=record.get("sourceIds",{}).get("cai",{})
        name=record.get("name")
        source=record.get("source") or {}
        if (not match or oid!=record.get("id") or oid in found
                or record.get("kind")!="organization"
                or record.get("subtype")!="cai_section"
                or raw!={"tipo":"sezione","codice":match[1]}
                or source.get("provider")!="cai"
                or not isinstance(source.get("url"),str)
                or not source["url"].startswith("https://www.cai.it/")
                or not isinstance(name,str) or len(name.strip())<2):
            raise ValueError("CAI G0 section identity is not official, unique and typed")
        found.add(oid)
        regional=(record.get("facts",{}).get("regionalNameReported") or {}).get("value")
        if regional is not None and not isinstance(regional,str):
            raise ValueError("CAI region not string; no automatic jurisdiction")
        # Deliberately omit addresses, contacts, associations, sites, media,
        # board and history: only G1/G2 dossiers may present checked details.
        rows.append({
            "organizationId":oid, "subtype":"cai_section",
            "name":name.strip(), "displayName":record.get("displayName") or "CAI "+name.strip(),
            "regionReported":regional,
            "sourceCode":match[1],
            "sourceUrl":source["url"],
            "directoryUrl":ALLOWED_DIRECTORY,
            "qualityGate":"G0", "identitySource":"CAI_current_keyed_API",
            "independentSiteVerified":False,
            "individualDossierAllowed":False,"seoIndexable":False
        })
    rows.sort(key=lambda x:x["organizationId"])
    if len(rows)!=EXPECTED_COUNT:
        raise ValueError("Missing G0 after zero-loss identity validation")
    return {
        "schemaVersion":"CAI_533_CURRENT_G0_SOURCE_DIRECTORY_V1",
        "sourceNationalVerifiedAt":audit.get("directorySnapshotAt"),
        "generatedAt":audit.get("directorySnapshotAt"),  # stable source snapshot; no no-op commits
        "releaseChannel":"CAI_NATIONAL_533_SOURCE_BROWSE_G0",
        "sourceOnlyCatalogue":True,
        "individualG0PagesAllowed":False,
        "seoIndexable":False,
        "indexableSitemapAllowed":False,
        "currentG0Verified":EXPECTED_COUNT,
        "sourceG0NotPublishedAsG1OrG2":True,
        "subsectionsIncluded":False,
        "rows":rows,
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--g0",required=True)
    p.add_argument("--audit",required=True)
    p.add_argument("--output",default=str(OUTPUT))
    a=p.parse_args()
    if Path(a.output).as_posix()!=OUTPUT.as_posix():
        p.error("Source-only directory may update only CAI census JSON")
    read=lambda path:json.loads(Path(path).read_text(encoding="utf-8"))
    data=prepare_national_census(read(a.g0),read(a.audit))
    OUTPUT.parent.mkdir(parents=True,exist_ok=True)
    OUTPUT.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"directoryVerifiedG0":len(data["rows"]),
                      "individualG0PagesAllowed":False,
                      "seoIndexable":False},ensure_ascii=False))

if __name__=="__main__":
    main()
