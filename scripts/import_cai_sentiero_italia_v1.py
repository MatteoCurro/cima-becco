#!/usr/bin/env python3
"""Incremental official CAI Sentiero Italia stage index, detail facts and GPX.

Retains a large G0 source catalog separately from the G1 detail-backed stages.
Each run checks the official index once and enriches a bounded batch of stage
detail pages: incomplete records are NOT promoted into SEO stage pages.
"""
from __future__ import annotations
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from html import unescape
from html.parser import HTMLParser
from hashlib import sha256
from math import isfinite
from pathlib import Path
from urllib.parse import urlparse
import json
import re
import sys
import time

import import_trekking_stage_gpx_v1 as gp

ROOT=Path(__file__).resolve().parents[1]
REGISTRY=ROOT/"public"/"data"/"atlas"/"official-trek-stage-harvest-v1.json"
SAT=ROOT/"scripts"/"trekking_stage_sources_v1.json"
INDEX="https://sentieroitalia.cai.it/il-sentiero/schede-tappa/"
STAGE_RE=re.compile(r"^SI\s+([A-Z])(\d{2,3}[A-Z0-9]*)$",re.I)
TRACK_PATH=re.compile(r"^/track/(si-[a-z0-9-]+)/?$",re.I)
MAX_DETAILS_PER_RUN=90

def _item_code(label):
    m=STAGE_RE.fullmatch(gp.clean(label))
    if not m:
        return None
    return "SI "+m.group(1).upper()+m.group(2).upper()

def discover_index(html):
    tokens=gp.parse_html(html)
    stages=[]
    seen={}
    for i,(typ,label,href) in enumerate(tokens):
        # The official page returns 'View' even at the Italian URL on
        # GitHub-hosted runners. Do not depend on translated button text:
        # require an actual official stage link + exact source code match.
        if typ!="link" or "/track/" not in (href or "").lower():
            continue
        try:
            url=gp.verified_url(INDEX,href)
        except ValueError:
            continue
        if urlparse(url).hostname!="sentieroitalia.cai.it":
            continue
        match=TRACK_PATH.fullmatch(urlparse(url).path)
        if not match:
            continue
        context=[value for kind,value,_ in tokens[max(0,i-14):i]
                 if kind=="text" and value]
        ids=[(k,_item_code(x)) for k,x in enumerate(context) if _item_code(x)]
        if not ids:
            continue
        pos,sid=ids[-1]
        # The same official index also contains cycling/MTB routes.
        # Never import them as walking stages.
        category=context[pos-1].casefold().strip() if pos else ""
        if category not in ("escursionismo","hiking","trekking","hike"):
            continue
        # Link target and source ID must agree. No guessed IDs.
        if match.group(1).casefold() != sid.casefold().replace(" ","-"):
            continue
        pair=next((s for s in context[pos+1:] if "→" in s),None)
        start=end=None
        if pair:
            pieces=pair.split("→",1)
            if len(pieces)==2 and all(gp.clean(x) for x in pieces):
                start,end=[gp.clean(x) for x in pieces]
        if sid in seen:
            if seen[sid]["sourceUrl"]!=url:
                raise ValueError("CAI stage ID points to two official URLs: "+sid)
            continue
        number_match=re.search(r"\d+",sid)
        if not number_match:
            continue
        row={
            "sourceStageId":sid,"number":int(number_match.group()),
            "slug":"tappa-"+sid.casefold().replace(" ","-"),
            "type":"source_published_stage",
            "sourceProvider":"Club Alpino Italiano — Sentiero Italia CAI",
            "sourceIndex":INDEX,"sourceUrl":url,
            "sourceOrder":len(stages)+1,
            "from":start,"to":end,
            "sourceRegionGroup":sid.split(" ")[1][0],
        }
        seen[sid]=row
        stages.append(row)
    if len(stages)<200:
        raise ValueError("CAI index returned too few independently linked stage cards: %d" % len(stages))
    return stages

def _read_value(tokens, name):
    """Return a factual field from a CAI detail page, not the page narrative."""
    sought=name.casefold().rstrip(":")
    values=[v for typ,v,_ in tokens if typ=="text" and v.strip()]
    for i,value in enumerate(values):
        clean=gp.clean(value)
        lower=clean.casefold()
        if lower==sought+":" or lower==sought:
            return gp.clean(values[i+1]) if i+1<len(values) else None
        if lower.startswith(sought+":"):
            rest=clean[len(name)+1:].strip()
            if rest:
                return rest
    return None

