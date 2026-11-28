#!/usr/bin/env python3
"""Meraner Höhenweg nine-stage publisher edition from original pages.

This is a nine-day editorial subdivision, NOT an authoritative claim that
the entire 100-km loop has only one possible stage split (official IDM
describes 5–8-day alternatives). Source G1 and GPX validation stay separate.
"""
from __future__ import annotations
from datetime import date,timedelta
from urllib.parse import urlparse
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import parse_html,clean,verified_url

INDEX="https://www.meranerland.org/it/sport-e-tempo-libero/montagne-ed-escursioni/alta-via-di-merano/"
INDEX_PATH="/it/sport-e-tempo-libero/montagne-ed-escursioni/alta-via-di-merano/"
PROVIDER="Meranerland.org — edizione editoriale in 9 tappe"
STAGE_TITLE=re.compile(r"^Tappa\s+([1-9])\s*:\s*(.*)$",re.I)

def normalized(s):
    v=unicodedata.normalize("NFKD",str(s or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(x for x in v if not unicodedata.combining(x))).strip()

def same_published_destination(destination,itinerary_end):
    """Conservative identity match for source labels vs route end.

    Parenthetical lift/hamlet qualifiers, and publisher-specific
    abbreviations may explain the *same* endpoint, not another stage.
    Require every distinctive term from the shorter identity to occur
    at the beginning or end of the longer, with the same venue prefix
    where present. Retain both raw source spellings elsewhere.
    """
    def canonical(value):
        value=re.sub(r"\\([^)]{1,90}\\)"," ",value or "")
        value=re.sub(r"\\bS\\.\\s*Caterina\\b","Santa Caterina",value,flags=re.I)
        return normalized(value)
    left=canonical(destination)
    right=canonical(itinerary_end)
    if not left or not right:
        return False
    if left==right or left.endswith(" "+right) or right.endswith(" "+left):
        return True
    la=left.split()
    rb=right.split()
    # Additional named topographic qualifiers, e.g. Casera di Fuori
    # -> Casera di Fuori nella Val di Fosse. Do not match disjoint names.
    shorter,longer=(la,rb) if len(la)<=len(rb) else (rb,la)
    if (len(shorter)>=2 and
            (longer[:len(shorter)]==shorter or longer[-len(shorter):]==shorter)):
        return True
    # 'Rifugio Francesco Petrarca' and 'Rifugio Petrarca' are
    # source-backed same-named facility aliases; kind + surname must match.
    if (la[0]==rb[0] and la[0] in ("rifugio","casera","malga","bivacco")
            and len(la)>=2 and len(rb)>=2 and la[-1]==rb[-1]):
        return True
    return False


def discover_index(body):
    listed={}
    for typ,label,href in parse_html(body):
        if typ!="link":continue
        m=STAGE_TITLE.fullmatch(clean(label))
        if not m:continue
        n=int(m.group(1))
        url=verified_url(INDEX,href)
        p=urlparse(url)
        if p.hostname not in ("meranerland.org","www.meranerland.org") or not (
                p.path.startswith(INDEX_PATH+"tappa-") and p.path.endswith("/")):
            continue
        route=clean(m.group(2))
        parts=[clean(z) for z in re.split(r"\s+[-–—]\s+",route)]
        if len(parts)<2 or not all(parts):
            raise ValueError(f"Publisher stage {n} is not independently titled")
        if n in listed and listed[n]["sourceUrl"]!=url:
            raise ValueError(f"Duplicate Merano stage number {n} points to divergent URLs")
        listed[n]={
            "sourceStageId":f"MHW {n:02d}","number":n,
            "slug":f"tappa-merano-{n:02d}",
            "type":"source_published_stage",
            "sourceUrl":url,"sourceIndex":INDEX,
            "sourceProvider":PROVIDER,"sourcePublisherEdition":"meranerland-9-day-clockwise",
            "sourceStageTitle":route,
            "from":parts[0],"to":parts[-1],
            "sourceIntermediateTitleParts":parts[1:-1],
            "sourceLicence":"metadata-only",
            "sourceStageNumberVerified":True,
        }
    if len(listed)!=9 or sorted(listed)!=list(range(1,10)):
        raise ValueError("Meranerland index missing 9 uniquely numbered stage pages: "+
                         str(sorted(listed)))
    return [listed[i] for i in range(1,10)]

def _field(texts,keys):
    for i,v in enumerate(texts):
        label=clean(v).rstrip(":").casefold()
        if label in [x.casefold() for x in keys]:
            return clean(texts[i+1]) if i+1<len(texts) else None
    return None

def _float(raw):
    m=re.search(r"[-+]?\d+(?:[.,]\d+)?",raw or "")
    return float(m.group(0).replace(",",".")) if m else None

def parse_detail(row,body,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tokens=parse_html(body)
    texts=[v for typ,v,_ in tokens if typ=="text" and clean(v)]
    dest=_field(texts,["Destinazione"])
    route=_field(texts,["Itinerario"])
    start=_field(texts,["Punto di partenza"])
    t=_field(texts,["Tempo totale di percorrenza"])
    km=_field(texts,["Lunghezza totale"])
    dl=_field(texts,["Dislivello complessivo (salite | discese)"])
    if not all((dest,route,start,t,km,dl)):
        raise ValueError("Official Merano stage detail missing independently labelled facts")
    # The page must identify both ends of the indexed editorial stage. An
    # alternative downhill transfer is not automatically part of the Alta Via.
    routeparts=[clean(x) for x in re.split(r"\s+[-–—]\s+",route)]
    # Publisher has named lifts, local-language names and references in
    # parentheses in the destination field that may be absent from the
    # itinerary's last place name. Match conservatively and retain both.
    consistent_end=bool(routeparts and
                        same_published_destination(dest,routeparts[-1]))
    if len(routeparts)<2 or not consistent_end:
        raise ValueError("Merano stage destination/itinerary disagree: "
                         +repr(dest)+" vs "+repr(routeparts[-1] if routeparts else ""))
    # The index headline and the individual page may abbreviate or refine
    # locality/hamlet names. Use the DETAIL's explicitly labelled itinerary
    # rather than silently copying an index shorthand; preserve alternatives.
    source_index_differs=(normalized(routeparts[0])!=normalized(row["from"]) or
                          normalized(routeparts[-1])!=normalized(row["to"]))
    mt=re.search(r"(\d{1,2})\s*:\s*(\d{2})\s*h\b",t,re.I)
    dist=re.search(r"(\d+(?:[.,]\d+)?)\s*km",km,re.I)
    dis=re.search(r"\+\s*(\d{1,4})\s*m\s*\|\s*-\s*(\d{1,4})\s*m",dl,re.I)
    if not (mt and dist and dis):
        raise ValueError("Merano stage source distance/duration/gain missing")
    mins=60*int(mt.group(1))+int(mt.group(2))
    length=float(dist.group(1).replace(",","."))
    gain,loss=int(dis.group(1)),int(dis.group(2))
    if not (10<=mins<=1800 and .2<=length<=120 and 0<=gain<=7000 and 0<=loss<=7000):
        raise ValueError("Merano independently reported metric outside plausible range")
    # A labelled file is not yet a verified geometry. Only a direct linked
    # GPX on the exact official stage page is potentially downloadable.
    links=set()
    for typ,label,href in tokens:
        if typ!="link" or "Scarica la traccia GPX" not in label:continue
        try:u=verified_url(row["sourceUrl"],href)
        except ValueError:continue
        p=urlparse(u)
        if p.hostname in ("meranerland.org","www.meranerland.org") and (
                p.path.lower().endswith(".gpx")):
            links.add(u)
    result={**row,
            "from":routeparts[0],"to":routeparts[-1],
            "sourceIndexEndpointDifference":source_index_differs,
            "sourceIndexFrom":row["from"] if source_index_differs else None,
            "sourceIndexTo":row["to"] if source_index_differs else None,
            "sourceStageDetailStartReported":start,
            "sourceStageDetailedPassages":routeparts[1:-1],
            "reportedDistanceKm":round(length,2),
            "reportedDurationMinutes":mins,
            "reportedGainM":gain,"reportedLossM":loss,
            "detailVerified":True,"detailCheckedOn":checked_on,
            "sourceFactsMethod":"publisher_individual_stage_metric_labels",
            "sourceReview":"Edizione in nove tappe di Meranerland, diversa dalla proposta in cinque-otto giorni di IDM Alto Adige"}
    if len(links)==1:
        result["gpxUrl"]=next(iter(links))
    return result

def run(fetcher,prior=None,today=None):
    today=today or date.today()
    prior=prior or {}
    old={x["sourceStageId"]:x for x in prior.get("alta-via-merano",[])}
    errors=[]
    try:
        indexed=discover_index(fetcher(INDEX))
    except Exception as exc:
        if not old:return {},["Merano index: "+str(exc)]
        errors.append("Merano index: "+str(exc))
        indexed=sorted(old.values(),key=lambda x:x["number"])
    cutoff=(today-timedelta(days=30)).isoformat()
    rows={}
    for row in indexed:
        previous=old.get(row["sourceStageId"],{})
        if (previous.get("sourceUrl")==row["sourceUrl"] and
                previous.get("detailVerified") and
                previous.get("detailCheckedOn","")>=cutoff):
            rows[row["sourceStageId"]]=previous
            continue
        try:
            enriched=parse_detail(row,fetcher(row["sourceUrl"]),today.isoformat())
            rows[row["sourceStageId"]]={**previous,**enriched}
        except Exception as exc:
            errors.append(row["sourceStageId"]+": "+str(exc))
            rows[row["sourceStageId"]]=previous if previous.get("detailVerified") else {
                **row,"detailVerified":False,"sourceReviewRequired":True}
    return {"alta-via-merano":sorted(rows.values(),key=lambda x:x["number"])},errors

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    projects,errors=run(fetch)
    print(json.dumps({"indexed":len(projects.get("alta-via-merano",[])),
        "G1":sum(bool(x.get("detailVerified")) for x in
                 projects.get("alta-via-merano",[])),
        "issues":errors},ensure_ascii=False))
