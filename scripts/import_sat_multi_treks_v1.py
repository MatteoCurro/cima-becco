#!/usr/bin/env python3
"""Official SAT table + stage-specific GPX linker, conservative by design.

Curated metric snapshots are verified against live source tables on every
monthly refresh. Stages with conflicts remain G0 and never become SEO pages.
A source document is not a routed/continuous verified trail.
"""
from __future__ import annotations
from datetime import date, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import json
import re
import unicodedata

from import_trekking_stage_gpx_v1 import clean, parse_html, verified_url

ROOT=Path(__file__).resolve().parents[1]
REGISTRY=ROOT/"scripts"/"trekking_sat_official_stages_v1.json"

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables=[]
        self.table=None
        self.row=None
        self.cell=None
        self.level=0
    def handle_starttag(self,tag,attrs):
        if tag=="table":
            self.level+=1
            if self.level==1: self.table=[]
        elif tag=="tr" and self.level and self.row is None: self.row=[]
        elif tag in ("td","th") and self.row is not None:
            self.cell=[]
    def handle_data(self,value):
        if self.cell is not None: self.cell.append(value)
    def handle_endtag(self,tag):
        if tag in ("td","th") and self.cell is not None:
            self.row.append(clean(" ".join(self.cell)))
            self.cell=None
        elif tag=="tr" and self.row is not None:
            if self.row: self.table.append(self.row)
            self.row=None
        elif tag=="table" and self.level:
            self.level-=1
            if self.level==0 and self.table is not None:
                self.tables.append(self.table)
                self.table=None

def norm(text):
    s=unicodedata.normalize("NFKD",str(text)).casefold()
    s="".join(c for c in s if not unicodedata.combining(c))
    s=re.sub(r"\bs\.\s*(?=[a-z])","san ",s)
    return re.sub(r"[^a-z0-9]+"," ",s).strip()

def minutes(text):
    m=re.fullmatch(r"(\d{1,2})[.:](\d{2})",clean(text))
    if not m or int(m.group(2))>=60:return None
    return 60*int(m.group(1))+int(m.group(2))

def numeric(text):
    text=clean(text).replace(" ","")
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+",text):
        text=text.replace(".","")
    else:
        text=text.replace(",",".")
    try:return float(text)
    except ValueError:return None

def find_main_table(tables,project,subroute=None):
    candidates=[]
    for table in tables:
        head=" ".join(" ".join(row) for row in table[:2]).casefold()
        if not (re.search(r"tapp[ae]",head) and ("distan" in head or "dislivello" in head)):
            continue
        numbered=[r for r in table if r and re.fullmatch(r"\d{1,2}",r[0])]
        if project=="alta-via-del-porfido" and len(numbered)==4:
            candidates.append(numbered)
        elif project=="itinerario-marchetti" and len(numbered)==4:
            candidates.append(numbered)
        elif project=="sentiero-san-vili" and len(numbered) in (5,6):
            candidates.append(numbered)
    if project=="sentiero-san-vili":
        count=6 if subroute=="basso" else 5
        matches=[x for x in candidates if len(x)==count]
    else:matches=candidates
    if len(matches)!=1:
        raise ValueError(f"Official source stage table not unique: {project} {subroute} ({len(matches)})")
    return matches[0]

def numbers_in_row(row,project):
    """Only read the technical columns of the exact verified numbered row."""
    if project=="itinerario-marchetti":
        if len(row)<4:raise ValueError("Marchetti table row missing columns")
        disp=clean(row[2]).replace("−","-")
        up=re.search(r"\+(\d+)",disp)
        down=re.search(r"-(\d+)",disp)
        hrs=[minutes(x) for x in re.findall(r"\d{1,2}:\d{2}",row[3])]
        return {"reportedGainM":int(up.group(1)) if up else None,
                "reportedLossM":int(down.group(1)) if down else None,
                "reportedDurationMinutes":hrs[0] if len(hrs)==1 else None,
                "reportedDurationMinMinutes":min(hrs) if len(hrs)>1 else None,
                "reportedDurationMaxMinutes":max(hrs) if len(hrs)>1 else None,
                "reportedDifficulty":clean(row[4]) if len(row)>4 else None}
    if len(row)<7: raise ValueError("SAT source table missing metrics")
    dist=numeric(row[-4])
    gain=numeric(row[-3])
    loss=numeric(row[-2])
    dur=minutes(row[-1])
    if None in (dist,gain,loss,dur):
        raise ValueError("SAT stage table technical field unavailable")
    return {"reportedDistanceKm":dist,"reportedGainM":int(gain),
            "reportedLossM":int(loss),"reportedDurationMinutes":dur}

