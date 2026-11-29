#!/usr/bin/env python3
"""VisitTrentino's 35 Peace Trail individual tour cards (Va' Sentiero edition).

Five editorial sections supply 26 independent tour links. The first eight
stages and final #35 have separately verified primary tour URLs. Each G1
requires independent source H1 with both endpoints plus stage-specific
narrative or technical facts. Historical itinerary alternatives and closures
remain source caveats, not current route/condition guarantees.
"""
from __future__ import annotations

from datetime import date,timedelta
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse
import json,re,unicodedata
from import_trekking_stage_gpx_v1 import parse_html,clean,verified_url
from import_pace_apt_gpx_v1 import augment as augment_official_apt

REGISTRY=Path(__file__).resolve().parent/"trekking_pace_35_sources_v1.json"
TOUR=re.compile(r"^/it/guida/(?:tour|attivita-outdoor/escursioni-a-tappe)/[a-z0-9-]+_tour_\d+/?$",re.I)

def norm(v):
    raw=unicodedata.normalize("NFKD",str(v or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(c for c in raw if not unicodedata.combining(c))).strip()

class H1(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.active=False;self.buffer=[];self.headings=[]
    def handle_starttag(self,tag,attrs):
        if tag=="h1":
            self.active=True;self.buffer=[]
    def handle_data(self,txt):
        if self.active:self.buffer.append(txt)
    def handle_endtag(self,tag):
        if tag=="h1" and self.active:
            self.headings.append(clean(" ".join(self.buffer)))
            self.active=False

def official_article_links(body,article):
    links=[]
    for kind,label,href in parse_html(body):
        if kind!="link" or norm(label)!="scopri il percorso":
            continue
        url=verified_url(article["sourceUrl"],href)
        p=urlparse(url)
        if p.hostname not in ("www.visittrentino.info","visittrentino.info") or (
                not TOUR.fullmatch(p.path)):
            continue
        if url not in links:links.append(url)
    expected=article["stageLinksExpected"]
    special=article.get("sourceExceptionalTour")
    # One publisher card is linked through a second official route alias
    # (stage 31); another has no stage number in its slug (stage 34).
    # Accept only the *exact* independently audited original tour ID if the
    # same link is demonstrably included in this article's own HTML.
    if special and len(links)==expected-1:
        id_suffix=special["sourceUrl"].rsplit("_tour_",1)[-1]
        candidates=set()
        for typ,label,href in parse_html(body):
            if typ!="link" or "_tour_"+id_suffix not in (href or ""):
                continue
            # The final original source card is linked under a descriptive
            # label in some publisher layouts, not literally "scopri il
            # percorso". The exact audited _tour_ ID is sufficient to
            # identify a source href here; the independent stage H1 and
            # narrative still must pass G1 before publication.
            original=verified_url(article["sourceUrl"],href)
            host=urlparse(original).hostname
            if host in ("www.visittrentino.info","visittrentino.info"):
                candidates.add(original)
        if len(candidates)==1:
            canonical=special["sourceUrl"]
            if canonical not in links:
                links.append(canonical)
    independently_linked = False
    if (special and article["trattaNumber"]==7 and
            special.get("number")==article["startNumber"]+expected-1 and
            len(links)==expected-1):
        # The last day of the 7th published area has an independently
        # audited primary VisitTrentino tour page, but that page's anchor
        # is absent from the HTML returned to automated clients. Preserve
        # its exact known source URL as an INDEX-ONLY candidate: a later
        # fetch of that standalone page still has to pass stage_facts()
        # (H1, both endpoints and substantive route text) for G1.
        candidate=verified_url(article["sourceUrl"],special["sourceUrl"])
        parsed=urlparse(candidate)
        if (parsed.hostname in ("www.visittrentino.info","visittrentino.info")
                and TOUR.fullmatch(parsed.path) and
                parsed.path.endswith("_tour_804030661") and
                candidate not in links):
            links.append(candidate)
            independently_linked=True
    if len(links)!=expected:
        raise ValueError(f"Sentiero della Pace Tratta {article['trattaNumber']} expected {expected} individual tour links, found {len(links)}")
    return [{
        "number":article["startNumber"]+i,
        "sourceUrl":url,
        "sourceIndex":article["sourceUrl"],
        "sourceTrattaNumber":article["trattaNumber"],
        "sourceEdition":"visittrentino_va_sentiero_2024",
        "sourceIndexQuality":("independently_audited_standalone_source_G0_pending_detail"
                              if independently_linked and i==expected-1
                              else "source_article_original_tour_link"),
    } for i,url in enumerate(links)]

def stage_endpoints(title):
    title=clean(title)
    title=re.sub(r"^(?:Sentiero\s+della\s+Pace\s*)","",title,flags=re.I)
    title=re.sub(r"^(?:#?\d{1,2}\s*[):]\s*|[-:]\s*)+","",title)
    title=re.sub(r"^[-–:]\s*","",title)
    # The publisher uses either Da, Dal, Dalla and a destination introduced
    # by a/al/alla. Splitting only at the *first* valid preposition avoids
    # guessing a third overnight place from narrative prose.
    m=re.fullmatch(r"(?:da|dal|dalla|dall')\s+(.+?)\s+(?:a|al|alla|all'|ai)\s+(.+)",title,re.I)
    if not m:
        return None,None
    fr,to=clean(m.group(1)),clean(m.group(2))
    return (fr,to) if 2<=len(fr)<=140 and 2<=len(to)<=140 else (None,None)

def stage_facts(raw,row,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    html=raw.decode("utf-8","replace")
    doc=H1();doc.feed(html)
    headings=[h for h in doc.headings if h]
    title=next((h for h in headings if
                "pace" in norm(h) or re.match(r"^#?\d{1,2}\s*[):]",h)),None)
    if not title:
        raise ValueError("Individual VisitTrentino card has no original route headline")
    heading_num=re.search(r"(?:pace\s+|^#?)(\d{1,2})\s*[):]",title,re.I)
    if heading_num and int(heading_num.group(1))!=row["number"]:
        raise ValueError("Individual VisitTrentino stage number differs from article's stage link")
    start,end=stage_endpoints(title)
    if not (start and end):
        raise ValueError("Individual VisitTrentino tour title does not independently name two endpoints")
    tokens=parse_html(raw)
    text=" ".join(unescape(x) for kind,x,_ in tokens if kind=="text")
    begin=text.find(title)
    route=text[max(0,begin):]
    route=route.split("Organizza la tua vacanza",1)[0]
    route=route[:11000]
    # A stage's own route narrative is necessary, because the parent
    # article headline alone must not become a thin SEO dossier.
    if len(route)<240 or (norm(start).split()[0] not in norm(route)
                          and norm(end).split()[0] not in norm(route)):
        raise ValueError("Individual tour has no substantive independent route content")
    def metric(regex):
        match=re.search(regex,route,re.I)
        return float(match.group(1).replace(",",".")) if match else None
    km=metric(r"\bDistanza\s*(\d+(?:[.,]\d+)?)\s*km\b")
    gain=metric(r"\bSalita\s*(\d{1,5})\s*m\b")
    loss=metric(r"\bDiscesa\s*(\d{1,5})\s*m\b")
    t=re.search(r"\bDurata\s*(\d{1,2}):([0-5]\d)\s*h\b",route,re.I)
    mins=60*int(t.group(1))+int(t.group(2)) if t else None
    if km is not None and not (.2<=km<=65):km=None
    if gain is not None and gain>7000:gain=None
    if loss is not None and loss>7000:loss=None
    if mins is not None and not (10<=mins<=1800):mins=None
    # Only explicitly published geography terms, not proximity queries.
    places=[]
    for marker in re.findall(
        r"\b(?:Rifugio|Bivacco|Forcella|Passo|Monte|Malga|Forte|Lago|Bocca|Valle)\s+"
        r"[A-ZÀ-Ú][\wÀ-ÿ'\-]*(?:\s+[A-ZÀ-Ú][\wÀ-ÿ'\-]*){0,3}",route):
        if norm(marker) not in (norm(start),norm(end)) and marker not in places:
            places.append(marker)
        if len(places)>=12:break
    summary=(f"La tappa collega {start} a {end}."
             +(" La descrizione pubblicata da VisitTrentino cita, lungo questo "
                f"attraversamento, {', '.join(places[:7])}."
                if places else
                " La scheda originale documenta i passaggi da verificare prima della partenza."))
    links=set()
    for kind,label,href in tokens:
        if kind!="link" or ".gpx" not in (href or "").lower():
            continue
        url=verified_url(row["sourceUrl"],href)
        if urlparse(url).path.lower().endswith(".gpx"):
            links.add(url)
    record={
        **row,"sourceStageId":f"SDP {row['number']:02d}",
        "slug":f"tappa-sentiero-pace-{row['number']:02d}",
        "type":"source_published_stage",
        "sourceProvider":"VisitTrentino / Va' Sentiero",
        "sourceLicence":"metadata-only",
        "sourceStageTitle":title,"from":start,"to":end,
        "reportedDistanceKm":round(km,2) if km is not None else None,
        "reportedDurationMinutes":mins,
        "reportedGainM":int(gain) if gain is not None else None,
        "reportedLossM":int(loss) if loss is not None else None,
        "sourceIntermediatePlaces":places,
        "sourceRouteSummaryIt":summary,
        "sourceFactsMethod":"visittrentino_independent_tour_card_route_description",
        "detailVerified":True,"detailCheckedOn":checked_on,
        "sourceReview":"La guida ricognita Va' Sentiero comprende varianti rispetto al percorso storico del Sentiero della Pace. Le condizioni di sicurezza e l'apertura dei rifugi vanno verificate presso le fonti locali.",
    }
    if row["number"] in (29,30,31):
        record["sourceAlternateHistoricalAlignmentReview"]="Nel Lagorai la traccia VisitTrentino può divergere dal Sentiero della Pace storico: non dichiarare equivalente il percorso originario."
    if len(links)==1:
        record["gpxUrl"]=next(iter(links))
    return record

def run(fetcher,cached=None,registry=REGISTRY,today=None,max_new_details=35):
    today=today or date.today()
    data=json.loads(Path(registry).read_text(encoding="utf-8"))
    if data.get("officialMainStages")!=35 or 8+sum(
            a["stageLinksExpected"] for a in data["articles"])+1!=35:
        raise ValueError("Sentiero della Pace source registry must have exactly 35 stage slots")
    previous={s["sourceStageId"]:s for s in (cached or {}).get(data["trekSlug"],[])}
    issues=[]
    indexed=[*data["firstStages"]]
    for article in data["articles"]:
        try:indexed.extend(official_article_links(fetcher(article["sourceUrl"]),article))
        except Exception as exc:
            issues.append("Sentiero Pace article "+str(article["trattaNumber"])+": "+str(exc))
    indexed.append(data["finalStage"])
    if len(indexed)!=35:
        issues.append("Sentiero Pace: article source links incomplete, preserving G1 cache")
    cached_urls={x["sourceUrl"] for x in indexed}
    stored=dict(previous)
    attempted=0
    cutoff=(today-timedelta(days=60)).isoformat()
    for item in indexed:
        sid=f"SDP {item['number']:02d}"
        prior=previous.get(sid,{})
        if (prior.get("detailVerified") and prior.get("sourceUrl")==item["sourceUrl"] and
            prior.get("detailCheckedOn","")>=cutoff):
            continue
        if attempted>=max_new_details:
            continue
        attempted+=1
        try:
            enriched=stage_facts(fetcher(item["sourceUrl"]),item,today.isoformat())
            enriched,apt_issue=augment_official_apt(enriched,fetcher,checked_on=today.isoformat())
            if apt_issue:issues.append(apt_issue)
            stored[sid]={**prior,**enriched}
        except Exception as exc:
            issues.append(sid+": "+str(exc))
            # For the four identified official APT routes, verify an
            # independently published H1, technical panel and original GPX.
            # Do not attempt a guessed provider source for any other stage.
            fallback={**item,"sourceStageId":sid,
                      "slug":f"tappa-sentiero-pace-{item['number']:02d}",
                      "sourceProvider":"VisitTrentino / Va' Sentiero"}
            try:
                alternative,apt_issue=augment_official_apt(
                    fallback,fetcher,checked_on=today.isoformat())
                if alternative.get("detailVerified"):
                    stored[sid]={**prior,**alternative}
                if apt_issue:issues.append(apt_issue)
            except Exception as companion:
                issues.append(sid+": APT fallback rejected: "+str(companion))
    return ({data["trekSlug"]:sorted(stored.values(),key=lambda r:r["number"])}
            if stored else {}),issues

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    result,issues=run(fetch)
    rows=result.get("sentiero-della-pace-trentino",[])
    print(json.dumps({"G1":sum(bool(s.get("detailVerified")) for s in rows),
         "indexed":len(rows),"gpx":sum(bool(s.get("gpxUrl")) for s in rows),
         "issues":issues[:20]},ensure_ascii=False))
