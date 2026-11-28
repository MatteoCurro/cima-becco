#!/usr/bin/env python3
"""Source-bounded Dolomiti Brenta Trek 11 stages + 7 documented variants.

Read only exact URLs in the editorial source registry. G1 requires matching
official identity, both endpoints, and independent source technical metrics.
An official stage is not a GPX, a route-network join, or a claim of passability.
"""
from __future__ import annotations
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import clean, parse_html

ROOT=Path(__file__).resolve().parents[1]
MANIFEST=ROOT/"scripts"/"trekking_dbt_official_sources_v1.json"

class Headings(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.inside=False
        self.parts=[]
        self.headings=[]
    def handle_starttag(self, tag, attrs):
        if tag=="h1":
            self.inside=True
            self.parts=[]
    def handle_data(self,data):
        if self.inside:
            self.parts.append(data)
    def handle_endtag(self,tag):
        if tag=="h1" and self.inside:
            self.headings.append(clean(" ".join(self.parts)))
            self.inside=False

def identity(value):
    v=unicodedata.normalize("NFKD",str(value or "")).casefold()
    v="".join(c for c in v if not unicodedata.combining(c))
    words=re.findall(r"[a-z0-9]+",v)
    return " ".join(w for w in words if w not in
                    ("rif","rifugio","ai","al","agritur","s"))

def metric(text,name,unit):
    m=re.search(r"\b"+re.escape(name)+r"\s*[:|]?\s*(\d+(?:[.,]\d+)?)\s*"+unit+r"\b",text,re.I)
    return float(m.group(1).replace(",",".")) if m else None

def duration(text):
    m=re.search(r"\bDurata\s*[:|]?\s*(\d{1,2})\s*:\s*(\d{2})\s*h\b",text,re.I)
    if not m:
        return None
    minutes=int(m.group(1))*60+int(m.group(2))
    return minutes if 10<=minutes<=1800 else None

def parse_detail(row,raw,checked=None):
    checked=checked or date.today().isoformat()
    headings=Headings()
    headings.feed(raw.decode("utf-8","replace"))
    title=next((x for x in headings.headings if re.search(
        r"(?:variante\s+)?tappa\s*"+str(row["number"])+r"\b",x,re.I)),None)
    if not title:
        raise ValueError("Official page missing exact stage number in H1")
    # The detailed title independently names the two endpoints. Normalization
    # removes common refuge abbreviations, never matches just by proximity.
    normalized=identity(title)
    if not identity(row["from"]) or not identity(row["to"]):
        raise ValueError("Source register endpoints missing")
    if identity(row["from"]) not in normalized or identity(row["to"]) not in normalized:
        raise ValueError("Official headline does not match registered stage endpoints")
    is_variant=bool(re.search(r"\bvariante\b",title,re.I))
    if is_variant != (row["type"]=="documented_variant"):
        raise ValueError("Variant/main-stage status contradicts the source heading")
    tokens=parse_html(raw)
    text=" ".join(value for _,value,_ in tokens)
    key=text.casefold().find("i numeri del percorso")
    if key<0:
        raise ValueError("No official technical facts block")
    # Restrict extraction to the actual source's technical metrics panel, not
    # 'other recommended routes', history, map-advertising or global footer.
    section=text[key:key+600]
    km=metric(section,"Lunghezza","km")
    time=duration(section)
    gain=metric(section,"Salita","m")
    loss=metric(section,"Discesa","m")
    if not (km is not None and .2<=km<=120 and time is not None):
        raise ValueError("Technical distance/duration absent or implausible")
    if (gain is not None and gain>7000) or (loss is not None and loss>7000):
        raise ValueError("Implausible reported ascent/descent")
    outcome=dict(row)
    outcome.update({
       "slug":("variante" if is_variant else "tappa")+"-dbt-"+row["sourceStageId"].split()[-1].lower(),
       "sourceProvider":"Dolomiti Brenta Trek — APT Madonna di Campiglio",
       "reportedDistanceKm":round(km,2),
       "reportedDurationMinutes":time,
       "reportedGainM":round(gain) if gain is not None else None,
       "reportedLossM":round(loss) if loss is not None else None,
       "detailVerified":True,"detailCheckedOn":checked,
       "sourceFactsMethod":"official_stage_technical_panel",
       "sourceMetricCheckedOn":checked,
       "sourceLicence":"metadata-only",
    })
    return outcome

def parse_overview_variant(row,raw,checked=None):
    """One explicit row in the official index; no invented individual page."""
    checked=checked or date.today().isoformat()
    tokens=parse_html(raw)
    parts=[clean(value) for typ,value,_ in tokens if value and
           typ in ("text","link")]
    label=next((i for i,t in enumerate(parts) if
       re.search(r"variante\s+tappa\s*3\s*:\s*rif\.?\s*graffer\s*-\s*malga\s*spora",t,re.I)),None)
    if label is None:
        raise ValueError("Official overview missing explicitly identified variant")
    data=" ".join(parts[label:label+9])
    m=re.search(r"(\d+(?:[.,]\d+)?)\s*km\s*(\d{1,2}):(\d{2})\s*h\s*(\d{1,4})\s*m\s*(\d{1,4})\s*m",data,re.I)
    if not m:
        raise ValueError("Overview has no complete independent technical line")
    km=float(m.group(1).replace(",","."))
    mins=int(m.group(2))*60+int(m.group(3))
    if not .2<=km<=120 or not 10<=mins<=1800:
        raise ValueError("Source overview stage metric outside allowed range")
    return {**row,"slug":"variante-dbt-03a",
        "sourceProvider":"Dolomiti Brenta Trek — APT Madonna di Campiglio",
        "reportedDistanceKm":km,"reportedDurationMinutes":mins,
        "reportedGainM":int(m.group(4)),"reportedLossM":int(m.group(5)),
        "detailVerified":True,"detailCheckedOn":checked,
        "sourceFactsMethod":"official_index_explicit_stage_row",
        "sourceMetricCheckedOn":checked,"sourceLicence":"metadata-only"}

def run(fetcher, cached_projects=None, manifest=MANIFEST, today=None):
    today=today or date.today()
    conf=json.loads(Path(manifest).read_text(encoding="utf-8"))
    rows=conf["stages"]
    if len(rows)!=18 or len([x for x in rows if x["type"]=="source_published_stage"])!=11:
        raise ValueError("DBT official source registry must have 11 stages + 7 variants")
    prior={x["sourceStageId"]:x for x in
           (cached_projects or {}).get("dolomiti-brenta-trek",[])}
    cutoff=(today-timedelta(days=30)).isoformat()
    output=dict(prior)
    errors=[]
    for row in rows:
        before=prior.get(row["sourceStageId"],{})
        if (before.get("detailVerified") and before.get("sourceUrl")==row["sourceUrl"]
                and before.get("detailCheckedOn","")>=cutoff):
            continue
        try:
            raw=fetcher(row["sourceUrl"])
            if row.get("sourceScope")=="official_overview_row":
                out=parse_overview_variant(row,raw,today.isoformat())
            elif row.get("sourceScope")=="source_detail_dbt":
                out=parse_detail(row,raw,today.isoformat())
            else:
                # A second official distributor provides the variant's page.
                # Do not invent metrics from other pages or the nearby main stage.
                raise ValueError("Independent provider parsing not yet validated")
            if "Agritur Malga Tuena" in (out["from"],out["to"]):
                out["sourceReview"]=(
                    "Il portale del Dolomiti Brenta Trek ha segnalato la chiusura "
                    "di Malga Tuena per la stagione estiva 2026. Avviso storico "
                    "datato, non certifica lo stato attuale: verificare col gestore.")
                out["sourceReviewUrl"]=conf["sourceSafetyAlerts"]
                out["sourceReviewValidUntil"]="2026-09-30"
            output[row["sourceStageId"]]={**before,**out}
        except Exception as exc:
            errors.append(row["sourceStageId"]+": "+str(exc))
    ordered=sorted(output.values(),key=lambda s:(s["number"],
                   s.get("type")=="documented_variant",s["sourceStageId"]))
    return ordered,errors

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    records,errors=run(fetch)
    print(json.dumps({"sourceStages":len(records),
       "mainStages":sum(s["type"]=="source_published_stage" for s in records),
       "variants":sum(s["type"]=="documented_variant" for s in records),
       "errors":errors[:10]},ensure_ascii=False))