def verify_row(source,actual,project):
    if source.get("reviewRequired"):
        return False,"Contradictory published stage endpoints; manual reconciliation required"
    if not norm(actual[1]) or not norm(source["from"]):
        return False,"Stage names absent"
    title=norm(actual[1])
    start=norm(source["from"])
    end=norm(source["to"])
    # Preserve semantic identity: do not match merely by numbers or proximity.
    # The official descriptions may abbreviate Rifugio to 'rif.' and
    # San Lorenzo to S. Lorenzo; match robust distinguishing words.
    def core(s):
        stop={"da","dal","dalla","a","al","alla","di","del","della","rif","rifugio","per","s","san","giovanni"}
        return [w for w in s.split() if w not in stop]
    for place in (source["from"],source["to"]):
        # A slash can introduce an explanatory locality alias (e.g.
        # Due Laghi/Toblino), which the SAT source table legitimately omits.
        # Require full identity first; only then accept the exact first name.
        labels=[norm(place)]
        if "/" in place:
            labels.append(norm(place.split("/",1)[0]))
        if not any(core(label) and all(w in title.split() for w in core(label)[:3])
                   for label in labels):
            return False,"Official source stage endpoints differ from record: "+actual[1]
    observed=numbers_in_row(actual,project)
    for key,expected in source.items():
        if not key.startswith("reported") or expected is None:
            continue
        current=observed.get(key)
        if key=="reportedDifficulty":
            if not current or norm(current)!=norm(expected):
                return False,f"{key} discrepancy: source row {current} != snapshot {expected}"
        elif current is None or abs(float(expected)-float(current))>0.02:
            return False,f"{key} discrepancy: source row {current} != snapshot {expected}"
    return True,None

def gpx_links(page,project):
    tokens=parse_html(page)
    links=[]
    for typ,label,url in tokens:
        if typ!="link" or not label.upper().startswith("SCARICA TRACCIATO"):
            continue
        try:verified=verified_url("https://www.sat.tn.it/",url)
        except ValueError: continue
        if urlparse(verified).hostname!="sentieri.sat.tn.it":continue
        links.append((clean(label).upper(),verified))
    result={}
    if project=="sentiero-san-vili":
        numbered=[(name,url) for name,url in links
                  if re.fullmatch(r"SCARICA TRACCIATO [1-6]",name)]
        # The official page places all six Basso links, then all five Alto links.
        if len(numbered)!=11:raise ValueError("San Vili must have 6 Basso and 5 Alto GPX links: "+repr(links[:20]))
        for scope,chunk,count in (("basso",numbered[:6],6),("alto",numbered[6:],5)):
            if [n for n,_ in chunk]!=[f"SCARICA TRACCIATO {i}" for i in range(1,count+1)]:
                raise ValueError("San Vili GPX link order differs from explicit source")
            for index,(_,url) in enumerate(chunk,1):
                result[("SVB" if scope=="basso" else "SVA")+f" {index:02d}"]=url
    elif project=="alta-via-del-porfido":
        for i in range(1,5):
            matching=[url for label,url in links if label==f"SCARICA TRACCIATO TAPPA {i}"]
            if len(matching)!=1:raise ValueError(f"Porfido original GPX missing for stage {i}: {links[:20]}")
            result[f"AVP {i:02d}"]=matching[0]
        variants=[url for label,url in links if label=="SCARICA TRACCIATO VARIANTE TAPPA 4"]
        if len(variants)==1: result["AVP 04V1"]=variants[0]
    else:
        for i in range(1,5):
            matching=[url for label,url in links if label==f"SCARICA TRACCIATO TAPPA {i}"]
            if len(matching)!=1:raise ValueError(f"Marchetti GPX missing for stage {i}: {links[:20]}")
            result[f"MAR {i:02d}"]=matching[0]
    if len(set(result.values()))!=len(result):
        raise ValueError("Official stage GPX URLs reused across distinct source rows")
    return result

