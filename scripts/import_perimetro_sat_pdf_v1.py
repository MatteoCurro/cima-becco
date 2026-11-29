#!/usr/bin/env python3
"""SAT 150anni Perimetro del Trentino: 50 original PDF stage facts.

A source stage is G1 only after the *original independently linked PDF* yields
its number, names and tabulated distance/time. Eighteen "tratte" are groups,
not stages. No GPX is synthesized. Internet/anti-bot outages preserve cache.
"""
from __future__ import annotations
from concurrent.futures import ThreadPoolExecutor,as_completed
from datetime import date,timedelta
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse
import json,re,unicodedata
from import_trekking_stage_gpx_v1 import parse_html,clean,verified_url

ROOT=Path(__file__).resolve().parents[1]
REGISTRY=ROOT/"scripts"/"trekking_perimetro_sat_pdf_sources_v1.json"
BASE="https://www.sat.tn.it"
SECTION_RX=re.compile(r"^Tratta\s*(1[0-8]|[1-9])\s*[–-]",re.I)
PDF_ALLOWED=re.compile(r"^/wp-content/uploads/20\d\d/(?:0?[1-9]|1[012])/.+\.pdf$",re.I)
TITLE_RX=re.compile(r"Tappa\s*(\d{1,2})\s*[•:–-]\s*([^\n]{5,150})",re.I)

def norm(value):
    t=unicodedata.normalize("NFKD",str(value or "")).casefold()
    return re.sub(r"[^a-z0-9]+"," ","".join(x for x in t if not unicodedata.combining(x))).strip()

def source_sections(page,source):
    """Find exactly one official link per numbered 'Tratta', never infer URLs."""
    listing={}
    for kind,label,href in parse_html(page):
        if kind!="link":continue
        m=SECTION_RX.match(clean(label))
        if not m:continue
        n=int(m.group(1))
        url=verified_url(source,href)
        dest=urlparse(url)
        if dest.hostname not in ("www.sat.tn.it","sat.tn.it") or not (
                dest.path.startswith("/sat/evoluzione-e-storia/150sat/trekking-perimetro-del-trentino/tratta-")):
            continue
        if n in listing and listing[n]!=url:
            raise ValueError(f"Perimetro Tratta {n} has multiple inconsistent official URLs")
        listing[n]=url
    if set(listing)!=set(range(1,19)):
        raise ValueError("Perimetro source does not document 18 uniquely named Tratta links")
    return listing

def verified_sections_snapshot(doc,today):
    """Recover exact official Tratta URLs, never PDF or guessed stage IDs.

    SAT occasionally serves a JS challenge to Actions despite the original
    18-page navigation being publicly available. A fresh independently
    audited URL table preserves source discovery without pretending the
    index was fetched or that any source PDF has been inspected.
    """
    audit=doc.get("originalTrattaSourceIndexAudit") or {}
    if (audit.get("method")!="independently_verified_exact_labeled_navigation_links"
            or audit.get("sourceUrl")!=doc.get("sourceFirstTrattaUrl")):
        raise ValueError("No independently audited SAT Tratta source index")
    last=date.fromisoformat(audit["checkedOn"])
    if last>today or (today-last).days>180:
        raise ValueError("SAT audited Tratta source index has expired")
    urls=doc.get("originalTrattaUrls") or {}
    if len(urls)!=18 or set(urls)!=set(map(str,range(1,19))):
        raise ValueError("SAT index snapshot missing one of 18 labeled Tratte")
    prefix="/sat/evoluzione-e-storia/150sat/trekking-perimetro-del-trentino/"
    found={}
    for n in range(1,19):
        url=urls[str(n)]
        part=urlparse(url)
        if (part.scheme!="https" or part.hostname not in ("www.sat.tn.it","sat.tn.it")
                or part.query or part.fragment or not part.path.startswith(prefix)
                or not re.fullmatch(r"tratta-"+str(n)+r"-[a-z0-9-]+/",part.path[len(prefix):])):
            raise ValueError("SAT Tratta "+str(n)+" URL fails exact identity/host checks")
        found[n]=url
    if len(set(found.values()))!=18:
        raise ValueError("SAT source index contains repeated Tratta URL")
    return found


