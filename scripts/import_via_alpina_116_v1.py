#!/usr/bin/env python3
"""Source-bounded 116-stage independent Via Alpina 2026 edition.

Modern Via Alpina is reconfigured; never substitute old red/green R### stages,
or claim that third-party TrailLegs geometry is CIPRA-certified. Import
numbered names and reported metrics only; no GPX, invented track, live
mountain conditions, lodging matching, or source narrative copying.
"""
from __future__ import annotations

from datetime import date,timedelta
from pathlib import Path
import json,re,unicodedata

from import_trekking_stage_gpx_v1 import parse_html,clean

REGISTRY=Path(__file__).resolve().parent/"trekking_via_alpina_independent_edition_v1.json"
HEAD=re.compile(r"^VA([1-3])\s+Stage\s+(\d{1,3})\s*:\s*(.+?)$",re.I)
FACTS=re.compile(r"\b(\d+(?:[.,]\d+)?)\s*km\s*[·•]\s*([\d,]+)\s*m\s+ascent\s*[·•]\s*([\d,]+)\s*m\s+descent\b",re.I)
START_END=re.compile(r"^(.+?)\s+to\s+(.+)$",re.I)

def canonical(value):
    s=unicodedata.normalize("NFKD",str(value or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(c for c in s if not unicodedata.combining(c))).strip()

def source_stages(body,registry,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tokens=parse_html(body)
    headers=[]
    for i,(kind,value,_) in enumerate(tokens):
        if kind!="text":continue
        m=HEAD.fullmatch(clean(value))
        if m:
            headers.append((i,int(m.group(1)),int(m.group(2)),clean(m.group(3))))
    expected=registry["publishedStageCount"]
    if len(headers)!=expected:
        raise ValueError(f"Via Alpina modern source expected {expected} distinct headings, found {len(headers)}")
    numbers=[n for _,_,n,_ in headers]
    if numbers!=list(range(1,expected+1)):
        raise ValueError("Via Alpina 116-stage edition is not an unbroken numbered series")
    if not ({v for _,v,_,_ in headers}=={1,2,3}
            and [v for _,v,_,_ in headers]==sorted(v for _,v,_,_ in headers)):
        raise ValueError("Via Alpina edition sections VA1 VA2 VA3 missing or out of order")
    output=[]
    for index,(pos,part,num,title) in enumerate(headers):
        stop=headers[index+1][0] if index+1<len(headers) else len(tokens)
        content=[clean(value) for kind,value,_ in tokens[pos+1:stop]
                 if kind=="text" and clean(value)]
        # The metric must be printed directly after its own stage heading;
        # never use another stage's data, text body or an adjacent variant.
        evidence=" ".join(content[:12])[:750]
        metric=FACTS.search(evidence)
        pair=START_END.fullmatch(title)
        start=pair.group(1).strip() if pair else None
        end=pair.group(2).strip() if pair else None
        if metric:
            dist=float(metric.group(1).replace(",","."))
            gain=int(metric.group(2).replace(",",""))
            loss=int(metric.group(3).replace(",",""))
            if not (.2<=dist<=65 and 0<=gain<=5500 and 0<=loss<=5500):
                metric=None
        if not metric:
            dist=gain=loss=None
        title_ok=bool(start and end and start.casefold()!=end.casefold() and
                      1<len(start)<=130 and 1<len(end)<=130)
        detailed=bool(title_ok and metric)
        stage={
            "sourceStageId":f"VA26 {num:03d}",
            "number":num,"slug":f"tappa-via-alpina-{num:03d}",
            "type":"source_published_stage",
            "sourceEditionSection":f"VA{part}",
            "sourceStageTitle":title,
            "from":start if title_ok else None,
            "to":end if title_ok else None,
            "sourceUrl":registry["sourceUrl"],
            "sourceIndex":registry["sourceUrl"],
            "sourceProvider":registry["sourceProvider"],
            "sourcePublisherEdition":registry["sourceEdition"],
            "sourceOfficialOverviewUrl":registry["officialOverviewUrl"],
            "sourcePublisherIsOfficial":False,
            "reportedDistanceKm":round(dist,2) if dist is not None else None,
            "reportedGainM":gain,
            "reportedLossM":loss,
            "reportedDurationMinutes":None,
            "sourceFactsMethod":"third_party_2026_numbered_stage_header_and_attached_metrics",
            "sourceLicence":"metadata-only",
            "detailVerified":detailed,
            "sourceLastVerifiedOn":checked_on,
            "detailCheckedOn":checked_on if detailed else None,
            "sourceReview":(
                "Suddivisione editoriale indipendente TrailLegs in 116 giornate: "
                "non è la certificazione originale delle tappe CIPRA/Via Alpina, "
                "né garantisce un tracciato continuo percorribile o GPX disponibili."
            )
        }
        if not detailed:
            stage["sourceReviewRequired"]=True
        # Explicitly omit source text and geometries: these factual metadata
        # do not entitle copying descriptive passages or inferring GPX.
        output.append(stage)
    return output

def run(fetcher,cached=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    if doc.get("publishedStageCount")!=116 or (
            doc.get("officialStatus")!="independent_stage_edition_not_CIPRA_primary_records"):
        raise ValueError("Via Alpina stage edition registry must explicitly identify third-party source")
    cached=cached or {}
    older=cached.get("via-alpina",[])
    cutoff=(today-timedelta(days=30)).isoformat()
    if len(older)==116 and all(x.get("sourceLastVerifiedOn","")>=cutoff for x in older):
        return {"via-alpina":older},[]
    try:
        stages=source_stages(fetcher(doc["sourceUrl"]),doc,today.isoformat())
        verified=sum(bool(x["detailVerified"]) for x in stages)
        if verified<100:
            raise ValueError("Modern Via Alpina source no longer has >=100 complete stage fact rows")
        return {"via-alpina":stages},[]
    except Exception as exc:
        return ({"via-alpina":older} if older else {}),["Via Alpina edition index: "+str(exc)]

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    stages,issues=run(fetch)
    data=stages.get("via-alpina",[])
    print(json.dumps({"stageIndex":len(data),"G1":sum(bool(x.get("detailVerified")) for x in data),
          "distanceTotalReportedKm":round(sum(x.get("reportedDistanceKm") or 0 for x in data),1),
          "GPX":sum(bool(x.get("gpxUrl")) for x in data),
          "issues":issues},ensure_ascii=False))
