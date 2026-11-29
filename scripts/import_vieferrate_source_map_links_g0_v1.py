#!/usr/bin/env python3
"""VieFerrate article-linked maps, a distinct spatial evidence from OSM.

Extract only source-authored Google Maps hrefs and any Google Maps *place-pin*
coordinates, not an invented ferrata entrance or GeoJSON route. All 249 stable
source IDs accounted for; 0 automatic sameAs. No narrative/media replication.
"""
from __future__ import annotations
import argparse
from collections import Counter
from datetime import datetime,timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError,URLError
from urllib.parse import unquote,urlsplit

from import_vieferrate_historical_source_g0_v1 import approved_url,retrieve

INDEX=Path("public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
OUT=Path("build/via-ferrata-g0/vieferrate-source-linked-map-refs-g0-v1.json")
CHANNEL="FERRATA_VIEFERRATE_SOURCE_LINKED_GOOGLE_MAP_REFERENCE_G0_V1"
HOSTS={"www.google.it","google.it","www.google.com","google.com",
       "maps.google.it","maps.google.com"}
PAIR_BANG=re.compile(
    r"!3d([34]\d(?:\.\d{4,9}))!4d((?:[5-9]|1\d)(?:\.\d{4,9}))",re.I)
PAIR_Q=re.compile(
    r"(?:[?&](?:q|query|ll)=)([34]\d\.\d{4,9})%2C((?:[5-9]|1\d)\.\d{4,9})",re.I)
VIEWPORT=re.compile(r"/@([34]\d\.\d{4,9}),((?:[5-9]|1\d)\.\d{4,9})",re.I)


def safe_map_href(href):
    if not isinstance(href,str) or len(href)>2600:
        return None
    parts=urlsplit(href)
    if (parts.scheme!="https" or parts.hostname not in HOSTS
        or parts.username is not None or parts.password is not None
        or not parts.path.startswith("/maps/")):
        return None
    return href


def point(href):
    href=safe_map_href(href)
    if not href:return None,None
    decoded=unquote(href)
    # Only a declared Place pin or explicit map search coordinates count as
    # a position attached to the source map link. '/@...' alone is camera,
    # not the pin: retain it separately but DO NOT assign it to the route.
    match=PAIR_BANG.search(decoded)
    evidence="source_google_maps_place_pin" if match else None
    if not match:
        match=PAIR_Q.search(href)
        evidence="source_google_maps_explicit_query" if match else None
    if not match:
        return None, "viewport_only" if VIEWPORT.search(decoded) else "link_without_decodable_point"
    lat,lng=map(float,match.groups())
    if not (35<=lat<=49 and 5<=lng<=20):
        return None,"untrusted_map_point_outside_italy"
    return {
        "lat":round(lat,8),"lng":round(lng,8),
        "role":"source_external_map_reference_unclassified_not_attacco_or_parcheggio",
        "sourceEvidence":evidence,
        "physicalFerrataIdentityVerified":False,
        "technicalEntryExitVerified":False,
        "routingAllowed":False,
    },evidence


class MapsHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current=None
        self.skip=0
        self.comments=False
        self.links=[]

    def handle_starttag(self,tag,attrs):
        props=dict(attrs)
        desc=" ".join((props.get("id") or "", props.get("class") or ""))
        if re.search(r"(?:^|[\s_-])(?:jcomments|comment-list|comments-list|comment-form)(?:$|[\s_-])",
                     desc,re.I):
            self.comments=True
        if tag in ("script","style","noscript"):
            self.skip+=1
            return
        if self.skip or self.comments:
            return
        if tag=="a" and self.current is None:
            url=safe_map_href(props.get("href"))
            if url:
                self.current={"href":url,"label":[]}
        if tag=="img" and self.current:
            self.current["label"].append(props.get("alt") or "")

    def handle_data(self,data):
        if self.current and not self.skip and not self.comments:
            self.current["label"].append(data)

    def handle_endtag(self,tag):
        if tag in ("script","style","noscript") and self.skip:
            self.skip-=1
            return
        if self.skip or self.comments:
            return
        if tag=="a" and self.current is not None:
            label=" ".join(" ".join(self.current["label"]).split()).lower()
            # A user-rating map link is not always a route map; ignore it.
            if (re.search(r"\b(?:google[. ]?maps|mappa|mappe|maps)\b",label)
                and not re.search(r"\b(?:valutazione|recensione|votazione|comment)\w*\b",label)):
                self.links.append({"url":self.current["href"],
                                   "linkLabelClass":"source_declared_google_map_link"})
            self.current=None


def parse_detail(html):
    parser=MapsHTML()
    parser.feed(html)
    urls=[]
    for record in parser.links:
        if record["url"] not in urls:urls.append(record["url"])
    rows=[]
    distinct=[]
    for href in urls[:12]:
        coordinate,method=point(href)
        if coordinate is not None:
            pt=[coordinate["lat"],coordinate["lng"]]
            if pt not in distinct:distinct.append(pt)
        rows.append({"sourceMapUrl":href,
                     "sourceMapCoordinate":coordinate,
                     "sourceMapCoordinateStatus":method,
                     "samePhysicalFerrataVerified":False,
                     "sourceMapRoleVerified":False})
    return {"sourceMapLinkCount":len(urls),
            "sourceMapLinks":rows,
            "sourceMapLinksOmittedAfterLimit":max(0,len(urls)-len(rows)),
            "distinctSourceMapPins":len(distinct),
            "soleSourceMapPointForReview":(
                {"lat":distinct[0][0],"lng":distinct[0][1],
                 "role":"unclassified_source_linked_map_point_not_technical_entry",
                 "sameAsOSMVerified":False,"routingAllowed":False}
                if len(distinct)==1 and len(urls)<=12 else None),
            "publishedFerrataCoordinate":None}


def build(original,source_html,unavailable,captured_at):
    if original.get("releaseChannel")!="FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1":
        raise ValueError("Incorrect VieFerrate frozen original source")
    old=original.get("records",[])
    if len(old)!=249 or len({r["sourceId"] for r in old})!=249:
        raise ValueError("Original complete index required")
    expected={r["sourceUrl"] for r in old}
    if set(source_html)&set(unavailable) or set(source_html)|set(unavailable)!=expected:
        raise ValueError("All indexed URLs must be accounted for")
    rows=[]
    counts=Counter()
    for record in old:
        url=approved_url(record["sourceUrl"])
        ref=parse_detail(source_html[url]) if url in source_html else None
        rows.append({
            "sourceId":record["sourceId"],"sourceUrl":url,
            "sourceNameOriginal":record["sourceNameOriginal"],
            "sourceGroupOriginal":record.get("sourceGroupOriginal"),
            "sourceDetailStatus":"parsed" if ref else "source_unavailable",
            "sourceDetailErrorClass":unavailable.get(url),
            "mapEvidence":ref,
            "qualityGate":"G0","isPublished":False,"seoIndexable":False,
            "sameAsOSMVerified":False,"routingAllowed":False,
            "physicalFerrataGeolocationVerified":False})
        counts["sourceDocuments"]+=1
        if ref is None:
            counts["sourceDetailsUnavailable"]+=1
        else:
            counts["sourceDetailsParsed"]+=1
            counts["withGoogleMapLinks"]+=ref["sourceMapLinkCount"]>0
            counts["withSingleSourceMapPin"]+=ref["soleSourceMapPointForReview"] is not None
            counts["withMultipleMapPins"]+=ref["distinctSourceMapPins"]>1
            counts["withMapLinksButNoPin"]+=ref["sourceMapLinkCount"]>0 and ref["distinctSourceMapPins"]==0
            counts["totalSourceMapLinks"]+=ref["sourceMapLinkCount"]
    return {
        "releaseChannel":CHANNEL,"schemaVersion":"1.0",
        "sourceCheckedAtUtc":captured_at,"qualityGate":"G0",
        "isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "newG1":0,"newG2":0,
        "sourceAttribution":"VieFerrate.it, original authors; source map links only",
        "licenceVariant":"unknown_do_not_republish_source_maps_or_narrative",
        "counts":dict(sorted(counts.items())),"records":rows,
        "interpretation":[
            "A source Google Maps link is a documentary geographic reference, not verified route geometry.",
            "A Google Maps pin may be parking, a viewpoint or the access area; never infer technical entrance.",
            "Viewport-only URL centre never becomes a route coordinate.",
            "Map link originating from VieFerrate must not be confused with OSM-derived way position.",
            "No article text, user comments, photos, Google tiles or GPX copied.",
            "No G1/G2, SEO, routing, safety or sameAs physical ferrata verification.",
        ],
    }


def fetch_all(original,delay):
    fetched={}
    failed={}
    for i,record in enumerate(original["records"]):
        url=approved_url(record["sourceUrl"])
        try:
            fetched[url]=retrieve(url)
        except (HTTPError,URLError,TimeoutError,ValueError,OSError) as exc:
            failed[url]=type(exc).__name__
        if i<len(original["records"])-1:time.sleep(delay)
    return fetched,failed


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-index",type=Path,default=INDEX)
    p.add_argument("--out",type=Path,default=OUT)
    p.add_argument("--delay",type=float,default=.45)
    a=p.parse_args()
    if not .35<=a.delay<=4:raise SystemExit("Polite request pacing is mandatory")
    repo=Path(__file__).resolve().parents[1]
    out=a.out.resolve()
    if not out.is_relative_to((repo/"build").resolve()):
        raise SystemExit("Original source map audit only under build/")
    frozen=json.loads(a.source_index.read_text(encoding="utf-8"))
    if len(frozen.get("records",[]))!=249:raise SystemExit("National source index incomplete")
    html,unavailable=fetch_all(frozen,a.delay)
    result=build(frozen,html,unavailable,datetime.now(timezone.utc).isoformat())
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True)+"\n")
    print(json.dumps(result["counts"],sort_keys=True,ensure_ascii=False))
    if result["counts"]["sourceDetailsParsed"]<220:
        raise SystemExit("Insufficient source coverage, retain G0 artifact only")


if __name__=="__main__":
    main()
