#!/usr/bin/env python3
"""Bounded VisitTrentino ferrata source-only discovery, NEVER SEO or route links.

Explicit seed list of independently found official route URLs. The 82-results
portal listing is dynamic, not a guaranteed downloadable list; this script
does not claim complete coverage or promote a route tour to physical ferrata.
The destination may call non-ferrata itineraries "Via ferrata"; G0 preserves
the distinction between a route page, a technical via and an equipped path.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
SEEDS=ROOT/"scripts/ferrata_trentino_source_seeds_v1.json"
OUT=ROOT/"build/via-ferrata-g0/trentino-official"
CHANNEL="TRENTINO_OFFICIAL_FERRATA_ROUTE_CANDIDATES_G0_V1"
SOURCE=re.compile(
    r"^https://www\.visittrentino\.info/it/guida/tour/"
    r"([a-z0-9-]+)_tour_([1-9][0-9]*)/?$"
)
MAX_SOURCES=60
MAX_HTML_BYTES=3_000_000


class VisibleText(HTMLParser):
    """Extract only visible text, not scripts, styles, or JSON-LD boilerplate."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden=0
        self.entries=[]
        self.title=[]
        self.head_title=False

    def handle_starttag(self, tag, attrs):
        if tag in ("script","style","noscript","svg"):
            self.hidden+=1
        if tag=="title":
            self.head_title=True

    def handle_endtag(self, tag):
        if tag in ("script","style","noscript","svg") and self.hidden:
            self.hidden-=1
        if tag=="title":
            self.head_title=False

    def handle_data(self, data):
        if self.hidden or not data.strip():
            return
        if self.head_title:
            self.title.append(data.strip())
        else:
            self.entries.append(data.strip())


def parse_source_html(url, source_html, fetched_at):
    match=SOURCE.fullmatch(url)
    if not match:
        raise ValueError("Reject non-official or non-tour source URL")
    if not isinstance(source_html, bytes) or len(source_html)>MAX_HTML_BYTES:
        raise ValueError("Missing/oversized source HTML")
    text=source_html.decode("utf-8",errors="replace")
    parser=VisibleText()
    parser.feed(text)
    plain=" ".join(parser.entries)
    document_title=unescape(" ".join(parser.title)).strip()
    h1=re.search(r"<h1\b[^>]*>(.*?)</h1>",text,re.I|re.S)
    heading=unescape(re.sub(r"<[^>]+>"," ",h1.group(1))).strip() if h1 else ""
    heading=re.sub(r"\s+"," ",heading)
    if not heading or len(heading)>220 or not document_title:
        raise ValueError("No auditable official heading/title")
    category=(
        "official_tour_category_via_ferrata"
        if re.search(r"(?:Via ferrata|Fixed rope route)\s*-\s*Trentino",document_title,re.I)
        else "category_not_confirmed"
    )
    low=heading.casefold()
    if "sentiero attrezzato" in low or "bolted trail" in low:
        triage="equipped_trail_not_verified_as_via_ferrata"
    elif ("palaronda" in low and ("tappa" in low or "stage" in low)) or re.search(r"\btappa\s*[0-9]+\b",low):
        triage="multi_ferrata_trekking_stage_not_single_via"
    elif ("ferrata" in low or "klettersteig" in low) and category=="official_tour_category_via_ferrata":
        triage="single_named_via_ferrata_candidate_g0"
    else:
        triage="ambiguous_route_category_review"
    # Tour metadata are merely source-reported and never physical cable metrics.
    measurements={}
    for key,label,unit in [
        ("distanceKm","Distanza","km"),("durationMin","Durata","h"),
        ("gainM","Salita","m"),("lossM","Discesa","m"),
        ("highestM","Punto più alto","m"),("lowestM","Punto più basso","m"),
    ]:
        pattern=(r"\b"+re.escape(label)+r"\s+"
                 +r"([0-9]+(?:[.,][0-9]{1,3})?)\s*"+unit+r"\b")
        value_match=re.search(pattern,plain,re.I)
        if value_match:
            reported=value_match.group(1)
            if key=="durationMin":
                # Source frequently displays "2:30 h", duration is not decimal hours.
                duration=re.search(r"\bDurata\s+([0-9]{1,2}):([0-5][0-9])\s*h\b",plain)
                value=int(duration.group(1))*60+int(duration.group(2)) if duration else None
            else:
                if unit=="km":
                    value=float(reported.replace(".","").replace(",",".")) if "," in reported else float(reported)
                else:
                    value=int(reported.replace(".","").replace(",",""))
            if value is not None:
                measurements[key]={"value":value,"unit":"min" if key=="durationMin" else unit,
                                   "sourceUrl":url,"method":"source_reported_whole_tour"}
    # Duration often requires a separate regex because of the colon.
    if "durationMin" not in measurements:
        m=re.search(r"\bDurata\s+([0-9]{1,2}):([0-5][0-9])\s*h\b",plain)
        if m:
            measurements["durationMin"]={"value":int(m.group(1))*60+int(m.group(2)),
                "unit":"min","sourceUrl":url,"method":"source_reported_whole_tour"}
    return {
        "sourceKey":"visittrentino:tour:"+match.group(2),
        "sourceTourId":match.group(2),
        "sourceUrl":url,
        "sourceHost":"www.visittrentino.info",
        "sourceTitle":heading,
        "documentTitle":document_title[:250],
        "sourceTourCategoryEvidence":category,
        "triage":triage,
        "qualityGate":"G0",
        "sourceHtmlSha256":hashlib.sha256(source_html).hexdigest(),
        "fetchedAt":fetched_at,
        "tourFacts":measurements,
        "verifiedIdentity":False,
        "verifiedSingleViaFerrata":False,
        "osmSameAsVerified":False,
        "technicalGeometryVerified":False,
        "publishedAsFerrata":False,
        "seoIndexable":False,
        "liveOpenStatusVerified":False,
        "sourcePageStatusIsNotAClosureFeed":True,
    }


