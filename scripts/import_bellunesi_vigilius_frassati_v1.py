#!/usr/bin/env python3
"""Seven official Bellunesi day stages, eight source-backed Vigilius stages,
seven Frassati source-index entries G0. No inferred walkable GPX.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor,as_completed
from datetime import date,timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import clean,parse_html,verified_url
from import_sat_multi_treks_v1 import Tables,minutes,norm

REGISTRY=Path(__file__).resolve().parent/"trekking_bellunesi_vigilius_frassati_sources_v1.json"

class Headers(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current=None;self.text=[];self.out=[]
    def handle_starttag(self,tag,attrs):
        if tag in ("h1","h2","h3") and self.current is None:
            self.current=tag;self.text=[]
    def handle_data(self,v):
        if self.current:self.text.append(v)
    def handle_endtag(self,tag):
        if tag==self.current:
            self.out.append((tag,clean(" ".join(self.text))))
            self.current=None;self.text=[]

def _identity(value):
    v=unicodedata.normalize("NFKD",value).casefold()
    v="".join(c for c in v if not unicodedata.combining(c))
    return " ".join(w for w in re.findall(r"[a-z0-9]+",v)
                    if w not in {"rifugio","rif","di","de","dal","del","al","la"})

def _number(value):
    v=value.replace(",",".")
    try:return float(v)
    except ValueError:return None

def parse_bellunesi(row,body,checked_on=None):
    """Verify each metric and official GPX link against the exact stage's page."""
    checked_on=checked_on or date.today().isoformat()
    head=Headers();head.feed(body.decode("utf-8","replace"))
    if not any(re.fullmatch(r"Tappa\s*"+str(row["number"]),t,re.I)
               for _,t in head.out):
        raise ValueError("AVDB exact stage number is absent from its own official page")
    titles=[t for tag,t in head.out if tag=="h2"]
    from_words=_identity(row["from"]).split()
    to_words=_identity(row["to"]).split()
    matching=[t for t in titles if
              all(w in _identity(t).split() for w in from_words[:4]) and
              all(w in _identity(t).split() for w in to_words[:4])]
    if len(matching)!=1:
        raise ValueError("AVDB official stage headline does not match both documented endpoints")
    text=" ".join(value for kind,value,_ in parse_html(body) if kind=="text")
    patterns={
        "reportedDurationMinutes":r"\b(\d{1,2}):(\d{2})\s+ESTIMATED\s+TIME\b",
        "reportedDistanceKm":r"\b(\d+(?:[.,]\d+)?)\s*km\s+DISTANCE\b",
        "reportedGainM":r"\b(\d{1,5})\s*m(?:t)?\s+TOTAL\s+CLIMB\b",
        "reportedLossM":r"\b(\d{1,5})\s*m(?:t)?\s+TOTAL\s+DESCENT\b",
    }
    metrics={}
    for key,pattern in patterns.items():
        m=re.search(pattern,text,re.I)
        if not m:raise ValueError("AVDB source missing independent technical field "+key)
        if key=="reportedDurationMinutes":
            dur=int(m.group(1))*60+int(m.group(2))
            if dur<10 or dur>1800 or int(m.group(2))>=60:raise ValueError("Invalid source duration")
            value=dur
        else:value=_number(m.group(1))
        if value is None:raise ValueError("Non-numeric source metric "+key)
        if abs(value-row[key])>.03:
            raise ValueError("AVDB source metric disagreement: "+key)
        metrics[key]=value
    if not (0.2<=metrics["reportedDistanceKm"]<=120 and
            0<=metrics["reportedGainM"]<=7000 and
            0<=metrics["reportedLossM"]<=7000):
        raise ValueError("Out-of-range source stage metric")
    gpx=[]
    for typ,label,href in parse_html(body):
        if typ!="link" or clean(label).casefold()!="scarica la traccia":
            continue
        try:url=verified_url(row["sourceUrl"],href)
        except ValueError:continue
        if (urlparse(url).hostname in ("altaviadolomitibellunesi.it",
                                      "www.altaviadolomitibellunesi.it")
                and urlparse(url).path.lower().endswith(".gpx")):
            gpx.append(url)
    if len(set(gpx))!=1:
        raise ValueError("AVDB stage lacks an unambiguous original GPX file link")
    return {**row,**metrics,"gpxUrl":gpx[0],"detailVerified":True,
            "detailCheckedOn":checked_on,
            "sourceFactsMethod":"official_individual_stage_page_verified",
            "sourceGeometryClaim":"GPX link only; downloaded geometry requires separate validation"}

def _duration_pair(raw):
    bits=[minutes(x) for x in re.findall(r"\d{1,2}:\d{2}",str(raw))]
    if not bits or any(x is None for x in bits) or len(bits)>2:
        return None,None,None
    return (bits[0],None,None) if len(bits)==1 else (None,min(bits),max(bits))