def pdf_links(raw,section_url):
    """Each Tratta source page displays 1+ 'Scarica la scheda' PDF links."""
    links=[]
    for kind,label,href in parse_html(raw):
        if kind!="link" or "scarica la scheda" not in clean(label).casefold():
            continue
        url=verified_url(section_url,href)
        p=urlparse(url)
        if p.hostname not in ("www.sat.tn.it","sat.tn.it") or not PDF_ALLOWED.fullmatch(p.path):
            continue
        if url not in links:links.append(url)
    if not links:
        raise ValueError("No original SAT PDF stage sheet in this Tratta page")
    return links

def verified_pdf_href_snapshot(doc,tratta,today):
    """Use exact original 'Scarica la scheda' SAT hrefs only when independently
    audited and fresh. This source link record is never a PDF parsing result.
    Every individual PDF still must be retrieved and validated to become G1.
    """
    audit=doc.get("originalPdfStageUrlAudit") or {}
    if audit.get("method")!="exact_original_SAT_Scarica_la_scheda_href_audit":
        raise ValueError("No independently audited SAT original PDF href index")
    checked=date.fromisoformat(audit["checkedOn"])
    if checked>today or (today-checked).days>180:
        raise ValueError("Original SAT PDF href index expired")
    groups=doc.get("originalPdfUrlsByTratta") or {}
    if len(groups)!=18 or set(groups)!=set(map(str,range(1,19))):
        raise ValueError("Original SAT PDF index is missing 18 Tratte")
    allurls=[];identities={}
    for n in range(1,19):
        urls=groups[str(n)]
        if not isinstance(urls,list) or not urls:
            raise ValueError("Original SAT PDF index lacks Tratta "+str(n))
        if len(urls)!=len(set(urls)):
            raise ValueError("Original SAT PDF href repeated within one Tratta")
        for url in urls:
            parsed=urlparse(url)
            match=re.fullmatch(r"Tappa-(\d{1,2})-perimetro-del-trentino(?:-1)?\.pdf",parsed.path.rsplit("/",1)[-1],re.I)
            if (parsed.scheme!="https" or parsed.hostname not in ("www.sat.tn.it","sat.tn.it")
                    or parsed.query or parsed.fragment or not PDF_ALLOWED.fullmatch(parsed.path)
                    or not match or not (1<=int(match.group(1))<=50)):
                raise ValueError("Original SAT PDF source href fails independent host/stage identity")
            stage=int(match.group(1))
            if stage in identities and identities[stage]!=url:
                raise ValueError("Original SAT Tappa "+str(stage)+" has divergent PDF source URLs")
            identities[stage]=url
            allurls.append(url)
    if set(identities)!=set(range(1,51)) or len(allurls)!=51:
        raise ValueError("Original SAT PDF source index is not 50 unique stages/51 original links")
    duplicates={n:sum(1 for url in allurls if url==href)
                for n,href in identities.items() if allurls.count(href)>1}
    if duplicates!={6:2}:
        raise ValueError("Only original SAT Tappa 6 may occur in two Tratte")
    return groups[str(tratta)]


def extract_pdf(raw):
    if not raw.startswith(b"%PDF"):
        raise ValueError("SAT stage link is not a genuine PDF")
    if len(raw)>5_500_000:
        raise ValueError("SAT stage PDF byte count exceeds validation bound")
    try:
        from pypdf import PdfReader
        doc=PdfReader(BytesIO(raw),strict=False)
        if len(doc.pages)<1 or len(doc.pages)>9:
            raise ValueError("Unexpected page count in SAT stage source PDF")
        text="\n".join((p.extract_text(extraction_mode="layout") or "") for p in doc.pages[:2])
        if not text.strip():
            text="\n".join((p.extract_text() or "") for p in doc.pages[:2])
    except ImportError as exc:
        raise ValueError("pypdf missing from official-stage runner dependencies") from exc
    if not text or len(text)<170:
        raise ValueError("Empty or extremely short PDF text; source may be scanned")
    return text

