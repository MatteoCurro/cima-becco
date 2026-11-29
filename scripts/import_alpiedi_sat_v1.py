#!/usr/bin/env python3
"""The five ALPIEDI stages from SAT stage blocks and original GPX anchors.

Only four original stage hrefs are currently well-formed: the published
Tappa 1 href is a duplicate path and returns 404. Never treat a mere
well-formed URL as downloaded/verified GPS geometry. Facts remain G1
with clearly separated source GPX verification.
"""
from __future__ import annotations
from datetime import date,timedelta
from pathlib import Path
from urllib.parse import urlparse
import json,re

from import_trekking_stage_gpx_v1 import clean,parse_html,verified_url

REGISTRY=Path(__file__).resolve().parent/"trekking_alpiedi_sat_sources_v1.json"
STAGE=re.compile(r"^TAPPA\s+([1-5])$",re.I)

def stages_from_source(raw,registry,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tokens=parse_html(raw)
    marker=[(i,int(m.group(1))) for i,(typ,label,_) in enumerate(tokens)
            if (m:=STAGE.fullmatch(clean(label)))]
    if len(marker)!=5 or [n for _,n in marker]!=[1,2,3,4,5]:
        raise ValueError("ALPIEDI source does not contain exactly five numbered stage sections")
    found={}
    for index,(start,n) in enumerate(marker):
        stop=marker[index+1][0] if index<4 else len(tokens)
        # Restrict facts to this exact stage, not total itinerary or other stages.
        body=" ".join(clean(x[1]) for x in tokens[start+1:stop]
                      if x[0]=="text" and clean(x[1]))
        row=registry["stages"][index]
        def get_metric(name):
            pat=r"\b"+re.escape(name)+r"\s*:\s*(\d+(?:[,.]\d+)?)\s*(?:km|m|metri)?\b"
            match=re.search(pat,body,re.I)
            return float(match.group(1).replace(",",".")) if match else None
        km=get_metric("Lunghezza")
        hrs=re.search(r"Tempo\s+di\s+percorrenza\s*:\s*(?:ore\s*)?(\d{1,2})\s*ore?\b|Tempo\s+di\s+percorrenza\s*:\s*ore\s*(\d{1,2})\b",body,re.I)
        minutes=int(next(g for g in hrs.groups() if g is not None))*60 if hrs else None
        gain=get_metric("Dislivello in salita")
        loss=get_metric("Dislivello in discesa")
        if n==5:
            v=re.search(r"Dislivello\s*:\s*in\s+salita\s*(\d{1,4})\s*metri?\s*;\s*in\s+discesa\s*(\d{1,4})\s*metri?",body,re.I)
            if v:gain,loss=float(v.group(1)),float(v.group(2))
        expected=[row["reportedDistanceKm"],row["reportedDurationMinutes"],
                  row["reportedGainM"],row["reportedLossM"]]
        observed=[km,minutes,gain,loss]
        if any(v is None or abs(float(v)-float(e))>.02 for e,v in zip(expected,observed)):
            raise ValueError(f"ALPIEDI {n}: source stage technical panel differs from audited metadata: {observed}")
        result={**row,"sourceProvider":registry["sourceProvider"],
                "sourceFactsMethod":"sat_live_independent_stage_technical_panel",
                "detailVerified":True,"detailCheckedOn":checked_on,
                "sourceStageFactCheckedOn":checked_on}
        found[n]=result
    # A second index in the same page exposes exact GPX links. The original
    # first link is a known 404; do not silently repair, guess or substitute.
    gpx={}
    for typ,label,href in tokens:
        if typ!="link":continue
        m=re.fullmatch(r"SCARICA\s+TRACCIATO\s+TAPPA\s+([1-5])",clean(label),re.I)
        if not m:continue
        n=int(m.group(1))
        u=verified_url(registry["sourceUrl"],href)
        gpx.setdefault(n,set()).add(u)
    if sorted(gpx)!=[1,2,3,4,5] or any(len(s)!=1 for s in gpx.values()):
        raise ValueError("SAT ALPIEDI original GPX index contains missing or duplicate stage links")
    for n,row in found.items():
        original=next(iter(gpx[n]))
        audited=registry["stages"][n-1]
        if n==1:
            if original!=audited["sourceGpxOriginalBrokenHref"]:
                raise ValueError("ALPIEDI 1 original broken link changed; recheck before use")
            row["sourceGpxReviewRequired"]=True
        else:
            if original!=audited["sourceGpxUrl"]:
                raise ValueError(f"ALPIEDI {n}: source GPX href differs from independent audit")
            row["gpxUrl"]=original
    return [found[n] for n in range(1,6)]

def fallback_rows(registry,today):
    checked_on=registry["sourceCheckedOn"]
    if (today-date.fromisoformat(checked_on)).days>180:
        raise ValueError("ALPIEDI verified facts snapshot expired; review SAT page again")
    rows=registry["stages"]
    if len(rows)!=5 or abs(sum(x["reportedDistanceKm"] for x in rows)-101.8)>.02:
        raise ValueError("ALPIEDI source stage registry total inconsistent")
    out=[]
    for i,row in enumerate(rows,1):
        if row["number"]!=i or not all(row.get(k) for k in
              ("sourceStageId","from","to","reportedDistanceKm",
               "reportedDurationMinutes","reportedGainM","reportedLossM")):
            raise ValueError("ALPIEDI source stage snapshot incomplete")
        entry={**row,"sourceProvider":registry["sourceProvider"],
               "sourceFactsMethod":"timestamped_manually_audited_SAT_stage_panel",
               "detailVerified":True,"detailCheckedOn":checked_on,
               "sourceFetchDegraded":True}
        if i>1:
            entry["gpxUrl"]=row["sourceGpxUrl"]
        else:
            entry["sourceGpxReviewRequired"]=True
        out.append(entry)
    return out

def run(fetcher,cached=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    cached=cached or {}
    previous=cached.get("alpiedi-ledro-alps-trek",[])
    if (len(previous)==5 and all(r.get("detailVerified") and
             r.get("detailCheckedOn","")>=(today-timedelta(days=30)).isoformat()
             for r in previous)):
        return {"alpiedi-ledro-alps-trek":previous},[]
    errors=[]
    try:
        records=stages_from_source(fetcher(doc["sourceUrl"]),doc,today.isoformat())
    except Exception as exc:
        errors.append("ALPIEDI live source not verified: "+str(exc))
        try:
            records=fallback_rows(doc,today)
        except Exception as other:
            errors.append("ALPIEDI audited snapshot unavailable: "+str(other))
            if not previous:return {},errors
            records=previous
    return {"alpiedi-ledro-alps-trek":records},errors

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    result,errors=run(fetch)
    print(json.dumps({"G1":sum(bool(s.get("detailVerified")) for s in
                result.get("alpiedi-ledro-alps-trek",[])),
                "gpxUrls":sum(bool(s.get("gpxUrl")) for s in
                result.get("alpiedi-ledro-alps-trek",[])),
                "issues":errors},ensure_ascii=False))
