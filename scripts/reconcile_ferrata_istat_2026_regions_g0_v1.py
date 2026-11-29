#!/usr/bin/env python3
"""Geographic disambiguation of G0 ferrata candidates against ISTAT 2026 regions.

Uses already published *source* OSM way geometries and documentary crosswalk;
never infers unique ferrata identity, entrance, safety, routing or official status.
Boundary source: ISTAT 1 January 2026 generalized administrative regions,
WGS84 UTM zone 32N, CC-BY attribution. No national PBF redownload.
"""
from __future__ import annotations
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import re
import tempfile
from urllib.parse import urlparse
from zipfile import ZipFile

import shapefile
from pyproj import CRS, Transformer
from shapely.geometry import shape
from shapely.ops import transform
from shapely.strtree import STRtree

SCHEMA="cimabecco.ferrata-region-document-spatial-review.g0.v1"
GRAPH_SCHEMA="cimabecco.ferrata-national-component-source-crosswalk.g0.v1"
ISTAT_URL="https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip"
REGIONS={
    1:"piemonte",2:"valle-d-aosta",3:"lombardia",4:"trentino-alto-adige",
    5:"veneto",6:"friuli-venezia-giulia",7:"liguria",8:"emilia-romagna",
    9:"toscana",10:"umbria",11:"marche",12:"lazio",13:"abruzzo",
    14:"molise",15:"campania",16:"puglia",17:"basilicata",18:"calabria",
    19:"sicilia",20:"sardegna"}
ALIASES={
    "valledaosta":"valle-d-aosta","valle-d-aosta":"valle-d-aosta","aosta":"valle-d-aosta",
    "trentino":"trentino-alto-adige","trentino-alto-adige":"trentino-alto-adige",
    "trentinoaltoadige":"trentino-alto-adige","alto-adige":"trentino-alto-adige",
    "altoadige":"trentino-alto-adige","sudtirol":"trentino-alto-adige",
    "suedtirol":"trentino-alto-adige","suedtirol":"trentino-alto-adige",
    "friuli":"friuli-venezia-giulia","friuli-venezia-giulia":"friuli-venezia-giulia",
    "friuliveneziagiulia":"friuli-venezia-giulia",
    "emiliaromagna":"emilia-romagna","emilia-romagna":"emilia-romagna",
    "piemonte":"piemonte","lombardia":"lombardia","veneto":"veneto",
    "liguria":"liguria","toscana":"toscana","umbria":"umbria","marche":"marche",
    "lazio":"lazio","abruzzo":"abruzzo","molise":"molise",
    "campania":"campania","puglia":"puglia","basilicata":"basilicata",
    "calabria":"calabria","sicilia":"sicilia","sardegna":"sardegna"}


def normalize_region(raw):
    if not isinstance(raw,str) or not raw.strip():return None
    clean=re.sub(r"[^a-z0-9-]","",raw.lower().replace("_","-"))
    return ALIASES.get(clean)


def expected_region(doc):
    family=doc["family"]
    if family.startswith("veneto_") or family=="cortina_article":
        return "veneto","official_veneto_registry_or_cortina_provenance"
    evidence=normalize_region(doc.get("sourceRegionEvidence"))
    if evidence is not None:
        return evidence,"existing_document_source_region_evidence"
    url=doc.get("sourceUrl") or ""
    path=urlparse(url).path.lower()
    for token,target in sorted(ALIASES.items(),key=lambda x:-len(x[0])):
        if re.search(r"(?<![a-z])"+re.escape(token)+r"(?![a-z])",path):
            return target,"explicit_region_in_document_source_url"
    return None,"region_not_stated_in_document_source"