def stage_from_pdf(text,url,tratta,checked_on=None):
    checked_on=checked_on or date.today().isoformat()
    header=TITLE_RX.search(text)
    if not header:
        raise ValueError("SAT PDF lacks explicitly numbered and named stage title")
    n=int(header.group(1))
    if not 1<=n<=50:
        raise ValueError("SAT PDF stage number is out of original source range")
    title=clean(header.group(2))
    # Subtitle may contain multiple dashes; reject ambiguous end names, do
    # not promote unnamed tappa on the strength of its number alone.
    pair=re.split(r"\s+[–—-]\s+",title,maxsplit=1)
    if len(pair)!=2 or not all(2<=len(clean(x))<=115 for x in pair):
        raise ValueError("SAT PDF stage has ambiguous departure/arrival in original heading")
    start,end=[clean(x) for x in pair]
    # Original SAT sheets differ in layout: many place the technical
    # locality/distance/time table AFTER the narrative and "Particolarità".
    # Never assume the numbers are in the first paragraph. Identify the
    # source's explicitly labeled LOCALITA/QUOTA/LUNGHEZZA/ORE table instead.
    lines=text.splitlines()
    headers=[i for i,line in enumerate(lines) if
             "localita" in norm(line) and "quota" in norm(line)
             and "lunghezza" in norm(line) and "ore" in norm(line)]
    if not headers:
        raise ValueError("No SAT source technical locality/time table header")
    candidates=[]
    totals_rx=re.compile(r"(?:Totale\\s*)?(\\d{1,3}(?:\\.\\d{3})+|\\d{4,5})\\s+(\\d{1,2})\\.(\\d{2})",re.I)
    technical=[]
    for index in headers:
        table=[]
        for line in lines[index+1:index+85]:
            value=clean(line)
            if (not value or
                    (re.search(r"\\b(?:Particolarit[àa]|Descrizione\\s+percorso)\\s*:",value,re.I) and table)):
                break
            table.append(value)
            m=totals_rx.fullmatch(value)
            if m and int(m.group(3))<60:
                meters=int(m.group(1).replace(".",""))
                minutes=int(m.group(2))*60+int(m.group(3))
                if 300<=meters<=55000 and 10<=minutes<=1500:
                    candidates.append((meters,minutes))
                    # Keep only the source technical rows, not the narrative
                    # or a second, unrelated route's values.
                    technical.extend(table)
                    break
    if not candidates:
        raise ValueError("No exact distance/time summary total in SAT PDF technical panel")
    if len(set(candidates))!=1:
        raise ValueError("Conflicting technical totals in original SAT stage PDF")
    meters,minutes=candidates[0]
    intermediate=[]
    for line in technical:
        m=re.match(r"^(.{3,110}?)\\s+(\\d{2,4})\\s+(?:(?://|[A-Za-z]?\\d{3}[A-Za-z]?))\\s+(?://|\\d{1,3}(?:\\.\\d{3})*|\\d{2,5})\\s*(?:\\d+\\.\\d{2})?\\s*$",line)
        if not m:continue
        place=clean(m.group(1))
        if place and norm(place) not in (norm(start),norm(end)) and place not in intermediate:
            intermediate.append(place)
    return {
        "sourceStageId":f"PDT {n:02d}","number":n,
        "slug":f"tappa-perimetro-{n:02d}",
        "type":"source_published_stage",
        "from":start,"to":end,
        "sourceTrattaNumber":tratta,
        "sourceUrl":url,
        "sourceProvider":"SAT — 150 anni, Perimetro del Trentino",
        "sourceLicence":"metadata-only",
        "sourceFactsMethod":"original_SAT_numbered_PDF_table_total",
        "reportedDistanceKm":round(meters/1000,3),
        "reportedDurationMinutes":minutes,
        "reportedGainM":None,"reportedLossM":None,
        "sourceIntermediatePlaces":intermediate[:24],
        "sourceRouteSummaryIt":(
            f"Da {start} a {end}."+
            (" Le località della tabella SAT includono "+", ".join(intermediate[:9])+"."
             if intermediate else
             " Distanza e durata sono riportate nel riepilogo tecnico della scheda SAT.")
        ),
        "sourceReview":"La scheda SAT documenta il percorso nel 2022: non certifica condizioni attuali, collegamenti di grafo, apertura di rifugi o pernottamenti.",
        "sourceDataCheckedOn":checked_on,
        "detailVerified":True,"detailCheckedOn":checked_on
    }

