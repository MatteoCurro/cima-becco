#!/usr/bin/env python3
"""Region Valle d'Aosta: twelve explicitly published Tour du Mont-Blanc stages.

A day with a published source index and time is G0 until its own detailed
regional card confirms identity. Never infer continuity (stages 9/10
source endpoints differ), GPX or overnight availability.
"""
from __future__ import annotations
from datetime import date,timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import json,re,unicodedata

from import_trekking_stage_gpx_v1 import clean,parse_html,verified_url

REGISTRY=Path(__file__).resolve().parent/"trekking_tmb_regional_source_v1.json"
STAGE_PATH=re.compile(r"^/(?:en/database|it/banca-dati)/7/tour-du-mont-blanc/[^/?#]+/[^/?#]+/\d+/?$",re.I)

def norm(value):
    value=unicodedata.normalize("NFKD",str(value or "")).casefold()
    value="".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+"," ",value).strip()

def core(value):
    noise={"rifugio","ref","refuge","rif","de","du","di","del","la","le"}
    return [v for v in norm(value).split() if v not in noise]

def stage_matches(official,expected):
    want=core(expected)
    have=core(official)
    return bool(want and have and (want==have or (
        len(want)>=1 and
        (have[:len(want)]==want or have[-len(want):]==want or
         want[:len(have)]==have or want[-len(have):]==have))))

def parse_index(body,registry):
    """Require exactly 12 independent official detail-page links and the
    stage's own indexed endpoints and total forward time."""
    tokens=parse_html(body)
    selected=[]
    for i,(typ,label,href) in enumerate(tokens):
        if typ!="link" or not re.fullmatch(r"\s*(?:[1-9]|1[012])\s*",label):
            continue
        try:url=verified_url(registry["sourceUrl"],href)
        except ValueError:continue
        parsed=urlparse(url)
        if parsed.hostname not in ("www.lovevda.it","lovevda.it",
                                   "balteus.lovevda.it"):
            continue
        if not STAGE_PATH.fullmatch(parsed.path):continue
        selected.append((i,int(label.strip()),url))
    if len(selected)!=12 or [n for _,n,_ in selected]!=list(range(1,13)):
        raise ValueError("TMB regional index missing independent stage cards: "+
                         repr([(n,u) for _,n,u in selected]))
    result=[]
    for j,(pos,number,url) in enumerate(selected):
        stop=selected[j+1][0] if j+1<len(selected) else len(tokens)
        chunk=[(typ,clean(label)) for typ,label,_ in tokens[pos+1:stop]
               if clean(label)]
        # Only this stage's table cells are relevant. Do not infer distances
        # or elevations from individual intermediary point rows.
        words=" ".join(v for _,v in chunk if v.casefold() not in (
            "services","servizi"))
        source=registry["stages"][j]
        begin=norm(source["from"])
        end=norm(source["to"])
        required=core(source["from"])+core(source["to"])
        tokens_core=core(words)
        if not all(v in tokens_core for v in required):
            raise ValueError(f"TMB {number} indexed endpoints do not match registered source")
        times=[int(m.group(1))*60+int(m.group(2))
               for v in [label for typ,label in chunk if typ=="text"]
               for m in re.finditer(r"\b(\d{1,2}):([0-5]\d)\b",v)]
        if source["reportedDurationMinutes"] not in times:
            raise ValueError(f"TMB {number} source forward duration not found in its own table")
        result.append({**source,
                       "sourceUrl":url,
                       "sourceIndex":registry["sourceUrl"],
                       "sourceProvider":registry["sourceProvider"],
                       "sourceFactsMethod":"verified_regional_index_row",
                       "sourceIndexVerifiedOn":date.today().isoformat()})
    return result

