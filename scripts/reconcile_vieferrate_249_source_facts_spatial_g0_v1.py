#!/usr/bin/env python3
"""Assemble ALL VieFerrate source records with measured facts and OSM review.

Creates 249 source-document profiles, not 249 canonically validated ferratas.
No name+regional match upgrades source features to sameAs. OSM-derived geo is
kept solely on unverified candidate crosswalk, separate from source coordinates.
"""
from __future__ import annotations
import argparse
from collections import Counter
from datetime import datetime,timezone
import csv
import json
from pathlib import Path

FACTS="FERRATA_VIEFERRATE_DOCUMENTED_TECHNICAL_FACTS_G0_V2"
REGION="cimabecco.ferrata-region-document-spatial-review.g0.v1"
GRAPH="cimabecco.ferrata-national-component-source-crosswalk.g0.v1"
CHANNEL="FERRATA_VIEFERRATE_249_FACTS_SPATIAL_SOURCE_DOCUMENTS_G0_V1"


def make(facts, geography, source_graph, *, strict=True):
    if (facts.get("releaseChannel") != FACTS or facts.get("qualityGate")!="G0"
        or facts.get("isPublished") is not False or facts.get("newG1")!=0
        or facts.get("newG2")!=0):
        raise ValueError("Unverified VieFerrate facts corpus")
    if (geography.get("schema")!=REGION or geography.get("qualityGate")!="G0"
        or geography.get("isPublished") is not False
        or geography["counts"].get("verifiedSameAs")!=0):
        raise ValueError("Unexpected ISTAT regional evidence")
    if (source_graph.get("schema")!=GRAPH or source_graph.get("qualityGate")!="G0"
        or source_graph.get("newVerifiedCanonicalSameAs")!=0):
        raise ValueError("Unexpected OSM source component graph")
    raw=facts["records"]
    regions=geography["documentCandidateRegionalReview"]
    comps=source_graph["originalOsmSourceComponents"]
    if len(raw)!=len({r["sourceId"] for r in raw}) or len(regions)!=len({r["sourceId"] for r in regions}):
        raise ValueError("Duplicated source article ID")
    if len(comps)!=len({r["sourceComponentId"] for r in comps}):
        raise ValueError("Duplicated OSM source component ID")
    geo_by_source={r["sourceId"]:r for r in regions}
    comp_by_id={r["sourceComponentId"]:r for r in comps}
    if len(raw)!=len(facts["records"]):
        raise ValueError("Lost source facts record")
    output=[]
    counts=Counter()
    for record in sorted(raw,key=lambda x:x["sourceId"]):
        sid=record["sourceId"]
        georef=geo_by_source.get(sid)
        if georef is None or georef["family"]!="vieferrate_article":
            raise ValueError("VieFerrate document missing original regional identity")
        if georef["sourceNameOriginal"]!=record["sourceNameOriginal"]:
            raise ValueError("VieFerrate immutable source name does not match source-region audit")
        if not record["sourceUrl"].startswith("https://www.vieferrate.it/pag-relazioni/"):
            raise ValueError("Invalid VieFerrate source URL")
        if (record["qualityGate"]!="G0" or record["sameAsOSMVerified"] is not False
            or record["routingAllowed"] is not False):
            raise ValueError("Attempt to publish unverified source as ferrata")
        srcfacts=record["facts"]
        if srcfacts is not None and (srcfacts["sourceNarrativesCopied"] is not False
                                     or srcfacts.get("sourceDifficultySystem") not in (
                                         None,"vieferrate_historical_descriptive_italian")):
            raise ValueError("Unsupported copyright or technical grade scale")
        if georef["originalCandidateCount"] < len(georef["assessedCandidates"]):
            raise ValueError("Regional candidate list exceeds original candidate count")
        candidates=[]
        for match in georef["assessedCandidates"]:
            component=comp_by_id.get(match["sourceComponentId"])
            if component is None:
                raise ValueError("Lost original OSM component")
            bbox=component.get("bbox")
            center=None
            if bbox:
                if len(bbox)!=4 or not 5<=bbox[0]<=bbox[2]<=20 or not 35<=bbox[1]<=bbox[3]<=49:
                    raise ValueError("Unexpected OSM component physical bbox")
                center={"lat":round((bbox[1]+bbox[3])/2,6),
                        "lng":round((bbox[0]+bbox[2])/2,6),
                        "role":"center_of_osm_candidate_way_bbox_not_vieferrate_coordinate_or_technical_entry",
                        "source":"OSM_way_bbox_centre", "routingAllowed":False}
            candidates.append({
                "sourceComponentId":match["sourceComponentId"],
                "reviewRegionCompatibility":match["regionalReviewAssessment"],
                "candidateLocationFromOSM_NotVerifiedSameAs":center,
                "originalOSMNames":[{"name":n["value"],"sourceId":n["sourceId"],
                                    "nameRole":n["nameRole"]}
                                    for n in component["originalNamesWithProvenance"][:16]],
                "originalOSMGrades":component["originalOSMGrades"],
                "sourceOSMWayIds":component["sourceWayIds"],
                "sourceOSMTechnicalSegmentsCount":component["wayCount"],
                "physicalFerrataIdentityVerified":False,
                "routingAllowed":False})
        if georef["originalCandidateCount"]>len(candidates):
            status="candidate_review_truncated"
        else:
            consistent=[x for x in candidates
                        if x["reviewRegionCompatibility"]=="administrative_region_consistent"]
            if len(consistent)>1:
                status="multiple_geographically_compatible_osm_components"
            elif len(consistent)==1:
                status="one_geographically_compatible_osm_component_unverified"
            elif candidates:
                status="source_name_matches_only_geographically_disjoint_osm_components"
            else:
                status="source_document_without_osm_candidate"
        explicit=srcfacts["explicitSourceCoordinates"] if srcfacts else None
        output.append({
            "documentSourceId":sid,
            "sourceNameOriginal":record["sourceNameOriginal"],
            "sourceUrl":record["sourceUrl"],
            "sourceGroupOriginal":record["sourceGroupOriginal"],
            "sourceRegionAsDocumented":georef["sourceRegionEvidence"],
            "sourceDetailStatus":record["sourceDetailStatus"],
            "sourceDifficultyOriginal":srcfacts["sourceDifficultyOriginal"] if srcfacts else None,
            "sourceDifficultyScale":srcfacts["sourceDifficultySystem"] if srcfacts else None,
            "sourceDifficultyCandidateLabels":srcfacts["sourceDifficultyCandidateLabels"] if srcfacts else [],
            "sourceEquipmentFixedHistorical":srcfacts["fixedFeaturesMentionedHistorically"] if srcfacts else [],
            "sourcePersonalGearAdviceHistorical":srcfacts["personalGearMentionedWithAdviceHistorically"] if srcfacts else [],
            "sourceDurationMinByContext":srcfacts["timeMinutesByContext"] if srcfacts else {},
            "sourceGainMByContext":srcfacts["heightGainMByContext"] if srcfacts else {},
            "sourceCoordinateAsExplicitlyReported":explicit,
            "sourcePositionVerified":False,
            "technicalEntryExitVerified":False,
            "identityStatus":status,
            "originalCandidateComponentCount":georef["originalCandidateCount"],
            "matchingOSMCandidateCount":len(candidates),
            "candidateComponents":candidates,
            "qualityGate":"G0","isPublished":False,"seoIndexable":False,"routingAllowed":False,
            "sameAsOSMVerified":False,"sameAsCanonicalAtlasFerrataVerified":False,
        })
        counts["sourceDocumentsPreserved"]+=1
        counts["withOriginalDetailParsed"]+=record["sourceDetailStatus"]=="parsed"
        counts["withOriginalDescriptiveDifficulty"]+=bool(srcfacts and srcfacts["sourceDifficultyOriginal"])
        counts["withHistoricalFixedEquipment"]+=bool(srcfacts and srcfacts["fixedFeaturesMentionedHistorically"])
        counts["withSourceTechnicalPartDuration"]+=bool(srcfacts and srcfacts["timeMinutesByContext"].get("technical_section"))
        counts["withExplicitSourceCoordOnly"]+=bool(explicit)
        counts["documentsWithAnyOSMCandidate"]+=bool(candidates)
        counts["documentsWithOneRegionCompatibleOSMCandidate"]+=status=="one_geographically_compatible_osm_component_unverified"
        counts["documentsWithMultipleRegionCompatibleOSMCandidates"]+=status=="multiple_geographically_compatible_osm_components"
        counts["documentsWithoutOSMCandidate"]+=not bool(candidates)
        counts["documentsWithOnlyGeographicallyDisjointCandidates"]+=status=="source_name_matches_only_geographically_disjoint_osm_components"
    if strict and len(output)!=249:
        raise ValueError("Incomplete original 249-document index")
    counts["newG1"]=0
    counts["newG2"]=0
    counts["sameAsOSMVerified"]=0
    return {
        "releaseChannel":CHANNEL,"schemaVersion":"1.0",
        "qualityGate":"G0","isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "generatedAtUtc":datetime.now(timezone.utc).isoformat(),
        "sourceRights":"VieFerrate original historical facts and URLs only; exact CC version unresolved",
        "osmRights":"© OpenStreetMap contributors (ODbL)",
        "istatRights":"ISTAT 2026 boundaries CC BY 4.0",
        "sourcePbfSha256":source_graph["sourcePbfSha256"],
        "counts":dict(sorted(counts.items())),
        "records":output,
        "interpretation":[
            "These 249 source-document pages are NOT verified as 249 distinct physical ferratas.",
            "OSM candidate bbox centre does NOT constitute VieFerrate coordinates, technical entrance or route.",
            "Unverified candidates never provide route, safety, grade or difficulty for canonical G1/G2.",
            "Historic difficulty/equipment claims are observations, not current safety or technical verification.",
            "No reproduced narrative, photos, images, GPX, comments or numerical visitor ratings.",
        ],
    }