def run(fetcher,cached=None,registry=REGISTRY,today=None,max_new_pdfs=50):
    today=today or date.today()
    doc=json.loads(Path(registry).read_text(encoding="utf-8"))
    if doc["publishedMainStages"]!=50 or doc["publishedSections"]!=18:
        raise ValueError("Expected original SAT 50-stage/18-Tratta source edition")
    slug=doc["trekSlug"]
    old={r["sourceStageId"]:r for r in (cached or {}).get(slug,[])}
    stored=dict(old)
    issues=[]
    try:
        sections=source_sections(fetcher(doc["sourceFirstTrattaUrl"]),
                                 doc["sourceFirstTrattaUrl"])
    except Exception as exc:
        issues.append("Perimetro live Tratta index unavailable: "+str(exc))
        try:
            sections=verified_sections_snapshot(doc,today)
            issues.append("Perimetro Tratta index recovered from dated exact SAT source hrefs; "
                          "individual PDF details remain mandatory")
        except Exception as snapshot_exc:
            issues.append("Perimetro source URL snapshot rejected: "+str(snapshot_exc))
            return ({slug:sorted(old.values(),key=lambda r:r["number"])}
                    if old else {}),issues
    pending=[]
    for number,url in sections.items():
        try:
            links=pdf_links(fetcher(url),url)
            # Reconcile all genuinely parsed source hrefs with the
            # independently audited original link set, never silently
            # accept a changed filename as the same stage.
            if doc.get("originalPdfUrlsByTratta"):
                expected=verified_pdf_href_snapshot(doc,number,today)
                if set(links)!=set(expected):
                    raise ValueError("Original SAT Tratta PDF links changed from checked source index")
            pending.extend((number,link) for link in links)
        except Exception as exc:
            issues.append(f"Perimetro Tratta {number}: "+str(exc))
            try:
                exact=verified_pdf_href_snapshot(doc,number,today)
                pending.extend((number,link) for link in exact)
                issues.append(f"Perimetro Tratta {number}: exact original PDF hrefs "
                              "recovered from dated source-link audit; PDF G1 not assumed")
            except Exception as audit_exc:
                issues.append(f"Perimetro Tratta {number}: source PDF href audit rejected: "
                              +str(audit_exc))
    pending=list(dict.fromkeys(pending))
    # Dedupe source hrefs across Tratta pages. A source PDF must never
    # silently acquire a made-up stage ID based on its filename.
    seenurl=set()
    pending=[(tratta,url) for tratta,url in pending
             if not (url in seenurl or seenurl.add(url))]
    deferred=0
    cutoff=(today-timedelta(days=180)).isoformat()
    attempted=0
    for tratta,url in pending:
        if any(row.get("sourceUrl")==url and row.get("detailVerified") and
                row.get("detailCheckedOn","")>=cutoff for row in stored.values()):
            continue
        if attempted>=max_new_pdfs:
            deferred+=1
            continue
        attempted+=1
        try:
            parsed=stage_from_pdf(extract_pdf(fetcher(url)),url,tratta,
                                  today.isoformat())
            sid=parsed["sourceStageId"]
            older=stored.get(sid)
            if older and older.get("sourceUrl")!=url and older.get("detailVerified"):
                raise ValueError("Duplicate PDF stage ID assigned to divergent source URLs")
            stored[sid]={**(older or {}),**parsed}
        except Exception as exc:
            issues.append(url+": "+str(exc))
    return ({slug:sorted(stored.values(),key=lambda r:r["number"])}
            if stored else {}),issues

if __name__=="__main__":
    from import_trekking_stage_gpx_v1 import fetch
    items,errors=run(fetch)
    stages=items.get("perimetro-del-trentino",[])
    print(json.dumps({"G1":sum(bool(x.get("detailVerified")) for x in stages),
         "sourcePdfStages":len(stages),
         "totalKm":round(sum(x.get("reportedDistanceKm") or 0 for x in stages),2),
         "errors":errors[:14]},ensure_ascii=False))