def _metric_number(value):
    if not value:
        return None
    # Source formats: 13,5 km; 1.222 m (thousands); 1222 m.
    raw=gp.clean(value)
    m=re.search(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?",raw)
    if not m:
        return None
    token=m.group(0)
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})+(?:,\d+)?",token):
        token=token.replace(".","")
    return float(token.replace(",","."))

def _duration_minutes(value):
    if not value:
        return None
    hour=re.search(r"(\d+)\s*h\b",value,re.I)
    minute=re.search(r"(\d+)\s*min\b",value,re.I)
    total=(int(hour.group(1))*60 if hour else 0)+(int(minute.group(1)) if minute else 0)
    return total if 10<=total<=1800 else None

def _gpx_link(source,body,tokens):
    urls=[]
    for typ,label,href in tokens:
        if typ!="link" or not ("gpx" in label.casefold() or
                                 re.search(r"\.gpx(?:[?#]|$)",href or "",re.I)):
            continue
        try:
            url=gp.verified_url(source,href)
        except ValueError:
            continue
        if urlparse(url).path.lower().endswith(".gpx"):
            urls.append(url)
    # Some official pages store the track URL as a JSON attribute rather
    # than an anchor: only an exact absolute GPX URL is accepted.
    if not urls:
        raw=unescape(body.decode("utf-8","replace")).replace("\\/","/")
        for candidate in re.findall(r"https?://[^'\"<>\s\\]+?\.gpx(?:\?[^'\"<>\s\\]*)?",raw,re.I):
            try:
                urls.append(gp.verified_url(source,candidate))
            except ValueError:
                continue
    return urls[0] if len(set(urls))==1 else None

