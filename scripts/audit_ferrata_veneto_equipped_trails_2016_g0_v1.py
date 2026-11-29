#!/usr/bin/env python3
"""Veneto 2016 Annex B: ALL 28 equipped trails, independent of ferrate Annex C.

A historic equipped trail is not a current ferrata or route. Cross-document
names may be reviewed against Cortina, never used as navigable Atlas edges.
"""
from __future__ import annotations
import argparse
from collections import Counter
import json
from pathlib import Path
from reconcile_ferrata_veneto_cortina_batch_g0_v1 import (
    check_cortina, name_evidence,
)

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/"data/snapshots/ferrata-veneto-equipped-trails-2016-g0-v1.json"
CORTINA=ROOT/"data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json"
OUT=ROOT/"build/via-ferrata-g0/veneto-equipped-trails-2016-review.json"
CHANNEL="FERRATA_VENETO_28_HISTORIC_EQUIPPED_TRAILS_G0_V1"


def validate(document):
    if (document.get("releaseChannel")!="VENETO_2016_LEGAL_EQUIPPED_TRAIL_HISTORY_G0_V1"
        or document.get("qualityGate")!="G0" or document.get("isPublished") is not False
        or document.get("seoIndexable") is not False
        or document.get("recordCount")!=28
        or not isinstance(document.get("records"),list)
        or len(document["records"])!=28):
        raise ValueError("Incomplete 28-row 2016 Annex B source register")
    for i,record in enumerate(document["records"],1):
        if (record.get("ordinal")!=i
            or record.get("sourceRegistryId")!=f"veneto:2016:equipped_trail:{i:02}"
            or record.get("routingAllowed") is not False
            or record.get("current2026ClassificationVerified") is not False
            or record.get("actualTechnicalEntryExitVerified") is not False):
            raise ValueError("Historical row identity, ordering or G0 gate changed")
        for field in ("nameOriginal","provinceOriginal","trailNumberOriginal",
                      "municipalityOriginal","startAsText","endAsText","accessTrailsAsText"):
            if not isinstance(record.get(field),str) or not record[field]:
                raise ValueError("Missing source text field "+field)
    return document


def build(register,cortina):
    validate(register)
    articles=check_cortina(cortina)
    rows=[]
    for record in register["records"]:
        matches=[]
        for article in articles:
            evidence=name_evidence(record["nameOriginal"],article["sourceName"])
            if not evidence:continue
            matches.append({
                "cortinaSourceId":article["sourceId"],
                "cortinaSourceUrl":article["sourceUrl"],
                "cortinaDocumentNameOriginal":article["sourceName"],
                "matchEvidence":evidence["evidence"],
                "sourceNameOnly":True,
                "samePhysicalTrailVerified":False,
                "isFerrataVerified":False,
                "routingAllowed":False,
                "sameAsAtlasVerified":False,
            })
        rows.append({
            **record,
            "sourceDocumentUrl":register["source"]["providedDocumentUrl"],
            "legalDocumentDate":register["source"]["legalDocumentDate"],
            "qualityGate":"G0",
            "possibleCortinaDocumentMatches":matches,
            "current2026ClassificationVerified":False,
            "actualTechnicalEntryExitVerified":False,
            "technicalGeometry":None,
            "technicalGrade":None,
            "isPublished":False,
            "seoIndexable":False,
        })
    counts=Counter()
    for row in rows:
        counts["equippedTrailsHistoricallyEnumerated"]+=1
        counts["candidateDocumentPairs"]+=len(row["possibleCortinaDocumentMatches"])
        counts["sourceRowsWithCandidates"]+=bool(row["possibleCortinaDocumentMatches"])
    return {
        "schemaVersion":"1.0",
        "releaseChannel":CHANNEL,"qualityGate":"G0",
        "isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "counts":{**counts,"currentFerrataEntitiesCreated":0,
                  "G1Promoted":0,"G2Promoted":0,"verifiedConnections":0},
        "sourceDocumentUrl":register["source"]["providedDocumentUrl"],
        "rows":rows,
    }


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=OUT)
    args=p.parse_args()
    path=args.out.resolve()
    if not path.is_relative_to((ROOT/"build").resolve()):
        raise SystemExit("Only G0 staged under build/")
    a=json.loads(SOURCE.read_text(encoding="utf-8"))
    b=json.loads(CORTINA.read_text(encoding="utf-8"))
    result=build(a,b)
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(result,ensure_ascii=False,sort_keys=True,indent=2)+"\n",
                    encoding="utf-8")
    print(json.dumps(result["counts"],sort_keys=True))


if __name__=="__main__":
    main()
