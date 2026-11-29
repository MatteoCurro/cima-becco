#!/usr/bin/env python3
"""Publish ONLY observed factual VieFerrate metadata, never its text/database imagery.

A G0 source-evidence feed, NOT 249 ferrata entities; all source IDs are
cross-checked against the already published original source census.
Rights: facts and source attribution, CC variant unknown, no narrative reuse.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path

CHANNEL="FERRATA_VIEFERRATE_FACTUAL_SOURCE_FEED_G0_V2"
SOURCE="FERRATA_VIEFERRATE_DOCUMENTED_TECHNICAL_FACTS_G0_V2"
INDEX="FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1"
HARDWARE={"safety_cable","chains","ladder","rungs","steps","suspension_bridge","tunnel"}
GEAR={"helmet","harness","via_ferrata_set","headlamp","gloves"}
ROLES={"technical_section","approach","descent","whole_tour"}

def build(source,original):
    if (source.get("releaseChannel")!=SOURCE or source.get("qualityGate")!="G0"
        or source.get("isPublished") is not False or source.get("newG1")!=0
        or source.get("newG2")!=0):
        raise ValueError("Unverified technical source facts")
    if (original.get("releaseChannel")!=INDEX or original.get("qualityGate")!="G0"
        or original.get("isPublished") is not False):
        raise ValueError("Original frozen full source index missing")
    rows=source.get("records",[])
    previous=original.get("records",[])
    if len(rows)!=249 or len(previous)!=249:
        raise ValueError("VieFerrate full national 249 records required")
    reference={r["sourceId"]:r for r in previous}
    if len(reference)!=249 or len({r["sourceId"] for r in rows})!=249:
        raise ValueError("Duplicate original source identity")
    out=[]
    counts=Counter()
    for row in sorted(rows,key=lambda x:x["sourceId"]):
        sid=row["sourceId"]
        old=reference.get(sid)
        if old is None or (row.get("sourceNameOriginal")!=old["sourceNameOriginal"]
                            or row.get("sourceUrl")!=old["sourceUrl"]):
            raise ValueError("Frozen original source ID/URL/name changed")
        if row.get("qualityGate")!="G0" or row.get("sameAsOSMVerified") is not False:
            raise ValueError("Bad source-to-physical-identity promotion")
        raw=row.get("facts")
        if raw is None:
            profile=None
        else:
            if raw.get("sourceNarrativesCopied") is not False:
                raise ValueError("Copyright narrative found")
            hardware=raw.get("fixedFeaturesMentionedHistorically")
            gear=raw.get("personalGearMentionedWithAdviceHistorically")
            durations=raw.get("timeMinutesByContext")
            gain=raw.get("heightGainMByContext")
            if (not isinstance(hardware,list) or not set(hardware).issubset(HARDWARE)
                or not isinstance(gear,list) or not set(gear).issubset(GEAR)
                or not isinstance(durations,dict) or not set(durations).issubset(ROLES)
                or not isinstance(gain,dict)
                or not all(value is None or (type(value) is int and 5<=value<=1440)
                           for value in durations.values())
                or not all(value is None or (type(value) is int and 10<=value<=3500)
                           for value in gain.values())):
                raise ValueError("Invalid raw source technical fact or unit")
            grade=raw.get("sourceDifficultyOriginal")
            if grade is not None and (not isinstance(grade,str) or len(grade)>48
                                      or raw.get("sourceDifficultySystem")
                                         !="vieferrate_historical_descriptive_italian"):
                raise ValueError("No automatic regrading in G0")
            geo=raw.get("explicitSourceCoordinates")
            if geo is not None and (geo.get("sourcePositionVerified") is not False
                                     or geo.get("routingAllowed") is not False):
                raise ValueError("Location from narrative is not a verified entrance")
            profile={
                "originalDifficultyLabel":grade,
                "originalDifficultyScale":raw.get("sourceDifficultySystem"),
                "historicalFixedEquipmentFeatures":sorted(set(hardware)),
                "historicalPersonalGearMentions":sorted(set(gear)),
                "sourceDurationsMinutesByRole":durations,
                "sourceGainMetresByRole":gain,
                "explicitUnclassifiedSourceCoordinate":geo,
                "timeAmbiguity":bool(raw.get("timeConflictCandidates")),
                "heightAmbiguity":bool(raw.get("heightConflict")),
                "descriptionCopied":False,
            }
        out.append({"sourceId":sid,"facts":profile,"qualityGate":"G0",
                    "sameAsOSMVerified":False,"seoIndexable":False,"routingAllowed":False})
        counts["sourceDocuments"]+=1
        counts["withFactualDetails"]+=profile is not None
        if profile:
            counts["withHistoricalFixedEquipment"]+=bool(profile["historicalFixedEquipmentFeatures"])
            counts["withOriginalDifficulty"]+=bool(profile["originalDifficultyLabel"])
            counts["withTechnicalTime"]+=profile["sourceDurationsMinutesByRole"].get("technical_section") is not None
            counts["withSourceGeo"]+=profile["explicitUnclassifiedSourceCoordinate"] is not None
    if source["counts"].get("parsedDetails")!=counts["withFactualDetails"]:
        raise ValueError("Published source data lost detailed pages")
    return {
      "releaseChannel":CHANNEL,"schemaVersion":"2.0",
      "qualityGate":"G0","isPublished":False,"seoIndexable":False,"routingAllowed":False,
      "sourceCheckedAtUtc":source.get("sourceCheckedAtUtc"),
      "dataRights":"Historical factual metadata only, authors VieFerrate.it. CC variant unresolved; no narratives, photos, comments, GPX or review media.",
      "physicalFerrataSameAsVerified":False,
      "counts":dict(sorted(counts.items())),"records":out,
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--facts",required=True,type=Path)
    p.add_argument("--original",type=Path,default=Path("public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json"))
    p.add_argument("--out",type=Path,default=Path("public/data/atlas/ferrata-vieferrate-structured-facts-g0-v2.json"))
    a=p.parse_args()
    report=build(json.loads(a.facts.read_text()),json.loads(a.original.read_text()))
    out=a.out.resolve()
    repo=Path(__file__).resolve().parents[1]
    if not out.is_relative_to((repo/"public/data/atlas").resolve()):
        raise SystemExit("G0 fact data may only update the approved source fact asset")
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True,indent=2)+"\n")
    print(json.dumps(report["counts"],sort_keys=True,ensure_ascii=False))


if __name__=="__main__":main()
