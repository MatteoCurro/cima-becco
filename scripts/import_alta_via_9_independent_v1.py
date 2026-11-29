#!/usr/bin/env python3
"""Alta Via delle Dolomiti 9, 21 explicitly staged publisher-edition dossiers.

Sources must not be conflated: 21 editorial legs here, 23 short IDM Südtirol
segments, 14 DMO Dolomiti Belluno days. No fabricated GPS geometry, no
redefinition of the CAI/DMO stage split, and no intermodal transfer marked
as a walkable stage. Read only source heading and its own technical facts.
"""
from __future__ import annotations
from datetime import date,timedelta
from pathlib import Path
from html.parser import HTMLParser
import json,re,unicodedata
from import_trekking_stage_gpx_v1 import clean,parse_html

MANIFEST=Path(__file__).resolve().parent/"trekking_av9_source_editions_v1.json"
HEADING=re.compile(r"^Stage\s+(\d{1,2})\s*:\s*(.{4,230})$",re.I)
NUMBER=re.compile(r"\d{1,3}(?:[.,]\d{3})+|\d{1,4}")
GPX_NOTE="No independently verified stage GPX on published source"
class PublisherStageSections(HTMLParser):
    """Read real h2–h6 heading boundaries including nested spans; avoid
    conflating an adjacent Variant's technical metrics with a main stage.
    """
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.heading_tag=None
        self.heading_buffer=[]
        self.current=None
        self.sections=[]
        self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript"):
            self.skip+=1
            return
        if not self.skip and re.fullmatch(r"h[2-6]",tag) and self.heading_tag is None:
            self.heading_tag=tag
            self.heading_buffer=[]
    def handle_data(self,value):
        if self.skip:return
        if self.heading_tag is not None:
            self.heading_buffer.append(value)
        elif self.current is not None and clean(value):
            self.current["body"].append(clean(value))
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript"):
            self.skip=max(0,self.skip-1)
            return
        if tag!=self.heading_tag:return
        title=clean(" ".join(self.heading_buffer))
        self.heading_tag=None
        self.heading_buffer=[]
        match=HEADING.fullmatch(title)
        if match:
            number=int(match.group(1))
            row={"number":number,"title":clean(match.group(2)),"body":[]}
            self.sections.append(row)
            self.current=row
        elif re.match(r"^(?:Variant\s+\d+|Read the whole guide)\b",title,re.I):
            # A genuine alternative or navigation block terminates source
            # evidence for the preceding main day. A photo-caption heading
            # inside one stage must not discard its following technical row.
            self.current=None

def extract_source_sections(body):
    parser=PublisherStageSections()
    parser.feed(body.decode("utf-8","replace"))
    # The publisher may serve duplicate responsive heading content. Keep one
    # identical exact heading per number; different titles are a source conflict.
    result={}
    for row in parser.sections:
        n=row["number"]
        if n in result:
            if result[n]["title"]!=row["title"]:
                raise ValueError("Conflicting Alta Via 9 stage titles")
            continue
        result[n]=row
    return [result[n] for n in sorted(result)]

def number(text):
    m=NUMBER.search(text or "")
    if not m:return None
    t=m.group(0)
    if re.fullmatch(r"\d{1,3}(?:[.,]\d{3})+",t):return int(t.replace(".","").replace(",",""))
    return int(t)

def time_minutes(text):
    m=re.search(r"(\d{1,2})\s*hrs?(?:\s*(\d{1,2})\s*min)?",text,re.I)
    if m:minutes=int(m.group(1))*60+int(m.group(2) or 0)
    else:
        m=re.search(r"\b(\d{1,3})\s*min(?:ute)?s?\b",text,re.I)
        minutes=int(m.group(1)) if m else None
    return minutes if minutes is not None and 10<=minutes<=1800 else None