def run(facts_path,geo_path,graph_path,out):
    facts=json.loads(Path(facts_path).read_text())
    regions=json.loads(Path(geo_path).read_text())
    graph=json.loads(Path(graph_path).read_text())
    report=make(facts,regions,graph)
    out=Path(out).resolve()
    if "public" in out.parts or "src" in out.parts:
        raise ValueError("Source-only unverified join must stay outside public")
    out.mkdir(parents=True,exist_ok=True)
    (out/"vieferrate-249-source-reconciled-g0.json").write_text(
        json.dumps(report,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    counts=report["counts"]
    (out/"summary.json").write_text(
        json.dumps({k:report[k] for k in ("releaseChannel","qualityGate","isPublished",
            "seoIndexable","routingAllowed","sourcePbfSha256","counts","interpretation")},
            ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    with (out/"vieferrate-all-249-review.csv").open("w",newline="",encoding="utf-8") as fp:
        writer=csv.writer(fp)
        writer.writerow(("originalSourceDocumentId","originalName","originalRegion","originalGroup",
          "sourceUrl","sourceDetailStatus","originalDifficultyDescription",
          "originalTechnicalSectionTimeMin","originalWholeTourTimeMin","originalTechnicalPartGainM",
          "originalWholeTourGainM","sourceInstalledFeaturesHistorical",
          "sourcePersonalEquipmentAdviceHistorical","explicitSourceLat","explicitSourceLng",
          "identityStatus","candidateOsmComponent","candidateOsmRegions","candidateSourceOnlyLat",
          "candidateSourceOnlyLng","physicalSameAsVerified"))
        for row in report["records"]:
            point=row["sourceCoordinateAsExplicitlyReported"]
            candidates=row["candidateComponents"] or [None]
            for candidate in candidates:
                ref=candidate["candidateLocationFromOSM_NotVerifiedSameAs"] if candidate else None
                writer.writerow((row["documentSourceId"],row["sourceNameOriginal"],
                  row["sourceRegionAsDocumented"],row["sourceGroupOriginal"],
                  row["sourceUrl"],row["sourceDetailStatus"],row["sourceDifficultyOriginal"],
                  row["sourceDurationMinByContext"].get("technical_section"),
                  row["sourceDurationMinByContext"].get("whole_tour"),
                  row["sourceGainMByContext"].get("technicalEquippedPartGainM"),
                  row["sourceGainMByContext"].get("wholeTourGainM"),
                  ";".join(row["sourceEquipmentFixedHistorical"]),
                  ";".join(row["sourcePersonalGearAdviceHistorical"]),
                  point["lat"] if point else "",point["lng"] if point else "",
                  row["identityStatus"],candidate["sourceComponentId"] if candidate else "",
                  candidate["reviewRegionCompatibility"] if candidate else "",
                  ref["lat"] if ref else "",ref["lng"] if ref else "","FALSE"))
    return report["counts"]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--facts",type=Path,required=True)
    p.add_argument("--region",type=Path,required=True)
    p.add_argument("--source-graph",type=Path,required=True)
    p.add_argument("--out",type=Path,default=Path("build/via-ferrata-g0/vieferrate-249-spatial-source-review"))
    a=p.parse_args()
    print(json.dumps(run(a.facts,a.region,a.source_graph,a.out),sort_keys=True,ensure_ascii=False))


if __name__=="__main__":
    main()
