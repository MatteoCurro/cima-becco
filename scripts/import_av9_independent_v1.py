#!/usr/bin/env python3
"""Dolomiti Alta Via 9: independent 21-day edition, separately from DMO 14 and IDM 23.

Promote original numbered technical stage facts, never pretend the edition is
the unique official CAI/DMO itinerary. Variants and via ferrata hazards retain
source grade; no geography, duration, accommodation or GPX is invented.
"""
from __future__ import annotations
from pathlib import Path
from datetime import date,timedelta
import json,re,unicodedata
from import_trekking_stage_gpx_v1 import clean,parse_html

REGISTRY=Path(__file__).resolve().parent/"trekking_alta_via_9_source_editions_v1.json"
HEAD=re.compile(r"^Tappa\s+(\d{1,2})\s*:\s*(.+)$",re.I)
GRADE=re.compile(r"\bGrado\s+((?:EEA|EE|E|T|F|PD|AD)(?:\s*/\s*(?:EEA|EE|E|T|F|PD|AD))?(?:\s*\(UIAA\s*[IVX]+\))?)(?=\s|$|[.,·])",re.I)

def norm(v):
    text=unicodedata.normalize("NFKD",str(v or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(x for x in text if not unicodedata.combining(x))).strip()

def read_minutes(text):
    m=re.search(r"(\d{1,2})\s*or[ae]?\b(?:\s+(\d{1,2})\s*min)?",text,re.I)
    if m:
        total=60*int(m.group(1))+int(m.group(2) or 0)
        return total if 10<=total<=1440 else None
    x=re.search(r"\b(\d{1,2})\s*min\b",text,re.I)
    return int(x.group(1)) if x and 10<=int(x.group(1))<=59 else None

def parse_source(raw,conf,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tokens=parse_html(raw)
    headings=[]
    for i,(kind,label,_) in enumerate(tokens):
        if kind!="text":continue
        m=HEAD.fullmatch(clean(label))
        if m:
            headings.append((i,int(m.group(1)),clean(m.group(2))))
    if len(headings)!=21 or [n for _,n,_ in headings]!=list(range(1,22)):
        raise ValueError(f"Alta Via 9 independent source expected 21 uniquely numbered main stages, found {len(headings)}")
    output=[]
    for i,(pos,n,title) in enumerate(headings):
        stop=headings[i+1][0] if i+1<len(headings) else len(tokens)
        parts=[clean(t[1]) for t in tokens[pos+1:stop] if t[0]=="text" and clean(t[1])]
        # Stage technical KPI panel precedes description, route note and optional
        # sibling variant headings. Never read metrics from another stage.
        panel=" ".join(parts[:12])[:1450]
        p=[clean(t) for t in re.split(r"\s*[→➝]\s*",title) if clean(t)]
        if len(p)<2:
            # Editorial H1 can use "–" instead of arrow.
            p=[clean(t) for t in re.split(r"\s+[–—-]\s+",title) if clean(t)]
        start,end=(p[0],p[-1]) if len(p)>=2 else (None,None)
        waypoints=p[1:-1] if len(p)>2 else []
        gain=re.search(r"↑\s*([\d.,]+)\s*m\b",panel)
        loss=re.search(r"↓\s*([\d.,]+)\s*m\b",panel)
        ascent=int(gain.group(1).replace(".","").replace(",","")) if gain else None
        descent=int(loss.group(1).replace(".","").replace(",","")) if loss else None
        if ascent is not None and ascent>6500:ascent=None
        if descent is not None and descent>6500:descent=None
        duration=read_minutes(panel)
        grade=GRADE.search(panel)
        difficulty=clean(grade.group(1)) if grade else None
        # Source stage 1 is access/transfer by bus, not a walking GPX.
        technical=bool(duration is not None and (ascent is not None or descent is not None))
        source_id=f"AV9ED {n:02d}"
        detailed=bool(start and end and norm(start)!=norm(end) and technical and n>1)
        result={
            "sourceStageId":source_id,"number":n,
            "slug":f"tappa-alta-via-9-{n:02d}",
            "type":"source_published_stage",
            "from":start,"to":end,
            "sourceStageTitle":title,
            "sourceIntermediatePlaces":waypoints,
            "sourceUrl":conf["sourceUrl"],
            "sourceIndex":conf["sourceUrl"],
            "sourceProvider":conf["sourceProvider"],
            "sourceOfficialOverviewUrl":conf["officialDMOUrl"],
            "sourcePublisherIsOfficial":False,
            "sourcePublisherEdition":conf["sourceEdition"],
            "sourceFactsMethod":"independent_stage_heading_and_own_technical_panel",
            "sourceLicence":"metadata-only",
            "reportedDistanceKm":None,
            "reportedGainM":ascent,"reportedLossM":descent,
            "reportedDurationMinutes":duration,
            "reportedDifficulty":difficulty,
            "detailVerified":detailed,
            "detailCheckedOn":checked_on if detailed else None,
            "sourceLastVerifiedOn":checked_on,
            "sourceEditionDiscrepancy":conf["sourceEditionWarning"],
            "sourceReview":"Divisione in 21 giornate di una guida non ufficiale. Il DMO Veneto pubblica 14 tappe, IDM Südtirol 23: non sovrapporre le numerazioni o ricostruire GPX da nomi e passaggi."
        }
        if n==1:
            result["sourceReview"]="La giornata iniziale della guida è trasferimento d'accesso anche con bus/taxi/auto: nessun percorso pedonale G1 o GPX inventato."
        if difficulty and ("EEA" in difficulty or "UIAA" in difficulty):
            result["sourceTechnicalHazard"]=difficulty
        if not detailed:result["sourceReviewRequired"]=True
        output.append(result)
    return output

def run(fetcher,prior=None,registry=REGISTRY,today=None):
    today=today or date.today()
    data=json.loads(Path(registry).read_text(encoding="utf-8"))
    if data["independentMainStages"]!=21 or data["officialDMOStageCount"]!=14 or data["secondaryTourismStageCount"]!=23:
        raise ValueError("AV9 source edition catalog numbers are incomplete")
    previous=(prior or {}).get(data["trekSlug"],[])
    if len(previous)==21 and all(x.get("sourceLastVerifiedOn","")>=
          (today-timedelta(days=30)).isoformat() for x in previous):
        return {data["trekSlug"]:previous},[]
    try:
        parsed=parse_source(fetcher(data["sourceUrl"]),data,today.isoformat())
        detailed=sum(bool(r.get("detailVerified")) for r in parsed)
        if detailed<12:
            raise ValueError("Original independent AV9 source has too few separately verified stage facts")
        return {data["trekSlug"]:parsed},[]
    except Exception as exc:
        return ({data["trekSlug"]:previous} if previous else {}),[
            "AV9 independent stage edition cannot be confirmed: "+str(exc)]

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    result,issues=run(fetch)
    stages=result.get("alta-via-dolomiti-9",[])
    print(json.dumps({"sourceStages":len(stages),
          "G1":sum(bool(r.get("detailVerified")) for r in stages),
          "GPX":sum(bool(r.get("gpxUrl")) for r in stages),
          "issues":issues},ensure_ascii=False))