def variant4(text):
    # Exact official variant identity and independently reported length/time.
    # WordPress may render the heading with an en dash or nested spans.
    body=norm(text)
    match=re.search(r"tappa 4 variante malga prese val portela",body)
    if not match:
        return False
    relevant=body[match.end():match.end()+10000]
    return bool(re.search(r"\b17\s+230\b",relevant) and
                re.search(r"\b7\s+00\b",relevant))

def verified_official_snapshot(conf,checked_on,prior,today):
    """Manual audit snapshot of facts and exact official GPX URLs.

    SAT's WordPress frontend serves a JavaScript anti-bot challenge to Actions.
    This fallback is allowed only for the *independently audited* official
    source-row manifest and only while that audit is fresh. It does not claim
    a successful live fetch, checkedAt=today, or a downloaded GPX.
    """
    checked=date.fromisoformat(checked_on)
    if (today-checked).days>180:
        raise ValueError("SAT audited facts snapshot expired; revalidate source before new G1 promotions")
    rows={}
    for stage in conf["rows"]:
        sid=stage["sourceStageId"]
        source=stage["sourceUrl"]
        link=stage.get("sourceGpxUrl")
        if not source.startswith("https://www.sat.tn.it/") or not link or not link.startswith(
                "https://sentieri.sat.tn.it/download/lp/"):
            raise ValueError("SAT snapshot has a non-official or unidentified GPX link: "+sid)
        identified=all(stage.get(k) for k in ("sourceStageId","from","to"))
        technical=any(stage.get(k) is not None for k in
                      ("reportedDistanceKm","reportedGainM",
                       "reportedDurationMinutes","reportedDurationMinMinutes"))
        if not identified or not technical:
            raise ValueError("SAT snapshot missing source identity or technical facts for "+sid)
        old=prior.get(sid,{})
        # No automatic promotion of one contradictory Alto stage.
        if stage.get("reviewRequired"):
            rows[sid]={**stage,"detailVerified":False,"sourceReviewRequired":True,
                       "sourceFactsMethod":"manual_official_SAT_source_row_review",
                       "sourceLastVerifiedOn":checked_on}
            continue
        facts={**stage,"detailVerified":True,
               "gpxUrl":link,
               "sourceFactsMethod":"manual_official_SAT_source_row_review",
               "sourceLastVerifiedOn":checked_on,
               "detailCheckedOn":checked_on,
               "sourceFetchDegraded":True,
               "sourceFetchDegradedOn":today.isoformat()}
        if "alta-via-del-porfido" in source:
            facts["sourceReview"]=(
                "SAT indica il Rifugio Tonini come chiuso nella pagina ufficiale. "
                "Avviso alla data dell'ultima verifica, non stato corrente certificato.")
            facts["sourceReviewUrl"]=source
            facts["sourceReviewCheckedOn"]=checked_on
        if old.get("detailVerified") and old.get("sourceUrl")==source and (
                old.get("detailCheckedOn","")>checked_on):
            facts={**facts,**old}
        rows[sid]=facts
    return sorted(rows.values(),key=lambda v:(v["number"],v["sourceStageId"]))