class Header(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active=False;self.buf=[];self.heads=[]
    def handle_starttag(self,tag,attrs):
        if tag in ("h1","h2") and not self.active:
            self.active=tag;self.buf=[]
    def handle_data(self,data):
        if self.active:self.buf.append(data)
    def handle_endtag(self,tag):
        if tag==self.active:
            self.heads.append((tag,clean(" ".join(self.buf))))
            self.active=False

def _label_value(tokens, accepted):
    labels={norm(x) for x in accepted}
    for index, value in enumerate(tokens):
        if norm(value) in labels and index+1<len(tokens):
            return clean(tokens[index+1])
    return None

def parse_detail(row,body,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    hp=Header()
    hp.feed(body.decode("utf-8","replace"))
    names=[label for kind,label in hp.heads if label and kind=="h1"]
    tokens=parse_html(body)
    texts=[clean(v) for typ,v,_ in tokens if typ=="text"]
    # Individual cards legitimately put the day number in the navigation,
    # not in H1. Identity is the audited original numbered index href plus
    # the exact card H1, BOTH technical endpoints, and forward duration.
    if not names:
        raise ValueError("TMB detailed page has no stage title")
    expected_start=row.get("sourcePageFrom") or row["from"]
    expected_end=row.get("sourcePageTo") or row["to"]
    if not any(all(w in core(name) for w in
                   core(expected_start)+core(expected_end)) for name in names):
        raise ValueError("TMB detailed H1 contradicts independently audited index title")
    departure=_label_value(texts,("Departure","Partenza"))
    arrival=_label_value(texts,("Arrival","Arrivo"))
    duration=_label_value(texts,("Duration going there","Durata andata",
                                 "Tempo di percorrenza all'andata"))
    if not all((departure,arrival,duration)):
        raise ValueError("TMB detailed card lacks named departure/arrival/duration")
    if not (stage_matches(departure,expected_start) and
            stage_matches(arrival,expected_end)):
        raise ValueError("TMB technical endpoints contradict independent stage title")
    m=re.search(r"\\b(\\d{1,2}):([0-5]\\d)\\b",duration)
    if not m or 60*int(m.group(1))+int(m.group(2))!=row["reportedDurationMinutes"]:
        raise ValueError("TMB detail forward duration differs from official stage index")
    # Different wording of stage 10: the numbered source-index table starts
    # at Nivorin but the individual page's title says Les Contamines.
    # Keep both and do not assert that the preceding gap is walkable.
    if row.get("sourcePageTitleDifferentFromIndex"):
        verified_start=expected_start
        review=True
    else:
        verified_start=row["from"]
        review=False
    links=set()
    for typ,label,href in tokens:
        if typ!="link" or not ("gpx" in label.casefold() or
                              ".gpx" in (href or "").casefold()):
            continue
        try:url=verified_url(row["sourceUrl"],href)
        except ValueError:continue
        parsed=urlparse(url)
        if (parsed.path.lower().endswith(".gpx") or
            ("/staticmap/percorsotracciato1/" in parsed.path.lower() and
             parse_qs(parsed.query).get("estensione")==["gpx"])):
            links.add(url)
    result={**row,"from":verified_start,
            "sourceIndexFrom":row["from"] if review else None,
            "sourceIndexEndpointDiscrepancy":review,
            "detailVerified":True,"detailCheckedOn":checked_on,
            "sourceFactsMethod":"regional_card_h1_technical_endpoints_and_duration",
            "reportedDepartureTechnical":departure,
            "reportedArrivalTechnical":arrival,
            "reportedDurationRaw":duration}
    if len(links)==1:
        result["gpxUrl"]=next(iter(links))
    return result

def indexed_snapshot(registry,checked_on):
    """Strict G0 fallback: each original numbered URL was separately
    inspected in the official website index; never claim a live refresh."""
    rows=registry["stages"]
    if len(rows)!=12 or [x["number"] for x in rows]!=list(range(1,13)):
        raise ValueError("Missing regional stage slots")
    if registry.get("sourceUrlAudit")!="official_stage_number_anchors_from_lovevda_public_index":
        raise ValueError("Regional stage index URL snapshot has no audit method")
    if registry.get("sourceUrlAuditDate","")<"2026-11-01":
        raise ValueError("Regional stage index URL snapshot is too old")
    if len({x.get("sourceUrl") for x in rows})!=12:
        raise ValueError("Regional source detail URLs are missing/duplicated")
    result=[]
    for item in rows:
        url=item["sourceUrl"]
        parsed=urlparse(url)
        if parsed.scheme!="https" or parsed.hostname not in (
                "www.lovevda.it","lovevda.it") or not STAGE_PATH.fullmatch(parsed.path):
            raise ValueError("Regional index stage URL not canonical")
        result.append({**item,"sourceIndex":registry["sourceUrl"],
                       "sourceProvider":registry["sourceProvider"],
                       "sourceFactsMethod":"independently_audited_regional_stage_index_snapshot",
                       "sourceIndexVerifiedOn":checked_on,
                       "sourceFetchDegraded":True})
    return result


def run(fetcher,prior=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    prior=prior or {}
    old={r["sourceStageId"]:r for r in
         prior.get("tour-du-mont-blanc",[])}
    errors=[]
    try:
        index=parse_index(fetcher(doc["sourceUrl"]),doc)
    except Exception as exc:
        errors.append("TMB live source index not parsed: "+str(exc))
        try:
            index=indexed_snapshot(doc,doc["sourceUrlAuditDate"])
        except Exception as audit_exc:
            if not old:
                return {},errors+["TMB audited index unavailable: "+str(audit_exc)]
            index=sorted(old.values(),key=lambda x:x["number"])
            errors.append("TMB preserved prior cache: "+str(audit_exc))
    rows={}
    cutoff=(today-timedelta(days=30)).isoformat()
    for row in index:
        sid=row["sourceStageId"]
        before=old.get(sid,{})
        if (before.get("detailVerified") and
                before.get("sourceUrl")==row["sourceUrl"] and
                before.get("detailCheckedOn","")>=cutoff):
            rows[sid]=before
            continue
        try:
            detailed=parse_detail(row,fetcher(row["sourceUrl"]),today.isoformat())
            rows[sid]={**before,**detailed}
        except Exception as exc:
            errors.append(sid+": "+str(exc))
            rows[sid]=before if before.get("detailVerified") else {
                **row,"detailVerified":False,
                "sourceReviewRequired":True}
    return {"tour-du-mont-blanc":sorted(rows.values(),key=lambda x:x["number"])},errors

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    projects,issues=run(fetch)
    rows=projects.get("tour-du-mont-blanc",[])
    print(json.dumps({"indexed":len(rows),
          "detailVerified":sum(bool(x.get("detailVerified")) for x in rows),
          "gpxUrls":sum(bool(x.get("gpxUrl")) for x in rows),
          "issues":issues},ensure_ascii=False))
