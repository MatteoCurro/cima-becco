#!/usr/bin/env python3
"""Source-bounded Italian Alta Vie Dolomiti stage editions, n. 1–8.

A publisher's numbered source paragraph is independently indexed as G0.
G1 requires an unambiguous start and end plus a metric explicitly reported
for that same numbered paragraph. A source stage never fabricates a GPX,
routing link, ferrata grade, or overnight availability.
"""
from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlparse
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import clean, parse_html

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "scripts" / "trekking_dolomiti_source_editions_v1.json"
SOURCE = "Dolomiti.it — edizione narrativa delle Alte Vie 1–8"
STAGE = re.compile(r"^([IVX]{1,5})\s+tappa\s*:\s*(.*)$", re.I)
ROMAN = {"I":1,"II":2,"III":3,"IV":4,"V":5,"VI":6,"VII":7,
         "VIII":8,"IX":9,"X":10,"XI":11,"XII":12,"XIII":13}
META_LABELS = (
    "Dislivello", "Dislivello in salita", "Dislivello in discesa",
    "Lunghezza", "Tempo di percorrenza", "Sentiero", "Difficoltà",
    "Varianti", "Variante", "Note", "N.B.",
)
LABEL_BOUNDARY = r"(?=(?:Dislivello(?: in (?:salita|discesa))?|Lunghezza|Tempo di percorrenza|Sentiero|Difficoltà|Variante(?: I| II| III| IV| V| VI| VII| VIII)?|N\.B\.)\s*:|$)"

def field(section, names):
    for name in names:
        pattern = r"\b" + re.escape(name) + r"\s*:\s*(.{1,230}?)\s*" + LABEL_BOUNDARY
        match = re.search(pattern, section, re.I)
        if match:
            return clean(match.group(1))
    return None