def validate_seeds(doc):
    if doc.get("schemaVersion")!="1.0" or doc.get("scope")!="bounded_source_only_G0":
        raise ValueError("Invalid or promoted seed registry")
    sources=doc.get("sources",[])
    if not isinstance(sources,list) or not 1<=len(sources)<=MAX_SOURCES:
        raise ValueError("Bounded seed list required")
    seen=set()
    for row in sources:
        match=SOURCE.fullmatch(row.get("officialUrl",""))
        if not match or match.group(2)!=row.get("sourceTourId"):
            raise ValueError("Source URL not an exact official tour ID")
        if match.group(2) in seen:
            raise ValueError("Duplicate official source tour ID in seeds")
        seen.add(match.group(2))
    return sources


def fetch_html(url,timeout=10):
    if not SOURCE.fullmatch(url):
        raise ValueError("Unexpected host/path")
    request=Request(url,headers={
        "User-Agent":"CimaBeccoSourceAudit/1.0 (+https://www.cimabecco.it/fonti-e-crediti/)",
        "Accept":"text/html",
        "Accept-Language":"it-IT,it;q=0.9",
    })
    with urlopen(request,timeout=timeout) as resp:
        dest=resp.geturl()
        if urlparse(dest).hostname!="www.visittrentino.info":
            raise ValueError("Unexpected cross-host redirect")
        ctype=resp.headers.get("Content-Type","").lower()
        if "text/html" not in ctype:
            raise ValueError("Unexpected MIME, not HTML")
        html=resp.read(MAX_HTML_BYTES+1)
        if not html or len(html)>MAX_HTML_BYTES:
            raise ValueError("Source empty or too large")
        return html


def census(doc,fetcher=fetch_html,delay_seconds=0):
    sources=validate_seeds(doc)
    parsed,errors=[],[]
    captured=datetime.now(timezone.utc).isoformat(timespec="seconds")
    for index,item in enumerate(sources):
        url=item["officialUrl"]
        try:
            record=parse_source_html(url,fetcher(url),captured)
            parsed.append(record)
        except (HTTPError,URLError,OSError,ValueError,UnicodeError) as exc:
            errors.append({"sourceTourId":item["sourceTourId"],"sourceUrl":url,
                           "errorType":type(exc).__name__,"message":str(exc)[:160]})
        if delay_seconds and index+1<len(sources):
            time.sleep(delay_seconds)
    review=[]
    normalized={}
    for rec in parsed:
        title=re.sub(r"\([^)]*\)","",rec["sourceTitle"]).casefold()
        title=re.sub(r"\b(?:da|from)\s+(?:ledro|riva del garda)\b","",title)
        title=re.sub(r"\s+"," ",title).strip(" -")
        normalized.setdefault(title,[]).append(rec["sourceTourId"])
    for title,ids in sorted(normalized.items()):
        if len(ids)>1:
            review.append({"normalizedSourceTitle":title,"sourceTourIds":sorted(ids),
                           "samePhysicalFerrataVerified":False})
    by_grade={}
    for x in parsed:
        by_grade[x["triage"]]=by_grade.get(x["triage"],0)+1
    # Candidate G0 records are source-document identities, NOT unique ferratas.
    return {
        "schemaVersion":"1.0","releaseChannel":CHANNEL,"generatedAt":captured,
        "source":"VisitTrentino official tourism route pages",
        "published":False,"seoIndexable":False,
        "physicalFerrataIdentitiesAdded":0,
        "g1Promotions":0,"g2Promotions":0,
        "metricsScope":"whole_official_tour_only",
        "counts":{"seededSourceUrls":len(sources),"retrievedSourceDocuments":len(parsed),
                  "fetchErrors":len(errors),"reviewOnlyNamedRouteDocuments":by_grade},
        "sourceDocumentCandidates":sorted(parsed,key=lambda x:x["sourceTourId"]),
        "possibleDuplicateRoutePageNames":review,
        "fetchFailures":errors,
    }


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--seed-file",type=Path,default=SEEDS)
    parser.add_argument("--out",type=Path,default=OUT)
    parser.add_argument("--min-retrieved",type=int,default=1)
    parser.add_argument("--delay",type=float,default=.7)
    args=parser.parse_args()
    target=args.out.resolve()
    if not target.is_relative_to((ROOT/"build").resolve()):
        raise ValueError("Source-only staging may write only beneath build/")
    doc=json.loads(args.seed_file.read_text(encoding="utf-8"))
    result=census(doc,delay_seconds=args.delay)
    args.out.mkdir(parents=True,exist_ok=True)
    (args.out/"trentino-source-candidates-g0-v1.json").write_text(
        json.dumps(result,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(result["counts"],sort_keys=True,ensure_ascii=False))
    if result["counts"]["retrievedSourceDocuments"] < args.min_retrieved:
        raise SystemExit("Insufficient actual official source documents for G0 pilot")


if __name__=="__main__":
    try:main()
    except (OSError,ValueError,TypeError) as exc:sys.exit(str(exc))
