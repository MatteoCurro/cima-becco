#!/usr/bin/env python3
"""Stage 30 source-linked map Place points G0, never ferrata technical entrances.

Source VieFerrate article link pin, role UNCLASSIFIED. Not GPS tracks, official
ferrata locations, parking, Google map tiles or rights to copy original articles.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path

CHANNEL="FERRATA_VIEFERRATE_SOURCE_LINKED_GOOGLE_MAP_REFERENCE_G0_V1"
ARTICLE="FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1"
OUT="public/data/atlas/ferrata-vieferrate-30-source-reference-points-g0-v1.geojson"


def build(source,old):
    if (source.get("releaseChannel")!=CHANNEL or source.get("qualityGate")!="G0"
        or source.get("isPublished") is not False or source.get("newG1")!=0 or source.get("newG2")!=0
        or old.get("releaseChannel")!=ARTICLE or old.get("isPublished") is not False):
        raise ValueError("Incomplete or publishable source reference dataset")
    rows=source.get("records",[])
    baseline=old.get("records",[])
    if len(rows)!=249 or len(baseline)!=249:
        raise ValueError("Requires complete 249 documentary source identities")
    originals={x["sourceId"]:x for x in baseline}
    if len(originals)!=249 or len({r["sourceId"] for r in rows})!=249:
        raise ValueError("Duplicate source document identity")
    feats=[]
    doc_counts=Counter()
    for r in rows:
        sid=r["sourceId"]
        original=originals.get(sid)
        if original is None or original["sourceUrl"]!=r["sourceUrl"] or \
           original["sourceNameOriginal"]!=r["sourceNameOriginal"]:
            raise ValueError("Original identity mismatch")
        if r["qualityGate"]!="G0" or r["sameAsOSMVerified"] is not False or \
           r["physicalFerrataGeolocationVerified"] is not False or r["routingAllowed"] is not False:
            raise ValueError("Unverified source geolocation promoted")
        doc_counts["sourceDocumentsPreserved"]+=1
        evidence=r.get("mapEvidence")
        pin=evidence.get("soleSourceMapPointForReview") if evidence else None
        if pin is None:continue
        if (pin.get("role")!="unclassified_source_linked_map_point_not_technical_entry"
            or pin.get("sameAsOSMVerified") is not False or pin.get("routingAllowed") is not False):
            raise ValueError("Unverified author point cannot be a technical entry")
        links=evidence.get("sourceMapLinks") or []
        direct=[x for x in links if x.get("sourceMapCoordinate") is not None]
        if len(direct)!=1:
            raise ValueError("Published source point lacks exactly one direct map pin")
        link=direct[0]["sourceMapUrl"]
        if not link.startswith(("https://www.google.it/maps/","https://www.google.com/maps/",
                                "https://maps.google.it/maps/","https://maps.google.com/maps/")):
            raise ValueError("Invalid approved source-linked map URL")
        lat,lng=pin.get("lat"),pin.get("lng")
        if type(lat) not in (float,int) or type(lng) not in (float,int) or not 35<=lat<=49 or not 5<=lng<=20:
            raise ValueError("Invalid source Place coordinate")
        if [lat,lng]!=[direct[0]["sourceMapCoordinate"]["lat"],direct[0]["sourceMapCoordinate"]["lng"]]:
            raise ValueError("Inconsistent original source-linked map point")
        feats.append({"type":"Feature","id":sid,
            "geometry":{"type":"Point","coordinates":[lng,lat]},
            "properties":{
                "sourceId":sid,"sourceNameOriginal":r["sourceNameOriginal"],
                "sourceOriginalArticleUrl":r["sourceUrl"],
                "sourceGoogleMapsReferenceUrl":link,
                "geoRole":"author_map_point_unclassified_NOT_technical_entry_or_parking",
                "qualityGate":"G0","sourceOnly":True,
                "samePhysicalFerrataVerified":False,"routingAllowed":False,
            }})
        doc_counts["sourceDocumentsWithUnclassifiedMapPoint"]+=1
    if len(feats)!=30 or doc_counts["sourceDocumentsWithUnclassifiedMapPoint"]!=30:
        raise ValueError("National source-linked 30-place baseline changed")
    return {
      "type":"FeatureCollection",
      "name":"VieFerrate historical author map references - G0, NOT ferrata entrances",
      "sourceDocumentCount":249,
      "qualityGate":"G0","routingAllowed":False,
      "sourceAttribution":"VieFerrate.it original authors; map-link source URL, no Google map imagery",
      "sourceLicenceVariant":"Creative Commons declared generically, exact version unresolved",
      "features":sorted(feats,key=lambda x:x["id"]),
    }


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-links",type=Path,required=True)
    p.add_argument("--original-index",type=Path,
                   default=Path("public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json"))
    p.add_argument("--out",type=Path,default=Path(OUT))
    a=p.parse_args()
    root=Path(__file__).resolve().parents[1]
    dst=a.out.resolve()
    if dst!=(root/OUT).resolve():
        raise SystemExit("May only stage approved G0 source reference GeoJSON asset")
    data=build(json.loads(a.source_links.read_text()),
               json.loads(a.original_index.read_text()))
    dst.parent.mkdir(parents=True,exist_ok=True)
    dst.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n")
    print("VIEFERRATE_AUTHORED_SOURCE_MAP_REFERENCE_POINTS_G0",len(data["features"]))


if __name__=="__main__":
    main()