def load_istat_2026(zip_path, *, require_national=True):
    """Extract only 2026 regional layer, its shape attributes and source CRS."""
    raw=Path(zip_path).read_bytes()
    digest=hashlib.sha256(raw).hexdigest()
    with ZipFile(io.BytesIO(raw)) as archive:
        paths=archive.namelist()
        shp=[s for s in paths
             if re.search(r"(?i)(?:^|/)Reg[^/]*\.shp$",s)]
        if len(shp)!=1:
            raise ValueError("ISTAT 2026 archive must contain exactly one regional SHP")
        source=shp[0]
        root=source[:-4]
        siblings={ext:root+ext for ext in (".shp",".shx",".dbf",".prj")}
        if not all(v in paths for v in siblings.values()):
            raise ValueError("ISTAT regional shapefile is missing a required sibling")
        with tempfile.TemporaryDirectory() as temp:
            for ext,p in siblings.items():
                (Path(temp)/("region"+ext)).write_bytes(archive.read(p))
            text=(Path(temp)/"region.prj").read_text(errors="replace")
            crs=CRS.from_wkt(text)
            if not crs.is_projected and not crs.is_geographic:
                raise ValueError("Unrecognized ISTAT region CRS")
            trans=Transformer.from_crs(crs,CRS.from_epsg(4326),always_xy=True)
            with shapefile.Reader(str(Path(temp)/"region.shp"),encoding="utf-8") as reader:
                records=list(reader.iterShapeRecords())
    region_polygons={}
    for row in records:
        attrs=row.record.as_dict()
        values={str(k).upper():v for k,v in attrs.items()}
        code=values.get("COD_REG")
        if code is None:raise ValueError("Missing ISTAT COD_REG")
        numeric=int(code)
        if numeric not in REGIONS or numeric in region_polygons:
            raise ValueError("Unknown or duplicate ISTAT region code")
        geom=transform(trans.transform,shape(row.shape.__geo_interface__))
        if geom.is_empty or not geom.is_valid:
            raise ValueError(f"Invalid authoritative ISTAT polygon for region {numeric}")
        a,b,c,d=geom.bounds
        if not (5<=a<c<=20 and 35<=b<d<=49):
            raise ValueError(f"Invalid transformed Italy region bounds {numeric} {geom.bounds}")
        region_polygons[REGIONS[numeric]]=geom
    if require_national and set(region_polygons)!=set(REGIONS.values()):
        raise ValueError("ISTAT regional layer incomplete (must have 20 regions)")
    return region_polygons,{"sourceUrl":ISTAT_URL,"sourceSha256":digest,
                            "referenceDate":"2026-01-01","licence":"CC-BY-4.0",
                            "projectedSourceCRS":crs.to_string(),
                            "polygonCount":len(region_polygons)}


def spatial_way_regions(geojson,polygons):
    if geojson.get("type")!="FeatureCollection":
        raise ValueError("Unexpected source-only OSM ferrata geometry format")
    arr=list(polygons.items())
    names=[item[0] for item in arr]
    geoms=[item[1] for item in arr]
    tree=STRtree(geoms)
    way_regions={}
    for f in geojson.get("features",[]):
        props=f.get("properties") or {}
        sid=props.get("sourceId")
        if (not isinstance(sid,str) or not re.fullmatch(r"osm:way:[1-9][0-9]*",sid)
            or props.get("sourceOnly") is not True
            or props.get("routingAllowed") is not False):
            raise ValueError("Incorrect or publishable OSM source way")
        geom=shape(f["geometry"])
        if geom.geom_type!="LineString" or len(geom.coords)<2 or not geom.is_valid:
            raise ValueError("Invalid original source LineString")
        if sid in way_regions:raise ValueError("Duplicate OSM way")
        found=[]
        for ix in tree.query(geom):
            polygon=geoms[int(ix)]
            if polygon.intersects(geom):
                # A zero-length border touch is not a confirmed regional
                # segment. Cross-border lines are kept as multi-region.
                line_inside=polygon.intersection(geom)
                if line_inside.length>1e-9:
                    found.append(names[int(ix)])
        way_regions[sid]=sorted(found)
    return way_regions