def run(fetcher,cached_projects=None,registry=REGISTRY,today=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    output,errors={},[]
    cached_projects=cached_projects or {}
    cutoff=(today-timedelta(days=30)).isoformat()
    for project,conf in doc["projects"].items():
        prior={r["sourceStageId"]:r for r in cached_projects.get(project,[])}
        if (len(prior)==len(conf["rows"]) and
            all(s.get("detailVerified") and s.get("detailCheckedOn","")>=cutoff for s in prior.values())):
            output[project]=sorted(prior.values(),key=lambda s:(s["number"],s["sourceStageId"]))
            continue
        try:
            page=fetcher(conf["sourceUrl"])
            p=Tables();p.feed(page.decode("utf-8","replace"))
            if not p.tables and b"<html lang=\"en\"" in page[:1000] and b"nonce=" in page[:1000]:
                # SAT serves a JS bot-challenge instead of the authoritative
                # page to GitHub runners, even though the official URL is valid.
                # Do not parse the challenge or claim a successful live check.
                output[project]=verified_official_snapshot(
                    conf,doc["verifiedSourceCheckedOn"],prior,today)
                errors.append(project+": SAT source returned a JS challenge; "
                              "published only independently audited, timestamped source facts")
                continue
            links=gpx_links(page,project)
            plain=" ".join(v for kind,v,_ in parse_html(page) if kind=="text")
            stage_tables={}
            if project=="sentiero-san-vili":
                for scope in ("basso","alto"):
                    stage_tables[scope]=find_main_table(p.tables,project,scope)
            else:
                stage_tables["main"]=find_main_table(p.tables,project)
            by_id=dict(prior)
            for row in conf["rows"]:
                sid=row["sourceStageId"]
                if row["type"]=="documented_variant" and project=="alta-via-del-porfido":
                    ok=variant4(plain)
                    reason=None if ok else "Porfido variant technical row not uniquely verified"
                else:
                    table=stage_tables.get(row.get("sourceSubroute","main"))
                    found=next((r for r in table or [] if r and r[0]==str(row["number"])),None)
                    if found is None:
                        ok=False;reason="Stage row absent in exact official summary"
                    else:
                        try:ok,reason=verify_row(row,found,project)
                        except Exception as ex:ok=False;reason=str(ex)
                enriched={**row,"sourceCheckedOn":today.isoformat(),
                          "detailVerified":ok,"detailCheckedOn":today.isoformat() if ok else None}
                if ok:
                    enriched["sourceFactsMethod"]="verified_live_sat_official_stage_table"
                    enriched["gpxUrl"]=links.get(sid)
                    if not enriched["gpxUrl"]:
                        ok=False
                        enriched["detailVerified"]=False
                        reason="Official per-stage GPX is not identifiable"
                    if project=="alta-via-del-porfido":
                        enriched["sourceReview"]=(
                          "SAT indica che il Rifugio Tonini è attualmente chiuso; "
                          "verificare sempre accesso, stagione e alternative sulla fonte.")
                        enriched["sourceReviewUrl"]=conf["sourceUrl"]
                        enriched["sourceReviewCheckedOn"]=today.isoformat()
                if not ok:
                    errors.append(f"{project} {sid}: {reason}")
                    if prior.get(sid,{}).get("detailVerified"):
                        continue
                by_id[sid]={**prior.get(sid,{}),**enriched}
            output[project]=sorted(by_id.values(),key=lambda s:(s["number"],s["sourceStageId"]))
        except Exception as exc:
            errors.append(f"{project}: source page or GPX index error: {exc}")
            if prior:
                output[project]=sorted(prior.values(),key=lambda s:(s["number"],s["sourceStageId"]))
            # A known, recent independent source-page audit can bridge a
            # temporary provider outage without fabricating new facts or GPX.
            elif doc.get("verifiedSourceMethod")=="manually_reviewed_official_SAT_tables_and_individual_GPX_links":
                try:
                    output[project]=verified_official_snapshot(
                        conf,doc["verifiedSourceCheckedOn"],prior,today)
                except Exception as fallback_exc:
                    errors.append(project+": audited snapshot rejected: "+str(fallback_exc))
    return output,errors
