#!/usr/bin/env python3
"""Import the independently published 35 VisitTrentino Sentiero della Pace tour cards.

The 35-day VisitTrentino edition currently links 34 individual tour cards.\nIt contains splits and sometimes deviates from the
historical trail. Source identity is confirmed per group and individual URL.
We do not infer the walk between neighboring stages, or assign third-party
tracks by geographic proximity. Only an original explicitly linked public
GPX is eligible for the shared GPX checksum/geometry validator.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import parse_html, clean, verified_url

REGISTRY=Path(__file__).resolve().parent/"trekking_sentiero_pace_source_groups_v1.json"
APT_GPXS=Path(__file__).resolve().parent/"trekking_sentiero_pace_external_gpx_v1.json"
TOUR_PATH=re.compile(r"^/it/guida/(?:tour|attivita-outdoor/escursioni-a-tappe)/[^/]*_tour_\d+/?$",re.I)
DETAIL_METRICS=("reportedDistanceKm","reportedDurationMinutes",
                "reportedGainM","reportedLossM")
SOURCE_ID="sentiero-della-pace-trentino"

def normalize(text):
    raw=unicodedata.normalize("NFKD",str(text or "")).casefold()
    raw="".join(c for c in raw if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+"," ",raw).strip()

def core(text):
    stop={"da","dal","dalla","dall","a","al","alla","allo","alle","all",
          "di","dei","delle","del","della","il","la","le","lo","rifugio","rife","passo"}
    return [x for x in normalize(text).split() if x not in stop]

def split_endpoints(title):
    """Treat editorial title as source, never assume it is a full route."""
    raw=clean(title).replace("\u00a0"," ")
    # Apostrophized Italian articles are attached to the toponym in official
    # headings ("Dall'albergo", "all'Albergo"), unlike "Dal Rifugio".
    raw=re.sub(r"\b(Dall|all)['’](?=\S)",r"\1' ",raw,flags=re.I)
    m=re.fullmatch(r"Da(?:l|lla|llo|ll'|i|gli)?\s+(.+?)\s+a(?:l|lla|llo|lle|ll'|i)?\s+(.+)",raw,re.I)
    if not m: return None,None
    start,end=clean(m.group(1)),clean(m.group(2))
    if not (2<len(start)<120 and 2<len(end)<120):
        return None,None
    return start,end

def tour_url(base,href):
    try:url=verified_url(base,href)
    except ValueError:return None
    p=urlparse(url)
    if p.hostname not in ("visittrentino.info","www.visittrentino.info") or not TOUR_PATH.fullmatch(p.path):
        return None
    return url

def _previous_stage_title(tokens,position):
    # The card exposes a stage heading, its route title, then a
    # 'scopri il percorso' link. Other links within the narrative must
    # not be counted as numbered source cards.
    nearest=[]
    for typ,label,_ in tokens[max(0,position-8):position]:
        if typ!="text":continue
        if re.match(r"^Da(?:l|lla|llo|ll'|i|gli)?\s+",clean(label),re.I):
            nearest.append(clean(label))
    return nearest[-1] if nearest else None

def parse_area_page(raw,group):
    tokens=parse_html(raw)
    candidates=[]
    for pos,(typ,label,href) in enumerate(tokens):
        if typ!="link":continue
        url=tour_url(group["sourceUrl"],href)
        if not url:continue
        if group["groupId"]=="1+2":
            if re.match(r"^Da(?:l|lla|llo|ll'|i|gli)?\s+",label,re.I):
                candidates.append((clean(label),url))
        elif re.fullmatch(r"scopri\s+il\s+percorso",clean(label),re.I):
            title=_previous_stage_title(tokens,pos)
            if not title:
                raise ValueError("VisitTrentino stage card has no independently named title")
            candidates.append((title,url))
    if len(candidates)!=group["expectedCardLinks"]:
        raise ValueError(f"VisitTrentino group {group['groupId']} expected "
                         f"{group['expectedCardLinks']} tour cards but found {len(candidates)}")
    urls=[x[1] for x in candidates]
    if len(set(urls))!=len(urls):
        raise ValueError("VisitTrentino group contains duplicate or ambiguous source cards")
    return candidates

class Headings(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active=None;self.buf=[];self.out=[]
    def handle_starttag(self,tag,attrs):
        if tag=="h1" and self.active is None:
            self.active=tag;self.buf=[]
    def handle_data(self,value):
        if self.active:self.buf.append(value)
    def handle_endtag(self,tag):
        if tag==self.active:
            self.out.append(clean(" ".join(self.buf)))
            self.active=None;self.buf=[]

def parse_distance(raw):
    m=re.search(r"(\d+(?:[,.]\d+)?)\s*km\b",raw,re.I)
    if not m:return None
    value=float(m.group(1).replace(",","."))
    return value if .2<=value<=120 else None

def parse_duration(raw):
    m=re.search(r"\b(\d{1,2}):([0-5]\d)\s*h\b",raw,re.I)
    if not m:return None
    mins=int(m.group(1))*60+int(m.group(2))
    return mins if 10<=mins<=1800 else None

def parse_elevation(raw):
    m=re.search(r"(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*m\b",raw,re.I)
    if not m:return None
    value=int(m.group(1).replace(".",""))
    return value if 0<=value<=7000 else None

def _metric_label(text,label,parser):
    # First technical summary only; never read unrelated nearby hikes,
    # generic introductory paragraphs, or second-page teaser numbers.
    m=re.search(r"\b"+re.escape(label)+r"\s+(.{1,28}?)"
                r"(?=\s+(?:Distanza|Durata|Salita|Discesa|Punto più alto|Punto più basso|"
                r"Dettagli|Sintesi|Stato|Top|Responsabile)\b|$)",text,re.I)
    return parser(m.group(1)) if m else None

def validate_public_outdooractive_gpx(row,url):
    """Original GPX href must appear in provider HTML or independently
    audited APT 'Download GPX' slot; its ID must equal this source tour.
    Never synthesize a download URL or accept a file for a neighboring day.
    """
    route=re.search(r"_tour_(\d+)",row.get("sourceUrl",""),re.I)
    p=urlparse(url)
    q=parse_qs(p.query)
    if (not route or p.scheme!="https" or
        p.hostname not in ("outdooractive.com","www.outdooractive.com") or
        p.path!="/download.tour.gpx" or
        q.get("i")!=[route.group(1)] or len(q.get("key",[""])[0])<20 or
        q.get("project",[""])[0] not in
            ("api-gardatrentino","api-valdisole","api-visittrentino")):
        raise ValueError("Public supplier GPX link is not bound to this official route ID")
    return url

def audited_external_gpx(row,distance,manifest=APT_GPXS):
    if not manifest.is_file():return None
    doc=json.loads(manifest.read_text(encoding="utf-8"))
    if doc.get("schemaVersion")!="1.0":raise ValueError("Unreviewed APT GPX manifest")
    matches=[x for x in doc["records"] if x["sourceStageId"]==row["sourceStageId"]]
    if not matches:return None
    if len(matches)!=1:raise ValueError("Duplicated APT stage-identity source")
    item=matches[0]
    original_id=re.search(r"_tour_(\d+)",row["sourceUrl"])
    if (not original_id or item["routeId"]!=original_id.group(1) or
         not core(item["from"])==core(row["from"]) or
         not core(item["to"])==core(row["to"]) or
         abs(float(item["reportedDistanceKm"])-distance)>0.5):
        raise ValueError("APT source route ID, endpoints or distance conflicts with VisitTrentino")
    return validate_public_outdooractive_gpx(row,item["gpxUrl"])

def parse_detail(row,raw,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    header=Headings();header.feed(raw.decode("utf-8","replace"))
    if not header.out:
        raise ValueError("Tour source individual page has no H1")
    start,end=row.get("from"),row.get("to")
    if not start or not end:
        raise ValueError("Tour card endpoints missing: keep G0")
    claim=core(start)+core(end)
    # The official tour page must refer to both independently identified
    # source endpoints in its own heading, not just in generic nearby text.
    if not any(all(k in core(h) for k in claim) for h in header.out):
        raise ValueError("Tour page H1 contradicts the source area-card endpoints")
    tokens=parse_html(raw)
    text=" ".join(label for typ,label,_ in tokens if typ=="text")
    # The metric panel precedes the page-wide safety footer and related
    # routes. The first summary is the only allowed evidence.
    panel=text[:10000].split("Indicazioni sulla sicurezza")[0].split("Percorsi consigliati nei dintorni")[0]
    distance=_metric_label(panel,"Distanza",parse_distance)
    duration=_metric_label(panel,"Durata",parse_duration)
    gain=_metric_label(panel,"Salita",parse_elevation)
    loss=_metric_label(panel,"Discesa",parse_elevation)
    if distance is None or duration is None:
        raise ValueError("Source tour technical panel lacks distance and duration")
    gpx=set()
    for typ,label,href in tokens:
        if typ!="link" or not ("gpx" in label.casefold() or
                              ".gpx" in (href or "").casefold()):
            continue
        try:u=verified_url(row["sourceUrl"],href)
        except ValueError:continue
        p=urlparse(u)
        # A verified file link on the same licensed source site is merely
        # a candidate; actual geometry needs separate byte-level review.
        if p.hostname in ("visittrentino.info","www.visittrentino.info") and p.path.lower().endswith(".gpx"):
            gpx.add(u)
        elif p.hostname in ("www.outdooractive.com","outdooractive.com") and p.path=="/download.tour.gpx":
            try:gpx.add(validate_public_outdooractive_gpx(row,u))
            except ValueError:pass
    out={**row,"reportedDistanceKm":distance,"reportedDurationMinutes":duration,
         "reportedGainM":gain,"reportedLossM":loss,
         "detailVerified":True,"detailCheckedOn":checked_on,
         "sourceFactsMethod":"visittrentino_individual_tour_heading_and_technical_summary"}
    audited=audited_external_gpx(row,distance)
    if audited:gpx.add(audited)
    if len(gpx)==1:
        out["gpxUrl"]=next(iter(gpx))
        out["sourceGeometryCandidateMethod"]=(
            "apt_original_download_gpx_outdooractive_id_matched"
            if urlparse(out["gpxUrl"]).hostname in
               ("www.outdooractive.com","outdooractive.com")
            else "original_tour_page_explicit_gpx")
        out["sourceGpxLicenceReview"]="Original APT public-download URL; separate reuse rights from actual GPX validity"
    elif len(gpx)>1:
        out["sourceGpxReviewRequired"]=True
    return out

def parse_official_apt_partner(row,raw,manifest_row,checked_on=None):
    """A separate official local tourism authority verifies facts when the
    original VisitTrentino article omits its embedded Outdooractive panel.
    Its own H1, metric panel and exact Download GPX anchor must all agree.
    """
    checked_on=checked_on or date.today().isoformat()
    header=Headings();header.feed(raw.decode("utf-8","replace"))
    if not header.out or not any(
            all(k in core(h) for k in core(row.get("from"))+core(row.get("to")))
            for h in header.out):
        raise ValueError("APT regional page H1 does not identify the original stage")
    tokens=parse_html(raw)
    # Labels may be split by blocks or contain an initial short teaser, so
    # match a fully qualified technical panel and reject missing values.
    text=" ".join(clean(t) for typ,t,_ in tokens if typ=="text")
    panel=text[:18000].split("Indicazioni sulla sicurezza")[0]
    md=re.search(r"\bLunghezza\s+(\d+(?:[.,]\d+)?)\s*km\b",panel,re.I)
    mt=re.search(r"\bDurata\s+(\d{1,2}):([0-5]\d)\s*h\b",panel,re.I)
    mg=re.search(r"\b(?:Salita|Dislivello\s*\(\+\))\s+(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*m\b",panel,re.I)
    ml=re.search(r"\b(?:Discesa|Dislivello\s*\(-\))\s+(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*m\b",panel,re.I)
    if not (md and mt and mg and ml):
        raise ValueError("APT official page lacks a complete independent technical panel")
    km=float(md.group(1).replace(",","."))
    minutes=int(mt.group(1))*60+int(mt.group(2))
    gain=int(mg.group(1).replace(".",""))
    loss=int(ml.group(1).replace(".",""))
    if (not .2<=km<=120 or not 10<=minutes<=1800 or
            not 0<=gain<=7000 or not 0<=loss<=7000 or
            abs(km-float(manifest_row["reportedDistanceKm"]))>.5):
        raise ValueError("APT source technical facts contradict independently audited stage")
    # The original APT Download GPX must match the exact previously audited
    # href. A plausible ID/URL without a provider anchor is insufficient.
    candidates=set()
    for typ,label,href in tokens:
        if typ=="link" and clean(label).casefold()=="download gpx":
            try:
                candidates.add(validate_public_outdooractive_gpx(
                    row,verified_url(manifest_row["portalUrl"],href)))
            except ValueError:
                continue
    if candidates!={manifest_row["gpxUrl"]}:
        raise ValueError("APT original Download GPX link absent or changed")
    result={**row,
            "reportedDistanceKm":km,
            "reportedDurationMinutes":minutes,
            "reportedGainM":gain,"reportedLossM":loss,
            "detailVerified":True,"detailCheckedOn":checked_on,
            "sourceFactsMethod":"original_apt_tour_h1_labelled_metrics_and_gpx_id",
            "sourceG1AlternateUrl":manifest_row["portalUrl"],
            "sourceG1AlternateProvider":manifest_row["officialPortal"],
            "sourceGeometryCandidateMethod":"apt_original_download_gpx_outdooractive_id_matched",
            "sourceGpxLicenceReview":"APT public Download GPX; independently verify redistribution rights",
            "gpxUrl":manifest_row["gpxUrl"]}
    if row.get("sourceStageId")=="SDP-VT 01":
        result["sourceSafetyReview"]=(
            "La fonte APT descrive un'alternativa con cabinovia al "
            "percorso attrezzato Sentiero dei Fiori; verificare equipaggiamento, "
            "difficoltà e coincidenza GPX con il tracciato scelto.")
        result["sourceIntermodalVariant"]=True
    return result


def run(fetcher,cached=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    groups=doc["stageGroups"]
    if (len(groups)!=6 or sum(g["expectedCardLinks"] for g in groups)!=34 or
         doc.get("expectedPublishedTourCards")!=34 or
         doc.get("publisherClaimedStages")!=35):
        raise ValueError("VisitTrentino stage source expects 34 linked tour cards; publisher claims 35 walking days")
    cached=cached or {}
    prior={x["sourceStageId"]:x for x in cached.get(SOURCE_ID,[])}
    errors=[]
    indexed=[]
    for group in groups:
        try:
            found=parse_area_page(fetcher(group["sourceUrl"]),group)
            for title,url in found:
                number=len(indexed)+1
                start,end=split_endpoints(title)
                indexed.append({
                    "sourceStageId":f"SDP-VT {number:02d}",
                    "number":number,"slug":f"tappa-sdp-vt-{number:02d}",
                    "type":"source_published_stage",
                    "sourceProvider":doc["sourcePublisher"],
                    "sourceEdition":doc["sourceEdition"],
                    "sourceIndex":group["sourceUrl"],"sourceUrl":url,
                    "sourceGroup":group["groupId"],
                    "sourceStageTitle":title,
                    "from":start,"to":end,
                    "sourceLicence":"metadata-only",
                    "sourceStageScope":"VisitTrentino named route card; not necessarily a full historical Sentiero della Pace day",
                    "sourceStagesRequireExpertAlpineSkills":group.get("requiresExpertAlpineSkills",False),
                    "sourceIndexVerifiedOn":today.isoformat(),
                    "sourceIndexQuality":"verified_unique_source_page_link"
                })
        except Exception as exc:
            errors.append("Sentiero della Pace group "+group["groupId"]+": "+str(exc))
            # Do not reassign stable source IDs to subsequent cards after a
            # missing group: preserve the already published 35-entry edition.
            if prior:return {SOURCE_ID:sorted(prior.values(),key=lambda r:r["number"])},errors
            return {},errors
    if len(indexed)!=34 or len({r["sourceUrl"] for r in indexed})!=34:
        raise ValueError("VisitTrentino stage URLs duplicate or source census changed")
    cutoff=(today-timedelta(days=45)).isoformat()
    result={}
    # The regional provider may throttle requests: 4 concurrent cards with
    # cached verified cards skipped. Errors never destroy old G1 or geometry.
    todo=[]
    for row in indexed:
        old=prior.get(row["sourceStageId"],{})
        if (old.get("detailVerified") and old.get("sourceUrl")==row["sourceUrl"]
                and old.get("detailCheckedOn","")>=cutoff):
            result[row["sourceStageId"]]=old
        else:
            todo.append(row)
    def check(row):
        try:
            return row,parse_detail(row,fetcher(row["sourceUrl"]),today.isoformat()),None
        except Exception as exc:
            original_error=str(exc)
            if APT_GPXS.is_file():
                doc=json.loads(APT_GPXS.read_text(encoding="utf-8"))
                evidence=[v for v in doc.get("records",[])
                          if v["sourceStageId"]==row["sourceStageId"]]
                if len(evidence)==1:
                    try:
                        source=evidence[0]
                        page=fetcher(source["portalUrl"])
                        verified=parse_official_apt_partner(
                            row,page,source,today.isoformat())
                        return row,verified,None
                    except Exception as alt_exc:
                        original_error+="; APT official alternative: "+str(alt_exc)
            return row,None,original_error
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row,facts,error in pool.map(check,todo):
            sid=row["sourceStageId"]
            old=prior.get(sid,{})
            if facts:
                result[sid]={**old,**facts}
            else:
                if error:errors.append(sid+": "+error)
                result[sid]=old if old.get("detailVerified") else {
                    **row,"detailVerified":False,
                    "sourceReviewRequired":True}
    return {SOURCE_ID:sorted(result.values(),key=lambda r:r["number"])},errors
