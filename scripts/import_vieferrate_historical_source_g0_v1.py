#!/usr/bin/env python3
"""Whole-index historical source-fact importer for VieFerrate.it (G0 only).

Three linked relation index pages are one source family. Read the full set,
preserve historic URLs, region/group and source-only headings/facts, without
copying narrative, images, comments, user data or operational safety claims.
Bibbia §§12,30–31. Reused G0 identity rules; does NOT create unique ferratas.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.parse import urljoin, urlsplit
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, HTTPRedirectHandler

HOST="www.vieferrate.it"
ROOT="https://"+HOST
INDEXES=("/relazioni.html","/relazioni-2.html","/relazioni-3.html")
SOURCE_ID=re.compile(r"/pag-relazioni/[a-z0-9-]+/(?:[a-z0-9-]+/)?(?:[0-9]+-[a-z0-9-]+|[a-z0-9-]+)\.html$",re.I)
CHANNEL="FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1"
MAX_HTML=2_500_000
MAX_LINKS=650
SECTIONS=("CARATTERISTICHE","PERCORSO STRADALE","AVVICINAMENTO","LA FERRATA",
          "DISCESA","CONSIDERAZIONI","RITORNO","ACCESSO")
LABELS=("Facile","Media","Medio","Difficile","Molto difficile","Estremamente difficile")


def clean(value):
    return " ".join(value.split())


def approved_url(url):
    parts=urlsplit(url)
    if parts.scheme!="https" or parts.netloc not in (HOST,"vieferrate.it") or parts.username or parts.password or parts.query or parts.fragment:
        raise ValueError("Source URL outside approved public host")
    if not parts.path.startswith(("/relazioni","/pag-relazioni/")):
        raise ValueError("Non-source page URL")
    return ROOT+parts.path


def canonical(href,base):
    if not href or href.startswith(("#","javascript:","mailto:")):
        return None
    absolute=urljoin(base,href)
    try:return approved_url(absolute)
    except ValueError:return None


class IndexParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.h4=0
        self.h5=0
        self.anchor=None
        self.group=None
        self.group_text=[]
        self.entries=[]
        self.seen=set()

    def handle_starttag(self,tag,attrs):
        props=dict(attrs)
        if tag=="h4":
            self.h4+=1
            self.group_text=[]
        if tag=="h5":self.h5+=1
        if tag=="a" and self.h5 and self.anchor is None:
            self.anchor={"href":props.get("href"),"text":[],"group":self.group}

    def handle_data(self,data):
        if self.h4:self.group_text.append(data)
        if self.anchor is not None:self.anchor["text"].append(data)

    def handle_endtag(self,tag):
        if tag=="a" and self.anchor is not None:
            value=clean(" ".join(self.anchor["text"]))
            self.entries.append({"href":self.anchor["href"],"nameOriginal":value,
                                 "sourceGroupOriginal":self.anchor["group"]})
            self.anchor=None
        if tag=="h4" and self.h4:
            val=clean(" ".join(self.group_text))
            if val:self.group=val[:160]
            self.h4-=1
        if tag=="h5" and self.h5:self.h5-=1


class DetailParser(HTMLParser):
    """We retain headings and a bounded 'Caratteristiche' snippet ONLY in memory."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heading_level=0
        self.heading_buffer=[]
        self.headings=[]
        self.characteristics=False
        self.characteristics_parts=[]
        self.skip=0
        self.started_main=False
        self.body_text_len=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript"):
            self.skip+=1
        if tag in ("h1","h2","h3","h4","h5","h6"):
            self.heading_level+=1
            self.heading_buffer=[]
    def handle_data(self,data):
        if self.skip:return
        if self.heading_level:self.heading_buffer.append(data)
        if self.characteristics and len(" ".join(self.characteristics_parts))<1200:
            self.characteristics_parts.append(data)
        self.body_text_len+=len(data)
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript") and self.skip:
            self.skip-=1
        if tag in ("h1","h2","h3","h4","h5","h6") and self.heading_level:
            name=clean(" ".join(self.heading_buffer))
            if name:
                self.headings.append(name[:200])
                norm=name.upper()
                if self.characteristics and norm!="CARATTERISTICHE":
                    self.characteristics=False
                if norm=="CARATTERISTICHE":
                    self.characteristics=True
            self.heading_level-=1


