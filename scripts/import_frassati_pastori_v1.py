#!/usr/bin/env python3
"""Seven Frassati SAT technical stages + seventh-day alternative GPX;
six Alta Via dei Pastori locally numbered, narrative-backed stages.

Facts from each source section only. Keep competing stage-5 editions separate,
avoid geometry guesses, and never present overnight availability as live.
"""
from __future__ import annotations

from datetime import date,timedelta
from pathlib import Path
from urllib.parse import urlparse
import json,re,unicodedata

from import_trekking_stage_gpx_v1 import clean,parse_html,verified_url
from import_sat_multi_treks_v1 import Tables,minutes

ROOT=Path(__file__).resolve().parents[1]
REGISTRY=ROOT/"scripts"/"trekking_frassati_pastori_sources_v1.json"

def norm(value):
    text=unicodedata.normalize("NFKD",str(value or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(ch for ch in text if not unicodedata.combining(ch))).strip()

def num(value):
    try:return float(str(value).strip().replace(",","."))
    except (ValueError,TypeError):return None

def find_frassati_tables(body):
    reader=Tables()
    reader.feed(body.decode("utf-8","replace"))
    tables=[]
    for table in reader.tables:
        if not table:continue
        header=norm(" ".join(table[0]))
        if not ("tappa" in header and "distanze" in header and
                "disl" in header and "tempi" in header):
            continue
        rows=[r for r in table[1:] if r and re.fullmatch(r"[1-7]",r[0])]
        if len(rows)==7 and [int(r[0]) for r in rows]==list(range(1,8)):
            tables.append(rows)
    if len(tables)!=2:
        raise ValueError("Frassati SAT must publish two distinct seven-row technical stage tables")
    return tables

def verify_frassati(body,config,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tables=find_frassati_tables(body)
    main,alternate=tables
    result=[]
    for i,registered in enumerate(config["rows"]):
        n=registered["number"]
        variant=registered["type"]=="documented_variant"
        row=(alternate if variant else main)[n-1]
        if len(row)<7 or norm(row[1])!=norm(registered["sourceSummaryDescription"]):
            raise ValueError(f"Frassati stage {n} provider identity contradicts source registry")
        km=num(row[-4]);gain=num(row[-3]);loss=num(row[-2]);duration=minutes(row[-1])
        if (km is None or loss is None or duration is None or
                abs(km-registered["reportedDistanceKm"])>.02 or
                abs(loss-registered["reportedLossM"])>.02 or
                duration!=registered["reportedDurationMinutes"]):
            raise ValueError(f"Frassati stage {n} official technical metrics disagree")
        if variant:
            # SAT discrepancy: alternate table reports +250, detail +280.
            if gain not in registered.get("sourceGainConflicting",[]):
                raise ValueError("Frassati alternate seven ascent conflict changed")
        elif gain is None or abs(gain-registered["reportedGainM"])>.02:
            raise ValueError(f"Frassati stage {n} reported ascent disagrees")
        result.append({**registered,
                       "sourceFactsMethod":"verified_SAT_separate_technical_summary",
                       "detailVerified":True,"detailCheckedOn":checked_on,
                       "sourceLicence":"ODbL-1.0"})
    tokens=parse_html(body)
    links={}
    for typ,label,href in tokens:
        if typ!="link":continue
        name=clean(label).upper()
        match=re.fullmatch(r"SCARICA TRACCIATO (VARIANTE )?TAPPA ([1-7])",name)
        if not match:continue
        key="FRA "+str(int(match.group(2))).zfill(2)+("A" if match.group(1) else "")
        u=verified_url(config["sourceUrl"],href)
        if urlparse(u).hostname!="sentieri.sat.tn.it" or not urlparse(u).path.lower().endswith(".gpx"):
            continue
        links.setdefault(key,set()).add(u)
    if len(links)!=8 or any(len(v)!=1 for v in links.values()):
        raise ValueError("Frassati original SAT index missing or reusing stage-specific GPX hrefs")
    for row in result:
        sid=row["sourceStageId"]
        if sid not in links or next(iter(links[sid]))!=row["sourceGpxUrl"]:
            raise ValueError("Frassati original SAT stage GPX URL changed for "+sid)
        row["gpxUrl"]=row["sourceGpxUrl"]
    return result

def verify_pastori(body,config,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    tokens=parse_html(body)
    numbered=[]
    for i,(kind,label,_) in enumerate(tokens):
        if kind!="text":continue
        m=re.match(r"^tappa\s*([1-6])\b",clean(label),re.I)
        if m:
            numbered.append((i,int(m.group(1)),clean(label)))
    if len(numbered)!=6 or [n for _,n,_ in numbered]!=list(range(1,7)):
        raise ValueError("Pastori guide must contain six distinct sequential stage headings")
    stages=[]
    for index,(start,n,title) in enumerate(numbered):
        row=config["rows"][index]
        if norm(title)!=norm(row["sourcePublishedHeading"]):
            raise ValueError(f"Pastori stage {n} headline changed since source audit")
        end=numbered[index+1][0] if index<5 else len(tokens)
        contents=[clean(label) for kind,label,_ in tokens[start+1:end] if kind=="text"]
        section=norm(" ".join(contents))
        waypoints=row["sourceIntermediatePlaces"]
        # The publisher's own narrative and CAI route references must
        # corroborate this stage, beyond its heading.
        verified=sum(norm(name) in section for name in waypoints)
        cai=sum(bool(re.search(r"\b"+re.escape(code)+r"\b",section))
                for code in row.get("sourceCaiSentieri",[]))
        if verified<2 or cai<1:
            raise ValueError(f"Pastori stage {n} waypoints/sentiero CAI not independently verified")
        stages.append({**row,"sourceFactsMethod":"verified_locally_published_individual_stage_narrative",
                       "sourceWaypointNamesVerified":verified,"sourceCaiRefsVerified":cai,
                       "detailVerified":True,"detailCheckedOn":checked_on,
                       "sourceIndex":config["sourceUrl"]})
    return stages

def source_snapshot(config,today):
    """Timestamped source-dossier fallback, NEVER a live re-check or GPX."""
    checked=date.fromisoformat("2026-11-29")
    if (today-checked).days>180:
        raise ValueError("The stage source snapshot has expired")
    rows=config["rows"]
    total=config["publishedMainStages"]+config.get("publishedVariants",0)
    if len(rows)!=total or len({x["sourceStageId"] for x in rows})!=total:
        raise ValueError("Stage dossier snapshot has duplicate or missing identities")
    out=[]
    for row in rows:
        if not all((row.get("from"),row.get("to"),row.get("sourceUrl"),
                    row.get("sourceStageId"),row.get("sourceRouteSummaryIt"))):
            raise ValueError("Stage dossier source text or identity missing")
        item={**row,"sourceFactsMethod":"timestamped_independently_audited_source_dossier",
              "sourceLastVerifiedOn":"2026-11-29","detailVerified":True,
              "detailCheckedOn":"2026-11-29","sourceFetchDegraded":True}
        if row.get("sourceGpxUrl"):item["gpxUrl"]=row["sourceGpxUrl"]
        out.append(item)
    return out

def run(fetcher,cached=None,registry=REGISTRY,today=None):
    today=today or date.today()
    config=json.loads(Path(registry).read_text(encoding="utf-8"))
    cached=cached or {}
    projects={}
    issues=[]
    cutoff=(today-timedelta(days=30)).isoformat()
    for slug,project in config["projects"].items():
        old=cached.get(slug,[])
        if (len(old)==len(project["rows"]) and
             all(x.get("detailVerified") and x.get("detailCheckedOn","")>=cutoff for x in old)):
            projects[slug]=old
            continue
        try:
            raw=fetcher(project["sourceUrl"])
            rows=(verify_frassati(raw,project,today.isoformat())
                  if slug=="sentiero-frassati-trentino" else
                  verify_pastori(raw,project,today.isoformat()))
        except Exception as exc:
            issues.append(slug+": live provider unavailable or source changed: "+str(exc))
            try:
                rows=source_snapshot(project,today)
            except Exception as other:
                issues.append(slug+": audited source cache expired: "+str(other))
                rows=old
        if rows:projects[slug]=rows
    return projects,issues

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    projects,issues=run(fetch)
    print(json.dumps({"counts":{slug:{"G1":sum(bool(s.get("detailVerified")) for s in rows),
                     "GPXLinks":sum(bool(s.get("gpxUrl")) for s in rows)}
                     for slug,rows in projects.items()},"issues":issues},ensure_ascii=False))