class OfficialGeojsonDownload(HTMLParser):
    """Read only the feature used by CAI's own 'Download GPX' control."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.features=[]

    def handle_starttag(self,tag,attrs):
        if tag!="a":
            return
        attr=dict(attrs)
        if "wm_download_link--generate" not in set(attr.get("class","").split()):
            return
        feature=attr.get("data-track-feature")
        if not feature:
            return
        self.features.append((gp.clean(attr.get("data-track-name","")),
                              unescape(feature)))


def official_embedded_geojson(stage,body):
    """Return validated track geometry, not an invented file download link."""
    parser=OfficialGeojsonDownload()
    parser.feed(body.decode("utf-8","replace"))
    own=[raw for name,raw in parser.features
         if gp.clean(name).casefold()==gp.clean(stage["sourceStageId"]).casefold()]
    if len(own)!=1:
        raise ValueError("Official CAI stage lacks a unique matching GeoJSON download feature")
    encoded=own[0]
    feat=json.loads(encoded)
    if not isinstance(feat,dict) or feat.get("type")!="Feature":
        raise ValueError("Unexpected CAI source track feature")
    geometry=feat.get("geometry")
    if not isinstance(geometry,dict):
        raise ValueError("Official CAI feature missing geometry")
    kind=geometry.get("type")
    coords=geometry.get("coordinates")
    if kind=="LineString":
        groups=[coords]
    elif kind=="MultiLineString":
        groups=coords
    else:
        raise ValueError("Unsupported CAI source geometry type: "+str(kind))
    if not isinstance(groups,list) or not groups or len(groups)>100:
        raise ValueError("Unexpected CAI geometry segments")
    parts=[]
    for group in groups:
        if not isinstance(group,list) or len(group)<2:
            continue
        part=[]
        for coordinate in group:
            if not isinstance(coordinate,list) or len(coordinate)<2:
                raise ValueError("Invalid CAI source coordinates")
            lon,lat=coordinate[:2]
            if not all(isinstance(v,(float,int)) and isfinite(v) for v in (lon,lat)):
                raise ValueError("Invalid CAI source latitude or longitude")
            if not (-1 <= lon <= 19 and 35 <= lat <= 49.5):
                raise ValueError("CAI geometry point outside Italian Alps/islands coverage")
            ele=coordinate[2] if len(coordinate)>2 else None
            # The map often serializes a third-coordinate zero as a missing
            # height. Do not publish a false flat elevation profile in place
            # of the separately documented source ascent/descent.
            if (not isinstance(ele,(int,float)) or not isfinite(ele)
                    or ele==0 or not -200<=ele<=5000):
                ele=None
            point=[round(float(lon),6),round(float(lat),6),
                   round(float(ele),1) if ele is not None else None]
            if not part or part[-1][:2]!=point[:2]:
                part.append(point)
        if len(part)>=2:
            parts.append(part)
    parsed=gp.validate_track_parts(parts)
    parsed["sha256OfficialGeojson"]=sha256(encoded.encode("utf-8")).hexdigest()
    return parsed


def store_embedded_source_track(stage,body,write,tracks_dir):
    """Save one official CAI geometry in the same normalized track archive."""
    parsed=official_embedded_geojson(stage,body)
    slug=gp.slug_for_track(stage)
    path=tracks_dir/"sentiero-italia"/(slug+".json")
    rel="/data/trekking-tracks/sentiero-italia/"+slug+".json"
    payload={"schemaVersion":"1.0","sourceStageId":stage["sourceStageId"],
             "sourceUrl":stage["sourceUrl"],
             "sourceGeometryFormat":"official_embedded_geojson",**parsed}
    if write:
        path.parent.mkdir(parents=True,exist_ok=True)
        raw=json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n"
        if not path.exists() or path.read_text(encoding="utf-8")!=raw:
            path.write_text(raw,encoding="utf-8")
    return {"geometryPath":rel,"sourceUrl":stage["sourceUrl"],
            "sourceGeometryFormat":"official_embedded_geojson",
            **{k:parsed.get(k) for k in
               ("distanceKmDerived","gainMDerived","lossMDerived",
                "elevationAvailable","originalPointCount","sha256OfficialGeojson")}}


def enrich_detail(row,body):
    tokens=gp.parse_html(body)
    output=dict(row)
    def fact(*labels):
        return next((v for label in labels if (v:=_read_value(tokens,label))),None)
    for labels,key in ((("From","Da"),"from"),(("To","A"),"to"),
                       (("Region","Regione"),"sourceRegion"),
                       (("City","Città"),"sourceMunicipality")):
        field=fact(*labels)
        if field:
            output[key]=field
    km=_metric_number(fact("Distance","Distanza"))
    up=_metric_number(fact("Ascent","Dislivello positivo"))
    down=_metric_number(fact("Descent","Dislivello negativo"))
    duration=_duration_minutes(fact("Duration Forward","Durata andata"))
    if km is not None and .1<=km<=100:
        output["reportedDistanceKm"]=km
    if up is not None and up<=7000:
        output["reportedGainM"]=round(up)
    if down is not None and down<=7000:
        output["reportedLossM"]=round(down)
    if duration is not None:
        output["reportedDurationMinutes"]=duration
    gp_url=_gpx_link(row["sourceUrl"],body,tokens)
    if gp_url:
        output["gpxUrl"]=gp_url
    # To qualify as G1, both endpoints and a real factual metric must be
    # observed in the stage's own official detail (index alone is G0).
    output["detailVerified"]=bool(output.get("from") and output.get("to") and
                                   ("reportedDistanceKm" in output or
                                    "reportedDurationMinutes" in output))
    if output["detailVerified"]:
        output["detailCheckedOn"]=date.today().isoformat()
    return output

def stage_priority(row):
    # Alpine regions first, while keeping the source's exact internal order.
    prefix=row["sourceStageId"].split(" ")[1][0]
    priority=0 if prefix in "ABC" else 1
    return (priority,row["sourceOrder"])

def run(write=False, max_details=MAX_DETAILS_PER_RUN,
        output=REGISTRY, fetcher=gp.fetch, tracks_dir=gp.TRACKS):
    if max_details<1 or max_details>200:
        raise ValueError("Bounded rate limit: choose 1..200 detail pages")
    prior={"schemaVersion":"1.0","projects":{},"tracks":{}}
    if output.is_file():
        prior=json.loads(output.read_text(encoding="utf-8"))
    if prior.get("schemaVersion")!="1.0":
        raise ValueError("Unexpected official harvest schema")
    old={r["sourceStageId"]:r for r in
         prior.get("projects",{}).get("sentiero-italia",[])}
    errors=[]
    try:
        source=discover_index(fetcher(INDEX,max_bytes=6_000_000))
    except Exception as exc:
        if not old:
            raise
        errors.append("CAI index: "+str(exc))
        source=sorted(old.values(),key=lambda x:x.get("sourceOrder",99999))
    all_rows={}
    for row in source:
        saved=old.get(row["sourceStageId"],{})
        if saved.get("sourceUrl")!=row["sourceUrl"]:
            saved={}
        # Keep verified detail facts during source outages.
        all_rows[row["sourceStageId"]]={**row,**{
            k:v for k,v in saved.items() if k not in ("sourceOrder","sourceIndex")}}
    tracks=dict(prior.get("tracks",{}))
    # A source detail may exist without technical metrics (e.g. CAI variants).
    # Do not spend the whole bounded batch retrying the same incomplete pages.
    # Only verified content-missing pages back off; network errors can retry.
    retry_missing_before=(date.today()-timedelta(days=7)).isoformat()
    pending=[row for row in all_rows.values()
             if not row.get("detailVerified") and
             (not row.get("sourceDetailMissingOn") or
              row["sourceDetailMissingOn"]<retry_missing_before)]
    pending.sort(key=stage_priority)
    # Recheck a previously detailed stage only if its geometry is still
    # missing; back off for two weeks when its source provides none.
    retry_geometries=[
        row for row in all_rows.values()
        if row.get("detailVerified")
        and ("sentiero-italia|"+row["sourceStageId"]) not in tracks
        and (not row.get("sourceGeometryLastErrorOn")
             or row["sourceGeometryLastErrorOn"]<
                 (date.today()-timedelta(days=14)).isoformat())
    ]
    retry_geometries.sort(key=stage_priority)
    # The original 18 SAT stages already have independent, source-checked
    # descriptions; CAI matching rows are still indexed but not auto-promoted.
    sat_source=json.loads(SAT.read_text(encoding="utf-8"))["projects"]
    known={r["sourceStageId"] for v in sat_source.values()
           for r in v["mainStages"]+v["variants"]}
    chosen=[r for r in pending if r["sourceStageId"] not in known][:max_details]
    if len(chosen)<max_details:
        chosen+=([r for r in retry_geometries if r["sourceStageId"] not in known]
                 [:max_details-len(chosen)])
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures={pool.submit(fetcher,s["sourceUrl"]):s for s in chosen}
        for future in as_completed(futures):
            s=futures[future]
            try:
                body=future.result()
                enriched=enrich_detail(s,body)
                if not enriched["detailVerified"]:
                    enriched["sourceDetailMissingOn"]=date.today().isoformat()
                    errors.append(s["sourceStageId"]+": official detail missing metric/endpoints")
                else:
                    enriched.pop("sourceDetailMissingOn",None)
                    key="sentiero-italia|"+s["sourceStageId"]
                    try:
                        meta=store_embedded_source_track(enriched,body,write,tracks_dir)
                        if meta:
                            tracks[key]=meta
                    except Exception as geo_error:
                        # Preserve valid stage technical metadata while the
                        # separately validated official geometry is unavailable.
                        enriched["sourceGeometryLastErrorOn"]=date.today().isoformat()
                        errors.append(key+" official embedded GeoJSON: "+str(geo_error))
                all_rows[s["sourceStageId"]]=enriched
            except Exception as exc:
                errors.append(s["sourceStageId"]+": "+str(exc))
    candidates=[row for row in all_rows.values()
                if row.get("detailVerified") and row.get("gpxUrl") and
                "sentiero-italia|"+row["sourceStageId"] not in tracks]
    candidates.sort(key=stage_priority)
    # Download only the bounded detail subset: no 500-file request burst.
    selected=candidates[:max_details]
    with ThreadPoolExecutor(max_workers=4) as pool:
        futures=[pool.submit(gp.download_track,"sentiero-italia",s,tracks,
                             write,tracks_dir) for s in selected]
        for future in as_completed(futures):
            key,meta,error=future.result()
            if meta:
                tracks[key]=meta
            if error:
                errors.append(key+": "+error)
    projects=dict(prior.get("projects",{}))
    projects["sentiero-italia"]=sorted(
        all_rows.values(),key=lambda x:x["sourceOrder"])
    result={"schemaVersion":"1.0","projects":projects,
            "tracks":dict(sorted(tracks.items()))}
    if write and (not output.exists() or
                  json.loads(output.read_text(encoding="utf-8"))!=result):
        output.parent.mkdir(parents=True,exist_ok=True)
        output.write_text(json.dumps(result,ensure_ascii=False,
            sort_keys=True,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({
        "caiIndexEntries":len(all_rows),
        "caiDetailed":sum(bool(x.get("detailVerified")) for x in all_rows.values()),
        "caiNewlyAttempted":len(chosen),
        "caiAwaitingDetail":sum(not x.get("detailVerified") for x in all_rows.values()),
        "caiDeferredIncomplete":sum(bool(x.get("sourceDetailMissingOn")) and
            x["sourceDetailMissingOn"]>=retry_missing_before
            for x in all_rows.values() if not x.get("detailVerified")),
        "caiTrackCount":sum(k.startswith("sentiero-italia|") for k in tracks),
        "issues":len(errors),"examples":errors[:8],
        "write":write
    },ensure_ascii=False))
    return result,errors

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("--write",action="store_true")
    parser.add_argument("--max-details",type=int,default=MAX_DETAILS_PER_RUN)
    args=parser.parse_args()
    run(write=args.write,max_details=args.max_details)