def analyze(graph, lines, polygons, region_meta, *, strict=True):
    if (graph.get("schema")!=GRAPH_SCHEMA or graph.get("qualityGate")!="G0"
        or graph.get("newG1")!=0 or graph.get("newG2")!=0
        or graph.get("newVerifiedCanonicalSameAs")!=0
        or graph.get("isPublished") is not False):
        raise ValueError("Unverified or publishable source documentary graph")
    ways=spatial_way_regions(lines,polygons)
    comps={}
    for component in graph["originalOsmSourceComponents"]:
        cid=component["sourceComponentId"]
        if cid in comps:raise ValueError("Duplicate physical source component ID")
        members=component["sourceWayIds"]
        if not members or len(set(members))!=len(members) or not all(x in ways for x in members):
            raise ValueError("Missing OSM source geometry from physical component")
        places=sorted(set(p for wid in members for p in ways[wid]))
        comps[cid]={"sourceComponentId":cid,"sourceRegionCodes":places,
                    "sourceWayCount":len(members),"regionCrossing":len(places)>1,
                    "sourceOnly":True,"physicalFerrataIdentityVerified":False}
    if len({w for c in graph["originalOsmSourceComponents"] for w in c["sourceWayIds"]})!=len(ways):
        raise ValueError("Original national ferrata geometry census has changed")
    documents=[]
    counts=Counter()
    for doc in graph["crossSourceDocumentaryCandidates"]:
        expected,method=expected_region(doc)
        annotated=[]
        for candidate in doc["candidatePhysicalComponents"]:
            sid=candidate["sourceComponentId"]
            if sid not in comps:raise ValueError("Unknown geographic source component")
            regions=comps[sid]["sourceRegionCodes"]
            if expected is None or not regions:
                assessment="regional_evidence_unknown"
            elif expected in regions:
                assessment="administrative_region_consistent"
            else:
                assessment="administrative_region_disjoint_review"
            counts[assessment]+=1
            annotated.append({
                "sourceComponentId":sid,
                "originalNameRankForTriageOnly":candidate["rankForTriageOnly"],
                "documentExpectedRegion":expected,
                "componentISTAT2026RegionCodes":regions,
                "crossRegionComponent":len(regions)>1,
                "regionalReviewAssessment":assessment,
                "geographicEvidence":"OSM source line intersects ISTAT 2026 polygons, not physical ferrata identity",
                "physicalIdentityVerified":False,"sameAsAtlasVerified":False,
                "routingAllowed":False})
        consistent=sum(x["regionalReviewAssessment"]=="administrative_region_consistent"
                       for x in annotated)
        retained=(doc["candidateComponentCount"]==len(annotated))
        if not retained:
            priority="truncated_candidate_list_requires_source_review"
        elif doc["candidateComponentCount"]>1 and consistent==1:
            priority="single_geographically_compatible_source_candidate_not_verified"
        elif consistent>1:
            priority="multiple_geographically_compatible_candidates_review"
        elif consistent==1:
            priority="single_name_and_region_candidate_not_verified"
        elif doc["candidateComponentCount"]>0:
            priority="no_geographically_compatible_candidate_review"
        else:
            priority="no_name_based_component_candidate"
        documents.append({
            "sourceId":doc["sourceId"],"family":doc["family"],
            "sourceNameOriginal":doc["nameOriginal"],"sourceUrl":doc.get("sourceUrl"),
            "sourceRegionEvidence":expected,"regionEvidenceMethod":method,
            "originalCandidateCount":doc["candidateComponentCount"],
            "allCandidatesPreserved":retained,
            "consistentRegionCandidateCount":consistent,
            "regionalReviewPriority":priority,
            "assessedCandidates":annotated,
            "sourceStillG0":True,"identitySameAsVerified":False})
    if len(documents)!=graph["counts"]["sourceDocumentCount"]:
        raise ValueError("National source archive lost documents")
    if strict and (len(ways)!=1243 or len(comps)!=664 or len(documents)!=382):
        raise ValueError("National G0 census mismatch")
    coverage={
        "sourceWays":len(ways),
        "sourceWaysAssignedISTATRegion":sum(bool(x) for x in ways.values()),
        "sourceWaysWithoutISTATRegion":sum(not x for x in ways.values()),
        "sourceWaysCrossingRegions":sum(len(x)>1 for x in ways.values()),
        "sourceComponents":len(comps),
        "sourceComponentsAssignedRegion":sum(bool(x["sourceRegionCodes"]) for x in comps.values()),
        "sourceComponentsCrossingRegions":sum(x["regionCrossing"] for x in comps.values()),
        "sourceDocuments":len(documents),
        "sourceDocumentsWithDeclaredRegion":sum(x["sourceRegionEvidence"] is not None for x in documents),
        "vieferrateDocuments":sum(x["family"]=="vieferrate_article" for x in documents),
        "vieferrateDocumentsWithSourceRegion":sum(x["family"]=="vieferrate_article"
                                                and x["sourceRegionEvidence"] is not None for x in documents),
        "assessedCandidateLinks":sum(len(x["assessedCandidates"]) for x in documents),
        "regionConsistentCandidateLinks":counts["administrative_region_consistent"],
        "regionDisjointCandidateLinks":counts["administrative_region_disjoint_review"],
        "regionUnknownCandidateLinks":counts["regional_evidence_unknown"],
        "documentsWithRegionConsistentCandidates":sum(
            x["consistentRegionCandidateCount"]>0 for x in documents),
        "vieferrateDocumentsWithRegionConsistentCandidates":sum(
            x["family"]=="vieferrate_article" and x["consistentRegionCandidateCount"]>0
            for x in documents),
        "ambiguousDocumentsWithSingleRegionConsistentCandidate":sum(
            x["regionalReviewPriority"]=="single_geographically_compatible_source_candidate_not_verified"
            for x in documents),
        "documentsWithOnlyRegionDisjointOrUnknownCandidates":sum(
            x["originalCandidateCount"]>0 and x["consistentRegionCandidateCount"]==0
            for x in documents),
        "newG1":0,"newG2":0,"verifiedSameAs":0}
    return {"schema":SCHEMA,"qualityGate":"G0",
        "isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "sourcePbfSha256":graph["sourcePbfSha256"],
        "istat2026":region_meta,
        "generatedAtUtc":datetime.now(timezone.utc).isoformat(),
        "counts":coverage,
        "sourcePhysicalComponentRegions":list(comps.values()),
        "documentCandidateRegionalReview":documents,
        "interpretation":[
            "Region assignment is spatial evidence from original OSM ways and ISTAT boundaries.",
            "A document category stating Veneto/Trentino etc. is broad regional provenance, not route geography.",
            "Region disjoint is a flagged name collision requiring review, not a deletion from sources.",
            "Cross-border components remain multi-region and are not forcibly assigned.",
            "A region-consistent name candidate is NOT same physical ferrata identity.",
            "No implied technical entry, continuous cable, routing, closure, G1/G2 or SEO."]}