def source_id(url):
    """URL is permanent key, never infer from a display name."""
    return "vieferrate:article:"+sha256(url.encode()).hexdigest()[:20]


def parse_index(html,base):
    parser=IndexParser()
    parser.feed(html)
    records=[]
    ids=set()
    for row in parser.entries:
        url=canonical(row["href"],base)
        if not url or not SOURCE_ID.fullmatch(urlsplit(url).path):
            continue
        if url in ids:continue
        ids.add(url)
        name=row["nameOriginal"]
        if not name:continue
        records.append({
            "sourceId":source_id(url),"sourceUrl":url,
            "sourceNameOriginal":name,
            "sourceGroupOriginal":row["sourceGroupOriginal"],
            "sourceIndexUrl":base,
        })
    return records


def parse_detail(html):
    parser=DetailParser()
    parser.feed(html)
    headings=parser.headings
    source_sections=[]
    for h in headings:
        for section in SECTIONS:
            if h.upper()==section:
                if section not in source_sections:source_sections.append(section)
                break
    snippet=clean(" ".join(parser.characteristics_parts))[:900]
    difficulty=[]
    for label in LABELS:
        if re.search(r"(?<!\w)"+re.escape(label)+r"(?!\w)",snippet,re.I):
            difficulty.append(label)
    # A label under characteristics only indicates how this historical
    # article described the itinerary; it is NOT a technical A-F/OSM scale.
    return {
        "sourceSectionsPresent":source_sections,
        "historicalDifficultyWordsInCharacteristics":difficulty,
        "contentHeadingCount":len(headings),
        "sourceTextCharactersExamined":parser.body_text_len,
        "hasApproachNarrative":bool("AVVICINAMENTO" in source_sections),
        "hasFerrataNarrative":bool("LA FERRATA" in source_sections),
        "hasDescentNarrative":bool("DISCESA" in source_sections),
    }


def build(index_html,details,*,captured_at,blocked=None):
    """All index IDs must be accounted for, including unavailable details."""
    blocked=blocked or {}
    if set(details) & set(blocked):
        raise ValueError("Same source cannot be both fetched and unavailable")
    all_rows={}
    for relative in INDEXES:
        page=ROOT+relative
        if page not in index_html:raise ValueError("Missing index: "+page)
        found=parse_index(index_html[page],page)
        if not found:raise ValueError("Empty index: "+page)
        for row in found:
            x=all_rows.setdefault(row["sourceUrl"],row)
            if x["sourceId"]!=row["sourceId"]:
                raise ValueError("Source collision")
    if not 40 <= len(all_rows) <= MAX_LINKS:
        raise ValueError("Unexpected number of full-index source documents")
    if (not set(details).issubset(all_rows) or not set(blocked).issubset(all_rows)
        or len(details)+len(blocked)!=len(all_rows)):
        raise ValueError("Incomplete or foreign details census")
    records=[]
    for url,row in sorted(all_rows.items()):
        if url not in details and url not in blocked:
            raise ValueError("Incomplete details census: "+url)
        d=parse_detail(details[url]) if url in details else {
            "sourceSectionsPresent":[],"historicalDifficultyWordsInCharacteristics":[],
            "contentHeadingCount":0,"sourceTextCharactersExamined":0,
            "hasApproachNarrative":False,"hasFerrataNarrative":False,
            "hasDescentNarrative":False,
        }
        records.append({
            **row,**d,"sourceCheckedAt":captured_at,
            "sourceArticleDetailStatus":("validated_same_page" if url in details else "unavailable_source_detail"),
            "sourceArticleDetailErrorType":blocked.get(url),
            "qualityGate":"G0","kind":"historical_ferrata_or_equipped_trail_article",
            "currentOperationalStatus":None,"technicalEntryExitVerified":False,
            "sourcePositionVerified":False,"sameAsOSMVerified":False,
            "sourceCategoryNotCurrentLegalStatus":True,
            "geo":None,"routingAllowed":False,
            "seoIndexable":False,"isPublished":False,
        })
    stats=Counter(section for row in records for section in row["sourceSectionsPresent"])
    return {
        "schemaVersion":"1.0","releaseChannel":CHANNEL,
        "qualityGate":"G0","isPublished":False,"seoIndexable":False,
        "routingAllowed":False,"dataRights":"Source names, URLs and observed facts only; no articles, comments, GPX or images copied; licence variant not asserted",
        "sourceUrl":ROOT+"/relazioni.html",
        "sourceIndexPages":list(map(lambda p:ROOT+p,INDEXES)),
        "sourceCheckedAt":captured_at,
        "counts":{"indexPagesFetched":3,"sourceArticlesParsed":len(records),
                  "detailsValidated":len(details),
                  "detailsUnavailable":len(blocked),
                  "withApproachNarrative":stats["AVVICINAMENTO"],
                  "withFerrataNarrative":stats["LA FERRATA"],
                  "withDescentNarrative":stats["DISCESA"],
                  "G1Promoted":0,"G2Promoted":0},
        "records":records,
    }


class BoundedRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        try:
            approved_url(newurl)
        except ValueError:
            raise ValueError("External or non-source redirect denied") from None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def retrieve(url):
    url=approved_url(url)
    req=Request(url,headers={
        "User-Agent":"CimaBecco-HistoricFerrataSource/1.0 (https://www.cimabecco.it)",
        "Accept":"text/html",
    })
    with build_opener(BoundedRedirect()).open(req,timeout=35) as resp:
        if resp.status!=200 or approved_url(resp.geturl())!=url:
            raise ValueError("Unexpected source HTTP response or redirect")
        data=resp.read(MAX_HTML+1)
        if not 300<=len(data)<=MAX_HTML:
            raise ValueError("Empty or oversized HTML response")
        return data.decode("utf-8","replace")


def fetch_all(delay=0.35):
    # A bounded, polite batch: no hidden search/API endpoint enumeration.
    index={}
    for suffix in INDEXES:
        url=ROOT+suffix
        index[url]=retrieve(url)
        time.sleep(delay)
    all_urls=set()
    for page,html in index.items():
        for row in parse_index(html,page):
            all_urls.add(row["sourceUrl"])
    if not 40 <= len(all_urls) <= MAX_LINKS:
        raise ValueError("Unexpected index breadth, do not attempt empty scrape")
    details,blocked={},{}
    for ix,url in enumerate(sorted(all_urls),1):
        try:
            details[url]=retrieve(url)
        except (HTTPError,URLError,ValueError,TimeoutError,OSError) as exc:
            # Preserve all source ID/URL pairs from the verified index; a legacy
            # redirect or 404 must not erase the rest of the nationwide census.
            # No external redirect is followed and no URL/error text is logged.
            blocked[url]=type(exc).__name__
        if ix!=len(all_urls):time.sleep(delay)
    return index,details,blocked


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out",type=Path,default=Path("build/via-ferrata-g0/vieferrate-all-historical-source.json"))
    p.add_argument("--delay",type=float,default=0.35)
    args=p.parse_args()
    if not 0.2<=args.delay<=5:
        raise SystemExit("Respect source request pacing")
    out=args.out.resolve()
    repo=Path(__file__).resolve().parents[1]
    if not out.is_relative_to((repo/"build").resolve()):
        raise SystemExit("Raw historic-source review may write only under build/")
    index,details,blocked=fetch_all(args.delay)
    doc=build(index,details,blocked=blocked,
              captured_at=datetime.now(timezone.utc).isoformat())
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(doc,ensure_ascii=False,sort_keys=True,indent=2)+"\n",
                   encoding="utf-8")
    print(json.dumps(doc["counts"],sort_keys=True))


if __name__=="__main__":
    main()
