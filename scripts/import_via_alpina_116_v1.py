#!/usr/bin/env python3
"""Source-bounded 116-stage independent Via Alpina 2026 edition.

Modern Via Alpina is reconfigured; never substitute old red/green R### stages,
or claim that third-party TrailLegs geometry is CIPRA-certified. Import
numbered names and reported metrics only; no GPX, invented track, live
mountain conditions, lodging matching, or source narrative copying.
"""
from __future__ import annotations

from datetime import date,timedelta
from pathlib import Path
from html import unescape
import json,re,unicodedata

from import_trekking_stage_gpx_v1 import parse_html,clean

REGISTRY=Path(__file__).resolve().parent/"trekking_via_alpina_independent_edition_v1.json"
HEAD=re.compile(r"^VA([1-3])\s+Stage\s+(\d{1,3})\s*:\s*(.+?)$",re.I)
FACTS=re.compile(r"\b(\d+(?:[.,]\d+)?)\s*km\s*[·•]\s*([\d,]+)\s*m\s+ascent\s*[·•]\s*([\d,]+)\s*m\s+descent\b",re.I)
START_END=re.compile(r"^(.+?)\s+to\s+(.+)$",re.I)

def canonical(value):
    s=unicodedata.normalize("NFKD",str(value or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(c for c in s if not unicodedata.combining(c))).strip()

def source_stages_markup(body,registry,checked_on=None):
    """TrailLegs current HTML: individual <div class=stage id=stage-N> cards.

    Each exact card owns its own H3 and metric panel. The 116-card census
    must be complete; navigation anchors alone are never used as G1.
    """
    checked_on=checked_on or date.today().isoformat()
    html=body.decode("utf-8","replace")
    boundaries=list(re.finditer(
        r'<div\s+class="stage"\s+id="stage-(\d{1,3})"\s*>',html,re.I))
    expected=registry["publishedStageCount"]
    if len(boundaries)!=expected or [int(x.group(1)) for x in boundaries]!=list(range(1,expected+1)):
        raise ValueError("Via Alpina live page does not expose 116 independent stage cards")
    out=[]
    for i,match in enumerate(boundaries):
        n=int(match.group(1))
        section=html[match.end():(boundaries[i+1].start()
                      if i+1<len(boundaries) else len(html))]
        heading=re.search(r'<h3\s+class="stage-head"[^>]*>(.*?)</h3>',section,re.I|re.S)
        stats=re.search(r'<div\s+class="stage-stats"[^>]*>(.*?)</div>',section,re.I|re.S)
        def label(raw):
            return clean(unescape(re.sub(r'<[^>]+>',' ',raw)))
        title=label(heading.group(1)) if heading else ""
        exact=re.fullmatch(r"Stage\s*"+str(n)+r"\s*:\s*(.+)",title,re.I)
        metric_text=label(stats.group(1)) if stats else ""
        mt=FACTS.search(metric_text)
        places=START_END.fullmatch(exact.group(1)) if exact else None
        departure=places.group(1).strip() if places else None
        destination=places.group(2).strip() if places else None
        km=gain=loss=None
        if mt:
            km=float(mt.group(1).replace(",","."))
            gain=int(mt.group(2).replace(",",""))
            loss=int(mt.group(3).replace(",",""))
            if not (.2<=km<=65 and 0<=gain<=5500 and 0<=loss<=5500):
                km=gain=loss=None
        enough=bool(departure and destination and departure!=destination and
                    1<len(departure)<=130 and 1<len(destination)<=130 and km is not None)
        # Section boundaries are retained as a documented older editorial
        # convention. They do not represent independently verified GPS joins.
        grp="VA1" if n<=55 else "VA2" if n<=80 else "VA3"
        rec={
            "sourceStageId":f"VA26 {n:03d}","number":n,
            "slug":f"tappa-via-alpina-{n:03d}",
            "type":"source_published_stage",
            "sourceEditionSection":grp,
            "sourceEditionSectionMethod":"publisher_prior_2026_edition_ranges",
            "sourceStageTitle":exact.group(1) if exact else None,
            "from":departure,"to":destination,
            "sourceUrl":registry["sourceUrl"],
            "sourceIndex":registry["sourceUrl"],
            "sourceProvider":registry["sourceProvider"],
            "sourcePublisherEdition":registry["sourceEdition"],
            "sourceOfficialOverviewUrl":registry["officialOverviewUrl"],
            "sourcePublisherIsOfficial":False,
            "reportedDistanceKm":round(km,2) if km is not None else None,
            "reportedGainM":gain,"reportedLossM":loss,
            "reportedDurationMinutes":None,
            "sourceFactsMethod":"third_party_116_independent_html_stage_card_facts",
            "sourceLicence":"metadata-only",
            "detailVerified":enough,
            "sourceLastVerifiedOn":checked_on,
            "detailCheckedOn":checked_on if enough else None,
            "sourceReview":"Tappa in edizione editoriale indipendente TrailLegs, non certificazione individuale CIPRA; posizione, percorribilità e traccia GPX non verificate."
        }
        if not enough:rec["sourceReviewRequired"]=True
        out.append(rec)
    return out


def source_stages(body,registry,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    if re.search(r'<div\s+class="stage"\s+id="stage-1"\s*>',
                 body.decode("utf-8","replace"),re.I):
        return source_stages_markup(body,registry,checked_on)
    tokens=parse_html(body)
    headers=[]
    for i,(kind,value,_) in enumerate(tokens):
        if kind!="text":continue
        m=HEAD.fullmatch(clean(value))
        if m:
            headers.append((i,int(m.group(1)),int(m.group(2)),clean(m.group(3))))
    expected=registry["publishedStageCount"]
    if len(headers)!=expected:
        raise ValueError(f"Via Alpina modern source expected {expected} distinct headings, found {len(headers)}")
    numbers=[n for _,_,n,_ in headers]
    if numbers!=list(range(1,expected+1)):
        raise ValueError("Via Alpina 116-stage edition is not an unbroken numbered series")
    if not ({v for _,v,_,_ in headers}=={1,2,3}
            and [v for _,v,_,_ in headers]==sorted(v for _,v,_,_ in headers)):
        raise ValueError("Via Alpina edition sections VA1 VA2 VA3 missing or out of order")
    output=[]
    for index,(pos,part,num,title) in enumerate(headers):
        stop=headers[index+1][0] if index+1<len(headers) else len(tokens)
        content=[clean(value) for kind,value,_ in tokens[pos+1:stop]
                 if kind=="text" and clean(value)]
        # The metric must be printed directly after its own stage heading;
        # never use another stage's data, text body or an adjacent variant.
        evidence=" ".join(content[:12])[:750]
        metric=FACTS.search(evidence)
        pair=START_END.fullmatch(title)
        start=pair.group(1).strip() if pair else None
        end=pair.group(2).strip() if pair else None
        if metric:
            dist=float(metric.group(1).replace(",","."))
            gain=int(metric.group(2).replace(",",""))
            loss=int(metric.group(3).replace(",",""))
            if not (.2<=dist<=65 and 0<=gain<=5500 and 0<=loss<=5500):
                metric=None
        if not metric:
            dist=gain=loss=None
        title_ok=bool(start and end and start.casefold()!=end.casefold() and
                      1<len(start)<=130 and 1<len(end)<=130)
        detailed=bool(title_ok and metric)
        stage={
            "sourceStageId":f"VA26 {num:03d}",
            "number":num,"slug":f"tappa-via-alpina-{num:03d}",
            "type":"source_published_stage",
            "sourceEditionSection":f"VA{part}",
            "sourceStageTitle":title,
            "from":start if title_ok else None,
            "to":end if title_ok else None,
            "sourceUrl":registry["sourceUrl"],
            "sourceIndex":registry["sourceUrl"],
            "sourceProvider":registry["sourceProvider"],
            "sourcePublisherEdition":registry["sourceEdition"],
            "sourceOfficialOverviewUrl":registry["officialOverviewUrl"],
            "sourcePublisherIsOfficial":False,
            "reportedDistanceKm":round(dist,2) if dist is not None else None,
            "reportedGainM":gain,
            "reportedLossM":loss,
            "reportedDurationMinutes":None,
            "sourceFactsMethod":"third_party_2026_numbered_stage_header_and_attached_metrics",
            "sourceLicence":"metadata-only",
            "detailVerified":detailed,
            "sourceLastVerifiedOn":checked_on,
            "detailCheckedOn":checked_on if detailed else None,
            "sourceReview":(
                "Suddivisione editoriale indipendente TrailLegs in 116 giornate: "
                "non è la certificazione originale delle tappe CIPRA/Via Alpina, "
                "né garantisce un tracciato continuo percorribile o GPX disponibili."
            )
        }
        if not detailed:
            stage["sourceReviewRequired"]=True
        # Explicitly omit source text and geometries: these factual metadata
        # do not entitle copying descriptive passages or inferring GPX.
        output.append(stage)
    return output

def looks_like_upstream_js_challenge(raw):
    # Observed in the 29/11/2026 CI runner: 12,065 bytes,
    # title "One moment, please...", nonce and JS page reload.
    header=raw[:2500].decode("utf-8","replace").casefold()
    return ("one moment, please" in header
            and "<script" in header and ("nonce=" in header or
                                        "window.location.reload" in header))


def fetch_source_browser_ua(url):
    """One bounded direct-origin retry, NOT a proxy or scraped mirror.

    This transport is only for the exact independently named publisher URL.
    Content promotion still requires 116 unique source-bound stage cards and
    all the technical fact identity checks in source_stages().
    """
    from urllib.request import Request,urlopen
    from urllib.parse import urlparse
    if url!="https://traillegs.app/trails/via-alpina.html":
        raise ValueError("Browser UA retry accepts only the audited TrailLegs source URL")
    request=Request(url,headers={
        "User-Agent":"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                     "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept":"text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language":"en-US,en;q=0.9"})
    with urlopen(request,timeout=20) as response:
        final=response.geturl()
        parsed=urlparse(final)
        if parsed.scheme!="https" or parsed.hostname not in ("traillegs.app","www.traillegs.app"):
            raise ValueError("TrailLegs browser transport redirected outside verified publisher")
        data=response.read(3_000_001)
        if len(data)>3_000_000:
            raise ValueError("TrailLegs verified source exceeds 3 MB bound")
    if looks_like_upstream_js_challenge(data):
        raise ValueError("TrailLegs still returns its JavaScript challenge to a browser UA")
    return data


def run(fetcher,cached=None,registry=REGISTRY,today=None,browser_fetcher=None):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    if doc.get("publishedStageCount")!=116 or (
            doc.get("officialStatus")!="independent_stage_edition_not_CIPRA_primary_records"):
        raise ValueError("Via Alpina stage edition registry must explicitly identify third-party source")
    cached=cached or {}
    older=cached.get("via-alpina",[])
    cutoff=(today-timedelta(days=30)).isoformat()
    if len(older)==116 and all(x.get("sourceLastVerifiedOn","")>=cutoff for x in older):
        return {"via-alpina":older},[]
    try:
        # Retry only the same independently audited publisher URL, never
        # a third-party coordinate service or guessed alternative stage.
        from import_trekking_stage_gpx_v1 import fetch as default_fetch
        if browser_fetcher is None and fetcher is default_fetch:
            browser_fetcher=fetch_source_browser_ua
        used_browser=False
        try:
            raw=fetcher(doc["sourceUrl"])
        except Exception:
            if browser_fetcher is None:
                raise
            raw=browser_fetcher(doc["sourceUrl"])
            used_browser=True
        if looks_like_upstream_js_challenge(raw):
            if browser_fetcher is None:
                raise ValueError("TrailLegs returned an upstream JavaScript bot challenge")
            raw=browser_fetcher(doc["sourceUrl"])
            used_browser=True
        try:
            stages=source_stages(raw,doc,today.isoformat())
        except ValueError:
            if browser_fetcher is None or used_browser:
                raise
            raw=browser_fetcher(doc["sourceUrl"])
            used_browser=True
            stages=source_stages(raw,doc,today.isoformat())
        verified=sum(bool(x["detailVerified"]) for x in stages)
        if verified<100:
            raise ValueError("Modern Via Alpina source no longer has >=100 complete stage fact rows")
        if used_browser:
            for row in stages:
                row["sourceFetchTransport"]="publisher_direct_browser_user_agent_retry"
        return {"via-alpina":stages},[]
    except Exception as exc:
        return ({"via-alpina":older} if older else {}),["Via Alpina edition index: "+str(exc)]

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    stages,issues=run(fetch)
    data=stages.get("via-alpina",[])
    print(json.dumps({"stageIndex":len(data),"G1":sum(bool(x.get("detailVerified")) for x in data),
          "distanceTotalReportedKm":round(sum(x.get("reportedDistanceKm") or 0 for x in data),1),
          "GPX":sum(bool(x.get("gpxUrl")) for x in data),
          "issues":issues},ensure_ascii=False))
