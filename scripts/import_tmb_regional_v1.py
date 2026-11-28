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

def parse_detail(row,body,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    hp=Header()
    hp.feed(body.decode("utf-8","replace"))
    names=[label for kind,label in hp.heads if label and kind=="h1"]
    # The original regional detail must assert the same day number and both
    # named endpoints. An index card alone is not a detailed SEO dossier.
    texts=[clean(v) for typ,v,_ in parse_html(body) if typ=="text"]
    if not any(re.fullmatch(r"(?:Stage|Tappa)\s*"+str(row["number"]),t,re.I)
               for t in texts[:80]):
        raise ValueError("TMB source page stage number missing or mismatched")
    if not any(all(w in core(name) for w in core(row["from"])+core(row["to"]))
               for name in names):
        raise ValueError("TMB source detailed H1 contradicts indexed endpoints")
    links=[]
    for typ,label,href in parse_html(body):
        if typ!="link" or not ("gpx" in label.casefold() or
                ".gpx" in (href or "").casefold()):
            continue
        try:url=verified_url(row["sourceUrl"],href)
        except ValueError:continue
        parsed=urlparse(url)
        if (parsed.path.lower().endswith(".gpx") or
            ("/staticmap/percorsotracciato1/" in parsed.path.lower() and
             parse_qs(parsed.query).get("estensione")==["gpx"])):
            links.append(url)
    result={**row,"detailVerified":True,"detailCheckedOn":checked_on,
            "sourceFactsMethod":"region_stage_index_with_independent_detail_identity"}
    if len(set(links))==1:
        result["gpxUrl"]=links[0]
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
        if not old:
            return {},["TMB source index: "+str(exc)]
        index=sorted(old.values(),key=lambda x:x["number"])
        errors.append("TMB source index: "+str(exc))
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
