#!/usr/bin/env python3
"""Source-authenticated APT GPX augmentation of the 35-day Sentiero Pace adapter.

No second stage discovery or duplicated importer: this only checks four
previously published local tourist-authority source cards/Download GPX URLs.
An Outdooractive tour ID must equal the original VisitTrentino tour ID and
the official APT page must independently verify route title and technical
facts; raw GPX is subsequently validated/sha256'd by the shared CB pipeline.
"""
from __future__ import annotations
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import json,re,unicodedata
from import_trekking_stage_gpx_v1 import parse_html,clean,verified_url

REGISTRY=Path(__file__).resolve().parent/"trekking_pace_apt_original_gpx_v1.json"

def norm(raw):
    s=unicodedata.normalize("NFKD",str(raw or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(c for c in s if not unicodedata.combining(c))).strip()

def distinctive(raw):
    stop={"sentiero","della","pace","tappa","da","dal","dalla","al","alla","a",
          "di","del","la","il","rifugio","passo","the","refuge"}
    return [v for v in norm(raw).split() if v not in stop]

def same_place(source,actual):
    expected=distinctive(source);other=distinctive(actual)
    # "Nago" is shorthand for "Torbole-Nago" in the official regional card.
    # The APT heading says Torbole-Nago, while some original tour cards
    # shorten this exact locality to Nago; accept the alias symmetrically,
    # but do not match another unrelated village in the same province.
    if ((expected==["nago"] and set(other)=={"torbole","nago"}) or
            (other==["nago"] and set(expected)=={"torbole","nago"})):
        return True
    return bool(expected and all(x in other for x in expected))

class Headers(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.open=False;self.buf=[];self.h1=[]
    def handle_starttag(self,tag,attrs):
        if tag=="h1":self.open=True;self.buf=[]
    def handle_data(self,value):
        if self.open:self.buf.append(value)
    def handle_endtag(self,tag):
        if tag=="h1" and self.open:
            self.h1.append(clean(" ".join(self.buf)))
            self.open=False

def validated_external_gpx(stage,record,url):
    parsed=urlparse(url)
    q=parse_qs(parsed.query)
    identity=re.search(r"_tour_(\d+)",stage.get("sourceUrl",""),re.I)
    if (not identity or identity.group(1)!=record["routeId"] or
        parsed.scheme!="https" or
        parsed.hostname not in ("outdooractive.com","www.outdooractive.com") or
        parsed.path!="/download.tour.gpx" or
        q.get("i")!=[record["routeId"]] or
        q.get("project",[""])[0] not in ("api-valdisole","api-gardatrentino") or
        len(q.get("key",[""])[0])<20):
        raise ValueError("Original Outdooractive GPX source ID does not match VisitTrentino stage")
    return url

def match_record(stage,registry=REGISTRY):
    if not Path(registry).is_file():return None
    data=json.loads(Path(registry).read_text(encoding="utf-8"))
    if data.get("schemaVersion")!="1.0":
        raise ValueError("APT source manifest schema mismatch")
    rows=[r for r in data["records"] if r["sourceStageId"]==stage.get("sourceStageId")]
    if len(rows)>1:raise ValueError("Ambiguous APT source stage ID")
    if not rows:return None
    record=rows[0]
    validated_external_gpx(stage,record,record["gpxUrl"])
    if stage.get("from") and not same_place(record["from"],stage["from"]):
        raise ValueError("Original VisitTrentino and APT source departure mismatch")
    if stage.get("to") and not same_place(record["to"],stage["to"]):
        raise ValueError("Original VisitTrentino and APT source destination mismatch")
    return record

def parse_apt_card(stage,record,raw,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    h=Headers();h.feed(raw.decode("utf-8","replace"))
    if not h.h1 or not any(
       same_place(record["from"],title) and same_place(record["to"],title)
       for title in h.h1):
        raise ValueError("APT independent stage heading does not identify matching endpoints")
    tokens=parse_html(raw)
    text=" ".join(clean(v) for kind,v,_ in tokens if kind=="text")
    panel=text[:20000].split("Indicazioni sulla sicurezza")[0]
    def val(pattern):
        m=re.search(pattern,panel,re.I)
        return m.group(1) if m else None
    km=val(r"\bLunghezza\s+(\d+(?:[.,]\d+)?)\s*km\b")
    time=re.search(r"\bDurata\s+(\d{1,2}):([0-5]\d)\s*h",panel,re.I)
    ascent=val(r"\b(?:Salita|Dislivello\s*\(\+\))\s+(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*m\b")
    descent=val(r"\b(?:Discesa|Dislivello\s*\(-\))\s+(\d{1,3}(?:\.\d{3})+|\d{1,4})\s*m\b")
    if not all((km,time,ascent,descent)):
        raise ValueError("APT card has no independent labelled length/time/gain/loss")
    distance=float(km.replace(",","."))
    minutes=int(time.group(1))*60+int(time.group(2))
    gain=int(ascent.replace(".",""))
    loss=int(descent.replace(".",""))
    if (not .2<=distance<=120 or not 10<=minutes<=1800 or
        not 0<=gain<=7000 or not 0<=loss<=7000 or
        abs(distance-float(record["reportedDistanceKm"]))>.5):
        raise ValueError("APT technical distance/altimetry outside independently audited source")
    if stage.get("reportedDistanceKm") is not None and abs(
         float(stage["reportedDistanceKm"])-distance)>.5:
        raise ValueError("APT and VisitTrentino stage distances disagree")
    anchors=set()
    for kind,label,href in tokens:
        if kind=="link" and clean(label).casefold()=="download gpx":
            try:
                url=verified_url(record["portalUrl"],href)
                anchors.add(validated_external_gpx(stage,record,url))
            except ValueError:
                continue
    if anchors!={record["gpxUrl"]}:
        raise ValueError("APT independently reviewed source GPX anchor disappeared or changed")
    facts={
        **stage,
        "sourceStageId":record["sourceStageId"],
        "number":int(record["sourceStageId"].split()[1]),
        "slug":f"tappa-sentiero-pace-{int(record['sourceStageId'].split()[1]):02d}",
        "type":"source_published_stage",
        "sourceProvider":stage.get("sourceProvider") or "VisitTrentino / Va' Sentiero",
        "sourceLicence":"metadata-only",
        "from":stage.get("from") or record["from"],
        "to":stage.get("to") or record["to"],
        "sourceUrl":stage["sourceUrl"],
        "sourceG1AlternateUrl":record["portalUrl"],
        "sourceG1AlternateProvider":record["officialPortal"],
        "sourceFactsMethod":"original_apt_card_h1_labelled_technical_metrics_and_gpx",
        "reportedDistanceKm":distance,
        "reportedDurationMinutes":minutes,
        "reportedGainM":gain,
        "reportedLossM":loss,
        "gpxUrl":record["gpxUrl"],
        "sourceGeometryCandidateMethod":"official_apt_outdooractive_original_download_matching_tour_id",
        "sourceGpxLicenceReview":"Public Download GPX from APT; derivative redistributability not independently established",
        "detailVerified":True,
        "detailCheckedOn":checked_on,
    }
    if record["sourceStageId"]=="SDP 01":
        facts["sourceIntermodalVariant"]=True
        facts["sourceSafetyReview"]=(
           "APT Val di Sole: Sentiero dei Fiori attrezzato in variante, "
           "alternativa in cabinovia verso Passo Presena; le due linee non "
           "sono assimilabili a una traccia escursionistica continua. "
           "Verificare l'opzione GPX e l'attrezzatura prima della partenza.")
    return facts

def augment(stage,fetcher,registry=REGISTRY,checked_on=None):
    record=match_record(stage,registry)
    if not record:return stage,None
    try:
        page=fetcher(record["portalUrl"])
        return parse_apt_card(stage,record,page,checked_on),None
    except Exception as exc:
        # The original detailed VisitTrentino card remains as-is on failure.
        return stage,f"{stage['sourceStageId']}: APT source verification pending: {exc}"