def run(istat, topo_geojson, graph_path, out):
    polys,meta=load_istat_2026(istat)
    lines=json.loads(Path(topo_geojson).read_text())
    graph=json.loads(Path(graph_path).read_text())
    result=analyze(graph,lines,polys,meta)
    root=Path(out).resolve()
    if "public" in root.parts or "src" in root.parts:
        raise ValueError("Private geographic G0 review must not publish Atlas pages")
    root.mkdir(parents=True,exist_ok=True)
    (root/"region-crosswalk-g0.json").write_text(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    summary={k:result[k] for k in ("schema","qualityGate","isPublished","seoIndexable",
      "routingAllowed","sourcePbfSha256","istat2026","generatedAtUtc","counts","interpretation")}
    (root/"summary-g0.json").write_text(json.dumps(summary,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    import csv
    with (root/"region-document-review-queue-g0.csv").open("w",newline="",encoding="utf-8") as file:
        writer=csv.writer(file)
        writer.writerow(("documentSourceId","documentFamily","documentNameOriginal","documentUrl",
                         "documentExpectedRegion","regionalPriority","sourceComponentId",
                         "componentISTAT2026Regions","regionalAlignment","originalNameTriageRank",
                         "sameFerrataIdentityVerified"))
        for doc in result["documentCandidateRegionalReview"]:
            for row in doc["assessedCandidates"] or [None]:
                writer.writerow((doc["sourceId"],doc["family"],doc["sourceNameOriginal"],
                    doc["sourceUrl"],doc["sourceRegionEvidence"],doc["regionalReviewPriority"],
                    row["sourceComponentId"] if row else "",
                    ";".join(row["componentISTAT2026RegionCodes"]) if row else "",
                    row["regionalReviewAssessment"] if row else "",
                    row["originalNameRankForTriageOnly"] if row else "",
                    "FALSE"))
    return summary


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--istat-zip",type=Path,required=True)
    p.add_argument("--osm-geojson",type=Path,required=True)
    p.add_argument("--component-graph",type=Path,required=True)
    p.add_argument("--out",type=Path,default=Path("build/via-ferrata-g0/istat-region-source-review"))
    args=p.parse_args()
    print(json.dumps(run(args.istat_zip,args.osm_geojson,args.component_graph,args.out)["counts"],
                     ensure_ascii=False,sort_keys=True))
if __name__=="__main__":main()