def parse_edition(body,manifest,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    sections=extract_source_sections(body)
    expected=manifest["expectedSourceStages"]
    if len(sections)!=expected or [x["number"] for x in sections]!=list(range(1,expected+1)):
        raise ValueError("Alta Via 9 source edition lacks 21 uniquely ordered source stage headings")
    output=[]
    for source in sections:
        num,title=source["number"],source["title"]
        pieces=[clean(v) for v in re.split(r"\s*→\s*",title)]
        if len(pieces)<2 or not all(2<=len(p)<=130 for p in pieces):
            raise ValueError(f"Alta Via 9 stage {num} has ambiguous endpoints")
        stage_text=source["body"]
        # The only technical evidence is the first explicit short row with
        # ascent/descent arrows and independent duration/grade. Never inspect
        # captions, related routes or arbitrary numbers in narrative paragraphs.
        tech_pos=next((index for index,row in enumerate(stage_text[:32])
                       if "↑" in row or "↓" in row),None)
        # Keep adjacent source spans if arrows/metric labels were emitted in
        # distinct HTML nodes; cap the bounded technical panel to 260 chars.
        tech=" ".join(stage_text[tech_pos:tech_pos+6])[:260] if tech_pos is not None else None
        if not tech:
            raise ValueError(f"Alta Via 9 stage {num} has no labelled technical row")
        up=re.search(r"↑\s*([\d.,]+)\s*m",tech)
        down=re.search(r"↓\s*([\d.,]+)\s*m",tech)
        dur=time_minutes(tech)
        difficulty=re.search(r"\bGrade\s+((?:EEA|EE|E|T|F|PD|AD)(?:\s*/\s*(?:EEA|EE|E|T|F|PD|AD))?(?:\s*\(UIAA\s*[IVX]+\))?)\b",tech,re.I)
        grade=clean(difficulty.group(1)) if difficulty else None
        if grade:grade=re.split(r"\s+·",grade)[0].strip()
        gain=number(up.group(1)) if up else None
        loss=number(down.group(1)) if down else None
        if gain is not None and gain>7000:raise ValueError("Source stage ascent out of range")
        if loss is not None and loss>7000:raise ValueError("Source stage descent out of range")
        intermodal=bool(re.search(r"by\s+(?:bus|taxi|car)|transfer\s+day",tech,re.I))
        # Every hiking dossier must have a real human-hiking duration and at
        # least one real ascent/descent field in its own technical row.
        valid=bool(dur is not None and (gain is not None or loss is not None)
                   and not intermodal)
        entry={
            "sourceStageId":f"AV9-AT {num:02d}",
            "number":num,
            "slug":f"tappa-av9-at-{num:02d}",
            "type":"source_published_stage",
            "from":pieces[0],"to":pieces[-1],
            "sourceIntermediatePlaces":pieces[1:-1],
            "sourceStageTitle":title,
            "sourceProvider":manifest["sourceProvider"],
            "sourceUrl":manifest["sourceUrl"],
            "sourceIndex":manifest["sourceUrl"],
            "sourceLicence":"metadata-only",
            "sourceEdition":manifest["sourceEdition"],
            "sourceEditionPublishedStages":expected,
            "sourceEditionDiscrepancy":"Guida editoriale 21 tratte; IDM Südtirol 23 segmenti e DMO 14 giornate. Non sono equivalenti uno a uno.",
            "reportedGainM":gain,
            "reportedLossM":loss,
            "reportedDurationMinutes":dur,
            "reportedDifficulty":grade,
            "sourceTechnicalRaw":tech[:180],
            "sourceFactsMethod":"publisher_independent_stage_heading_and_technical_row",
            "sourceLastVerifiedOn":checked_on,
            "detailVerified":valid,
            "detailCheckedOn":checked_on if valid else None,
            "sourceGpxReview":GPX_NOTE,
            "sourceRouteClaim":"independent_publisher_itinerary_not_official_cai_dmo",
        }
        if intermodal:
            entry["sourceReview"]="Tappa editoriale di trasferimento con mezzi; non classificarla come escursione tutta a piedi."
            entry["sourceTransferRequired"]=True
        if not valid:
            entry["sourceReviewRequired"]=True
        output.append(entry)
    return output

def run(fetcher,prior=None,registry=MANIFEST,today=None):
    today=today or date.today()
    manifest=json.loads(Path(registry).read_text(encoding="utf-8"))
    old={r["sourceStageId"]:r for r in (prior or {}).get("alta-via-dolomiti-9",[])}
    recent=(today-timedelta(days=45)).isoformat()
    if len(old)==manifest["expectedSourceStages"] and all(
            row.get("sourceLastVerifiedOn","")>=recent for row in old.values()):
        return {"alta-via-dolomiti-9":sorted(old.values(),key=lambda r:r["number"])},[]
    try:
        new=parse_edition(fetcher(manifest["sourceUrl"]),manifest,today.isoformat())
        merged=[]
        for row in new:
            last=old.get(row["sourceStageId"],{})
            if last.get("detailVerified") and not row.get("detailVerified") and (
                    last.get("sourceUrl")==row.get("sourceUrl")):
                merged.append(last)
            else:merged.append(row)
        return {"alta-via-dolomiti-9":merged},[]
    except Exception as exc:
        return ({"alta-via-dolomiti-9":sorted(old.values(),key=lambda r:r["number"])}
                if old else {}),["AV9 independent publisher source: "+str(exc)]

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    rows,issues=run(fetch)
    print(json.dumps({"indexed":len(rows.get("alta-via-dolomiti-9",[])),
        "G1":sum(bool(s.get("detailVerified")) for s in rows.get("alta-via-dolomiti-9",[])),
        "GPX":0,"issues":issues},ensure_ascii=False))