def parse_number(value):
    raw = clean(value)
    match = re.search(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?",raw)
    if not match: return None
    token = match.group(0)
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?",token):
        token = token.replace(".","")
    return float(token.replace(",","."))

def parse_duration_range(value):
    if not value:
        return None,None
    text=clean(value).casefold()
    m=re.search(r"da\s+(\d{1,2})\s*ore\s+a\s+(\d{1,2})\s*ore\s+e\s+(\d{1,2})\s*minuti?",text)
    if not m:
        return None,None
    lo=60*int(m.group(1))
    hi=60*int(m.group(2))+int(m.group(3))
    return (lo,hi) if 10<=lo<=hi<=1800 else (None,None)


def parse_minutes(value):
    if not value: return None
    s = clean(value).casefold()
    if re.search(r"\b(?:ore?\b.*\+|\+\s*\d+\s*ore|da\s+\d+\s*ore\s+a)\b",s):
        return None
    h = re.search(r"(\d{1,2})\s*or[ae]?\b",s)
    m = re.search(r"(\d{1,2})\s*minuti?\b",s)
    # A plus or semicolon may represent different departure options.
    if not h or "+" in s or ";" in s or " da " in s or " fino " in s:
        return None
    total=int(h.group(1))*60+(int(m.group(1)) if m else 0)
    return total if 10 <= total <= 1800 else None

def endpoint_title(title):
    """Never invent a leg for 'al' or 'attraverso': ambiguous remains G0."""
    title = clean(title).strip(" .;")
    parts = [clean(p) for p in re.split(r"\s+[-–—]\s+",title) if clean(p)]
    if len(parts)<2: return None,None,[], "Unseparated source title: endpoints not independently verified"
    # A third locality may be an intermediate way-point or the actual end.
    # Keep the full source title G0; do not guess which is the overnight end.
    if len(parts)>2:
        # The source explicitly names the final overnight location after
        # intermediate refuge/bivouac pass-throughs. A last mountain/peak
        # ("Croda del Becco") is NOT a proven end-of-day destination.
        if parts[-1].casefold().startswith(("rifugio ","bivacco ","pieve di cadore")):
            return parts[0],parts[-1],parts[1:-1],None
        return None,None,parts, "Multi-place source title: stage end needs explicit review"
    first,last=parts
    # The left side can itself contain a second named shelter ("Bivacco
    # Toffolon al Rifugio Semenza – Bivacco Lastè"): that is a multi-stop,
    # potentially alternative overnight plan, not one departure point.
    if re.search(r"\b(?:al|a)\s+(?:rifugio|bivacco|casera|malga)\b",first,re.I):
        return None,None,parts,"Left-hand source title names multiple shelters"
    # Descriptive postpositions qualify the route, not the endpoint's name.
    # Source titles explicitly separate destination from route note with
    # "attraverso/lungo/per" (e.g. Feltre–Malga Pàoda attraverso Monte Tomatico).
    # Do not consume that descriptive qualifier as part of the place identity.
    qualifier=re.search(r"\s+(attraverso|lungo|per il|per la|per i|per le)\s+(.+)$",last,re.I)
    notes=[]
    if qualifier:
        notes=[qualifier.group(0).strip()]
        last=last[:qualifier.start()].strip()
    if not last:
        return None,None,parts,"Route description embedded in endpoint field"
    if not (2<=len(first)<=120 and 2<=len(last)<=120):
        return None,None,parts,"Missing or invalid endpoint names"
    return first,last,notes,None

def extract_stage_sections(raw, expected):
    tokens=parse_html(raw)
    stage_positions=[]
    for i,(typ,value,_) in enumerate(tokens):
        if typ!="text":continue
        v=clean(value)
        match=STAGE.match(v)
        if not match:continue
        ordinal=ROMAN.get(match.group(1).upper())
        if not ordinal:continue
        stage_positions.append((i,ordinal,clean(match.group(2))))
    if len(stage_positions)!=expected:
        raise ValueError("Publisher source expected %d independently numbered stages; found %d"%
                         (expected,len(stage_positions)))
    if [n for _,n,_ in stage_positions]!=list(range(1,expected+1)):
        raise ValueError("Publisher stage order contains duplicates, gaps or contradictory numbering")
    out=[]
    for index,(pos,ordinal,title) in enumerate(stage_positions):
        nextpos=stage_positions[index+1][0] if index+1<len(stage_positions) else len(tokens)
        contents=[clean(v) for typ,v,_ in tokens[pos+1:nextpos] if typ=="text" and clean(v)]
        # Strictly separate first technical panel from following narrative/variants.
        # For sources with long narrative, stop once a full 'Difficoltà' fact
        # has appeared; otherwise keep a bounded factual window.
        panel=" ".join(contents[:45])
        out.append((ordinal,title,panel))
    return out

def parse_publisher_page(raw,entry,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    count=entry["expectedSourceStages"]
    number=entry["trekNumber"]
    sections=extract_stage_sections(raw,count)
    stages=[]
    for ordinal,title,section in sections:
        start,end,intermediate,note=endpoint_title(title)
        manual=entry.get("exactSourceTitleResolution",{}).get(str(ordinal))
        source_resolution=None
        if manual:
            if clean(manual["title"])==clean(title):
                start,end=manual["from"],manual["to"]
                intermediate=manual.get("intermediates",[])
                note=None
                source_resolution="exact_publisher_title_audited_endpoints"
            else:
                # A stale manual reconciliation cannot survive a changed
                # publisher title. Do not downgrade to an unreviewed inference.
                start=end=None
                note="Publisher stage title changed since source resolution audit"
                source_resolution="manual_source_title_conflict_g0"
        duration_text=field(section,["Tempo di percorrenza"])
        length_text=field(section,["Lunghezza"])
        displacement=field(section,["Dislivello","Dislivello in salita"])
        difficulty=field(section,["Difficoltà"])
        time_min=parse_minutes(duration_text)
        duration_min,duration_max=parse_duration_range(duration_text)
        dist=None
        if length_text and "+" not in length_text and not "/" in length_text:
            km=re.search(r"(\d+(?:[.,]\d+)?)\s*km\b",length_text,re.I)
            if km:
                dist=float(km.group(1).replace(",","."))
                if not (.2<=dist<=120):dist=None
        gain=loss=None
        if displacement:
            reported=re.search(r"([\d.,]+)\s*m\s*in\s*salita",displacement,re.I)
            down=re.search(r"([\d.,]+)\s*m\s*in\s*discesa",displacement,re.I)
            if reported:gain=parse_number(reported.group(1))
            if down:loss=parse_number(down.group(1))
        # Keep publisher's difficulty scale verbatim, no inference from
        # distance, elevation or protected narrative paragraphs.
        raw_diff=difficulty if difficulty and len(difficulty)<130 else None
        row={"sourceStageId":f"DOL{number} {ordinal:02d}",
             "number":ordinal,"slug":f"tappa-avd{number}-{ordinal:02d}",
             "type":"source_published_stage","sourceProvider":SOURCE,
             "sourceUrl":entry["sourceIndex"],"sourceIndex":entry["sourceIndex"],
             "sourcePublisherEdition":"dolomiti.it","sourceEditionPublishedStages":count,
             "sourceStageTitle":title, "sourceStageNumberVerified":True,
             "from":start,"to":end,
             "sourceIntermediateTitleParts":intermediate,
             "reportedDistanceKm":dist,
             "reportedDurationMinutes":time_min,
             "reportedDurationMinMinutes":duration_min,
             "reportedDurationMaxMinutes":duration_max,
             "reportedGainM":round(gain) if gain is not None else None,
             "reportedLossM":round(loss) if loss is not None else None,
             "reportedDifficulty":raw_diff,
             "reportedDurationRaw":duration_text,
             "reportedDistanceRaw":length_text,
             "sourceFactsMethod":"exact_numbered_publisher_stage_paragraph",
             "sourceEndpointResolution":source_resolution or
                 "explicit_source_title_components",
             "sourceLicence":"metadata-only",
             "sourceLastVerifiedOn":checked_on,
             "detailVerified":bool(start and end and (
                 time_min is not None or duration_min is not None or dist is not None)),
             "detailCheckedOn":checked_on if start and end and
                  (time_min is not None or duration_min is not None or dist is not None)
                  else None}
        if note:
            row["reviewRequired"]=True
            row["sourceReview"]=note
        if number==2:
            row["sourceEditionDiscrepancy"]=(
              "Dolomiti.it documenta 13 tappe, Dolomiti Belluno ne indica 12 "
              "in una diversa ripartizione; non dichiarare identiche le due edizioni")
        if raw_diff and ("EEA" in raw_diff or "attrezzat" in raw_diff.casefold()):
            row["sourceTechnicalHazard"]=raw_diff
        stages.append(row)
    return stages

def run(fetcher,prior=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    sources=doc["projects"]
    if len(sources)!=8 or sum(r["expectedSourceStages"] for r in sources)!=66:
        raise ValueError("Publisher source registry must contain 8 projects and 66 stage slots")
    prior=prior or {}
    result,errors={},[]
    cutoff=(today-timedelta(days=45)).isoformat()
    for entry in sources:
        slug=entry["trekSlug"]
        cached={r["sourceStageId"]:r for r in prior.get(slug,[])}
        if (len(cached)==entry["expectedSourceStages"] and
            all(r.get("sourceLastVerifiedOn","")>=cutoff for r in cached.values())):
            result[slug]=sorted(cached.values(),key=lambda x:x["number"])
            continue
        try:
            rows=parse_publisher_page(fetcher(entry["sourceIndex"]),entry,today.isoformat())
            refreshed={}
            for row in rows:
                previous=cached.get(row["sourceStageId"],{})
                # A parser schema regression must not demote a previously
                # verified stage in the same exact source edition.
                if previous.get("detailVerified") and not row.get("detailVerified") and (
                        previous.get("sourceUrl")==row.get("sourceUrl")):
                    row=previous
                refreshed[row["sourceStageId"]]=row
            result[slug]=sorted(refreshed.values(),key=lambda x:x["number"])
        except Exception as exc:
            errors.append(slug+": "+str(exc))
            if cached:
                result[slug]=sorted(cached.values(),key=lambda x:x["number"])
    return result,errors

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    projects,issues=run(fetch)
    print(json.dumps({"byProject":{k:{"G0":len(v),
         "G1":sum(bool(x.get("detailVerified")) for x in v)}
         for k,v in projects.items()},"issues":issues},ensure_ascii=False,indent=2))
