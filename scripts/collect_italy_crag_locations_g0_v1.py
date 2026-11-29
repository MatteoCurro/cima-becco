#!/usr/bin/env python3
"""Nationwide crag name/location evidence from public web listings, G0 ONLY.

One complete, bounded operation. No route text, photos, topos, comments,
descriptions, source database export, or canonical publication. Robots policy
and source permission are checked; failure is reported, never bypassed.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
import math
import re
from pathlib import Path
import threading
import time
from urllib.parse import urlparse, urlunparse, urljoin, parse_qs
from urllib import robotparser

import requests
from bs4 import BeautifulSoup

BASE = "https://crag.guide"
INDEX = BASE + "/countries/italy"
USER_AGENT = "CimaBeccoResearch/0.1 (+https://github.com/MatteoCurro/cima-becco; name-coordinate-reconciliation-only)"
CRAG_PATH = re.compile(r"^/crags/[a-z0-9][a-z0-9/_-]*$", re.I)
COUNTRY_COUNT = re.compile(r"([\d,\.]+)\s+crags?\s+with", re.I)
LOC = re.compile(r"\bCoordinates\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\b", re.I)
IT_BOUNDS = (35, 48, 6, 19.5)
OUTPUT_SCHEMA = "cimabecco.external-crag-location-inventory.g0.v1"


class SourceBlocked(RuntimeError):
    pass


class RateGate:
    def __init__(self, seconds):
        self.interval = seconds
        self.lock = threading.Lock()
        self.next_at = 0.0

    def delay(self):
        with self.lock:
            now = time.monotonic()
            delay = max(0.0, self.next_at - now)
            self.next_at = max(now, self.next_at) + self.interval
        if delay > 0:
            time.sleep(delay)


def require_source_url(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "crag.guide":
        raise SourceBlocked(f"Unapproved network destination: {parsed.netloc}")
    if parsed.username or parsed.password or parsed.fragment:
        raise SourceBlocked("Unsafe URL")
    return url


def robots_policy():
    response = requests.get(BASE + "/robots.txt", timeout=25,
                            headers={"User-Agent":USER_AGENT},
                            allow_redirects=False)
    # A 404 is a normal response meaning no robots.txt is published.
    if response.status_code == 404:
        return None, "robots_not_published_404"
    if response.status_code != 200:
        raise SourceBlocked(f"Cannot verify robots.txt: HTTP {response.status_code}")
    rp = robotparser.RobotFileParser()
    rp.parse(response.text.splitlines())
    for url in (INDEX, BASE + "/crags/rocca-pendice"):
        if not rp.can_fetch(USER_AGENT, url):
            raise SourceBlocked(f"robots.txt disallows {url}")
    return rp, "robots_allow"


class Reader:
    def __init__(self, gate, policy):
        self.gate, self.policy = gate, policy

    def html(self, url):
        require_source_url(url)
        if self.policy is not None and not self.policy.can_fetch(USER_AGENT,url):
            raise SourceBlocked(f"robots.txt disallows {url}")
        failures=[]
        for attempt in range(3):
            self.gate.delay()
            try:
                response=requests.get(
                    url, timeout=(8,35),
                    headers={"User-Agent":USER_AGENT,"Accept":"text/html"},
                    allow_redirects=False)
                if response.status_code in (403, 401, 429, 451):
                    raise SourceBlocked(f"Access restricted HTTP {response.status_code}: {url}")
                if response.status_code in (301,302,303,307,308):
                    location=response.headers.get("Location")
                    if not location:
                        raise SourceBlocked("Unusable redirect")
                    redirect=require_source_url(urljoin(url,location))
                    if self.policy is not None and not self.policy.can_fetch(
                            USER_AGENT,redirect):
                        raise SourceBlocked("Redirect target disallowed")
                    return self.html(redirect)
                if response.status_code == 404:
                    return None
                if response.status_code >= 500:
                    raise requests.RequestException(f"Transient HTTP {response.status_code}")
                response.raise_for_status()
                if "html" not in response.headers.get("Content-Type","").lower():
                    raise SourceBlocked("Unexpected non-HTML response")
                if len(response.content)>2_000_000:
                    raise SourceBlocked("Unexpectedly huge page")
                return response.text
            except SourceBlocked:
                raise
            except requests.RequestException as exc:
                failures.append(str(exc)[:160])
                if attempt < 2:
                    time.sleep(1.5*(attempt+1))
        raise RuntimeError(f"Source temporarily inaccessible {url}: {failures}")


def listing(page_html):
    soup = BeautifulSoup(page_html,"html.parser")
    text = soup.get_text(" ",strip=True)
    match = COUNTRY_COUNT.search(text)
    count=int(match.group(1).replace(",","").replace(".","")) if match else None
    urls=set()
    for a in soup.find_all("a",href=True):
        parsed=urlparse(urljoin(BASE,a["href"]))
        if parsed.scheme!="https" or parsed.netloc!="crag.guide":
            continue
        if CRAG_PATH.fullmatch(parsed.path.rstrip("/")):
            urls.add(BASE+parsed.path.rstrip("/"))
    return sorted(urls),count


def location_from_page(html):
    soup=BeautifulSoup(html,"html.parser")
    title=soup.find("h1")
    name=title.get_text(" ",strip=True) if title else None
    if name:
        name=re.sub(r"\s+climbing\s*$","",name,flags=re.I).strip()
    if not name or len(name)>180:
        name=None
    text=soup.get_text(" ",strip=True)
    match=LOC.search(text)
    if match:
        lat,lon=float(match.group(1)),float(match.group(2))
        if IT_BOUNDS[0]<=lat<=IT_BOUNDS[1] and IT_BOUNDS[2]<=lon<=IT_BOUNDS[3]:
            return name,{"lat":lat,"lon":lon},"crag_information_coordinates"
    # JSON-LD is explicitly factual geolocation, never a parking point.
    for tag in soup.find_all("script",type="application/ld+json"):
        try:
            payload=json.loads(tag.string or tag.get_text())
        except (ValueError,TypeError):
            continue
        objects=payload if isinstance(payload,list) else [payload]
        for obj in objects:
            if not isinstance(obj,dict):
                continue
            geo=obj.get("geo")
            if not isinstance(geo,dict):
                continue
            try:
                lat,lon=float(geo["latitude"]),float(geo["longitude"])
            except (ValueError,TypeError,KeyError):
                continue
            if IT_BOUNDS[0]<=lat<=IT_BOUNDS[1] and IT_BOUNDS[2]<=lon<=IT_BOUNDS[3]:
                return name,{"lat":lat,"lon":lon},"json_ld_geo"
    return name,None,"not_found_no_parking_fallback"


def fetch_record(url, reader):
    html=reader.html(url)
    if html is None:
        return {"sourceId":"cragguide:"+urlparse(url).path,
                "sourceUrl":url,"name":None,"point":None,
                "status":"not_found_404"}
    name,point,method=location_from_page(html)
    return {
        "sourceId":"cragguide:"+urlparse(url).path,
        "sourceUrl":url,"name":name,"point":point,
        "pointMethod":method,
        "status":"located" if point and name else (
            "missing_name" if not name else "missing_coordinates"),
        "sourceProvider":"crag.guide",
        "sourceFields":["name","coordinates"],
        "qualityGate":"G0",
        "canonicalId":None,
        "seoIndexable":False,
    }


def national(reader, max_workers=3, min_source_count=1500):
    first_html=reader.html(INDEX)
    if first_html is None:
        raise RuntimeError("Italian source index inaccessible")
    found,count=listing(first_html)
    if not count or count<min_source_count or count>10000:
        raise RuntimeError(f"Source Italy count invalid ({count})")
    page_count=math.ceil(count/100)
    if not (15<=page_count<=100):
        raise RuntimeError(f"Unexpected pagination {page_count}")
    all_urls=set(found)
    stats=[]
    stats.append({"page":1,"links":len(found)})
    for page in range(2,page_count+1):
        html=reader.html(INDEX+"?page="+str(page))
        if html is None:
            raise RuntimeError(f"Missing national index page {page}")
        links,declared=listing(html)
        if declared is not None and abs(declared-count)>100:
            raise RuntimeError("National index changed materially during crawl")
        if not links:
            raise RuntimeError(f"No crag links in national index page {page}")
        all_urls.update(links)
        stats.append({"page":page,"links":len(links)})
    urls=sorted(all_urls)
    if len(urls)<min_source_count or len(urls)<0.90*count:
        raise RuntimeError(f"National link census incomplete: {len(urls)} of {count}")
    records=[]
    errors=[]
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        pending={executor.submit(fetch_record,url,reader):url for url in urls}
        for fut in as_completed(pending):
            url=pending[fut]
            try:
                records.append(fut.result())
            except SourceBlocked:
                raise
            except (ValueError,RuntimeError,requests.RequestException) as exc:
                errors.append({"sourceUrl":url,"reason":str(exc)[:180]})
    records.sort(key=lambda r:r["sourceId"])
    with_position=sum(r.get("point") is not None for r in records)
    with_name=sum(bool(r.get("name")) for r in records)
    if len(errors)>max(25,int(len(urls)*0.02)):
        raise RuntimeError(f"Excessive source HTTP failures ({len(errors)})")
    # Coordinates are genuinely absent in many public crag sheets. This is
    # a measured source limitation, not a reason to discard the names.
    if with_name < 0.90*len(urls):
        raise RuntimeError(f"Poor crag name extraction {with_name}/{len(urls)}")
    return records, {
        "indexReportedCrags":count,
        "indexPageCount":page_count,
        "indexCensusLinks":len(urls),
        "indexPages":stats,
        "detailsFetched":len(records),
        "coordinatesFound":with_position,
        "coordinateCoverageFraction":round(with_position/len(urls),4),
        "namesFound":with_name,
        "sourceLocationMissingMayBeRecoveredFromExactOSMName": True,
        "missingOrUnavailable":len(urls)-with_position,
        "sourceCoordinatesNeverInventedOrTakenFromParking": True,
        "fetchErrors":errors[:100],
        "uniqueSourceIds":len({r["sourceId"] for r in records}),
    }


def run(output, *, spacing=0.28, workers=3, minimum=1500):
    if output.exists():
        raise FileExistsError("Never overwrite existing national evidence")
    policy,robot_status=robots_policy()
    reader=Reader(RateGate(spacing),policy)
    records,stats=national(reader,max_workers=workers,min_source_count=minimum)
    audit={
        "schema":OUTPUT_SCHEMA,
        "retrievedAtUtc":datetime.now(timezone.utc).isoformat(),
        "provider":"crag.guide",
        "providerBase":BASE,
        "sourceLocation":"https://crag.guide/countries/italy",
        "robotsPolicy":robot_status,
        "purpose":"Source-only identity reconciliation (G0); not licensed for republication",
        "usageScope":"Only crag display names, latitude/longitude, and source URLs",
        "licenseStatus":"not_verified_no_publication",
        "siteRecords":records,
        "sourceAudit":stats,
        "seoIndexable":False,
        "canonicalSitesCreated":0,
        "readOnly":True,
    }
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(audit,ensure_ascii=False,indent=2)+"\n",
                      encoding="utf8")
    return audit


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--spacing",type=float,default=0.28)
    p.add_argument("--workers",type=int,default=3)
    a=p.parse_args()
    if not 0.25<=a.spacing<=8 or not 1<=a.workers<=4:
        raise SystemExit("Out-of-range crawl rate")
    r=run(a.output,spacing=a.spacing,workers=a.workers)
    print(json.dumps({"sourceAudit":r["sourceAudit"],
                      "status":"g0_source_only_not_licensed_to_publish"},
                     ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