def parse_vigilius(rows,body,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    parser=Tables();parser.feed(body.decode("utf-8","replace"))
    numbered=[]
    for table in parser.tables:
        head=" ".join(" ".join(x) for x in table[:2]).casefold()
        if "tappa" in head and "descrizione" in head and "ore" in head:
            numbered+=[r for r in table if r and re.fullmatch(r"[1-8]",r[0])]
    if len(numbered)!=8 or len({x[0] for x in numbered})!=8:
        raise ValueError("Vigilius source is missing the eight distinct official stage rows")
    links={}
    for typ,label,href in parse_html(body):
        m=re.fullmatch(r"SCARICA\s+TRACCIATO\s+TAPPA\s+([3-8])",clean(label),re.I)
        if not m or typ!="link":continue
        try:url=verified_url(rows[0]["sourceUrl"],href)
        except ValueError:continue
        if urlparse(url).hostname=="sentieri.sat.tn.it" and urlparse(url).path.lower().endswith(".gpx"):
            links.setdefault(int(m.group(1)),set()).add(url)
    if not all(len(links.get(i,[]))==1 for i in range(3,9)):
        raise ValueError("Vigilius original GPX links 3..8 not individually documented")
    result=[]
    for row in rows:
        n=row["number"];table=next(x for x in numbered if int(x[0])==n)
        if len(table)<3:raise ValueError("Vigilius official stage row incomplete")
        description=norm(table[1])
        for endpoint in (row["from"],row["to"]):
            ident=norm(endpoint)
            if ident not in description and not (
                  endpoint=="Albergo Jocher" and "jocher" in description):
                raise ValueError(f"Vigilius source stage {n} does not support endpoint {endpoint}")
        exact,lo,hi=_duration_pair(table[2])
        if (exact,lo,hi)!=(row.get("reportedDurationMinutes"),
                          row.get("reportedDurationMinMinutes"),
                          row.get("reportedDurationMaxMinutes")):
            raise ValueError(f"Vigilius source stage {n} duration discrepancy")
        item={**row,"detailVerified":True,"detailCheckedOn":checked_on,
              "sourceFactsMethod":"official_sat_stage_summary_row_verified"}
        if n>=3:
            link=next(iter(links[n]))
            if row.get("sourceGpxUrl")!=link:
                raise ValueError("Vigilius GPX mismatch with independent official source "+str(n))
            item["gpxUrl"]=link
        result.append(item)
    return result

def verify_frassati_index(rows,body,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    parsed={}
    # SAT emits one independent text token per stage, not a giant paragraph.
    # Limit matching to complete stage lines; never consume the footer or
    # adjacent route names to fill a missing entry.
    for kind,value,_ in parse_html(body):
        if kind!="text":
            continue
        match=re.fullmatch(r"tappa\\s*([1-7])\\s*:\\s*(.*?)\\s*[–—-]\\s*(.*)",clean(value),re.I)
        if not match:
            continue
        number=int(match.group(1))
        pair=(clean(match.group(2)),clean(match.group(3)))
        if not all(pair) or number in parsed:
            raise ValueError("Ambiguous or empty Frassati source stage row")
        parsed[number]=pair
    if len(parsed)!=7:
        raise ValueError("Frassati source does not expose seven unambiguous stage pairs")
    for row in rows:
        fr,to=parsed[row["number"]]
        if norm(fr)!=norm(row["from"]) or norm(to)!=norm(row["to"]):
            raise ValueError("Frassati official index endpoints changed")
    return [{**x,"detailVerified":False,
             "sourceIndexVerifiedOn":checked_on,
             "sourceFactsMethod":"official_stage_index_without_individual_technical_facts"}
            for x in rows]

def run(fetcher,prior=None,registry=REGISTRY,today=None):
    today=today or date.today()
    conf=json.loads(Path(registry).read_text(encoding="utf-8"))
    old=prior or {}
    updated,errors={},[]
    for slug,group in conf["projects"].items():
        rows=group["stages"]
        cached={s["sourceStageId"]:s for s in old.get(slug,[])}
        cutoff=(today-timedelta(days=30 if slug!="sentiero-frassati-trentino" else 90)).isoformat()
        if len(cached)==len(rows) and all(
                (s.get("detailCheckedOn") or s.get("sourceIndexVerifiedOn") or "")>=cutoff
                for s in cached.values()):
            updated[slug]=sorted(cached.values(),key=lambda x:x["number"])
            continue
        try:
            if slug=="alta-via-dolomiti-bellunesi":
                with ThreadPoolExecutor(max_workers=3) as pool:
                    futures={pool.submit(fetcher,row["sourceUrl"]):row for row in rows}
                    out=dict(cached)
                    for future in as_completed(futures):
                        row=futures[future]
                        try:
                            item=parse_bellunesi(row,future.result(),today.isoformat())
                            out[row["sourceStageId"]]={**cached.get(row["sourceStageId"],{}),**item}
                        except Exception as exc:
                            errors.append(slug+" "+row["sourceStageId"]+": "+str(exc))
                    if out:updated[slug]=sorted(out.values(),key=lambda x:x["number"])
            elif slug=="via-vigilius":
                raw=fetcher(group["sourceIndex"])
                info=parse_vigilius(rows,raw,today.isoformat())
                updated[slug]=[{**cached.get(x["sourceStageId"],{}),**x} for x in info]
            else:
                raw=fetcher(group["sourceIndex"])
                updated[slug]=verify_frassati_index(rows,raw,today.isoformat())
        except Exception as exc:
            errors.append(slug+": "+str(exc))
            if cached:updated[slug]=sorted(cached.values(),key=lambda x:x["number"])
            elif slug=="sentiero-frassati-trentino":
                # The exact separately reviewed official index retains G0
                # even when the SAT live page returns an anti-bot challenge.
                updated[slug]=[{**r,"sourceIndexVerifiedOn":conf["checkedOn"],
                               "sourceFactsMethod":"manual_official_SAT_index_snapshot",
                               "sourceFetchDegraded":True} for r in rows]
    return updated,errors
