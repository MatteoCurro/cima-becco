#!/usr/bin/env python3
"""Bounded, advertised official feed audit for all currently published CAI G2.

Detect RSS/Atom links from each *verified section homepage*. Never guess feed
URLs, collect source HTML, bodies, images, enrolment details or infer events
from a publication date. Source may be temporarily offline; preserve G2
identity and current board rather than failing all source coverage.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.error import HTTPError, URLError

try:
    from scripts.enrich_cai_history_board_g2_v1 import fetch_official, site_scope
    from scripts.import_cai_board_v1 import fetch as fetch_feed, parse_feed
except ModuleNotFoundError:
    from enrich_cai_history_board_g2_v1 import fetch_official, site_scope
    from import_cai_board_v1 import fetch as fetch_feed, parse_feed


class OfficialFeedLinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.candidates=[]
    def handle_starttag(self, tag, attrs):
        if tag!="link":
            return
        fields=dict(attrs)
        if (fields.get("rel","").lower()=="alternate"
                and fields.get("type","").lower() in {
                    "application/rss+xml", "application/atom+xml",
                    "application/rdf+xml"
                } and isinstance(fields.get("href"),str)):
            self.candidates.append(fields["href"])


def advertised_feed_urls(html, verified_url):
    if not isinstance(html,str):
        html=html.decode("utf-8","replace")
    parser=OfficialFeedLinkParser()
    parser.feed(html)
    valid=[]
    for href in parser.candidates:
        candidate=urljoin(verified_url,href)
        if (site_scope(verified_url,candidate)
                and not urlparse(candidate).query
                and not urlparse(candidate).fragment
                and candidate not in valid):
            valid.append(candidate)
    return valid[:2]


def discover_homepage_feeds(verified_home, fetcher=fetch_official):
    # fetch_official safely loads only the section site but its output omits
    # <link rel="alternate">. Fetch once with strict scope and bounded bytes.
    from urllib.request import Request, build_opener
    try:
        from scripts.probe_cai_independent_sites_v1 import SafeRedirect, MAX_BYTES
    except ModuleNotFoundError:
        from probe_cai_independent_sites_v1 import SafeRedirect, MAX_BYTES
    if not site_scope(verified_home,verified_home):
        raise ValueError("Verified section homepage must be HTTPS")
    req=Request(verified_home,headers={
        "User-Agent":"CimaBecco-CAI-Board-Metadata/1.0 (+https://www.cimabecco.it)",
        "Accept":"text/html,application/xhtml+xml"})
    with build_opener(SafeRedirect()).open(req,timeout=9) as response:
        target=response.geturl()
        if not site_scope(verified_home,target):
            raise ValueError("Source homepage redirected outside its section")
        content_type=response.headers.get("Content-Type","").lower()
        if "text/html" not in content_type and "application/xhtml+xml" not in content_type:
            raise ValueError("Source homepage is not HTML")
        html=response.read(MAX_BYTES+1)
    if len(html)>MAX_BYTES:
        raise ValueError("Source homepage too large")
    return advertised_feed_urls(html,target)


def audit_one(org, discover=discover_homepage_feeds, feed_fetch=fetch_feed):
    oid=org.get("organizationId")
    quality=org.get("quality") or {}
    home=(org.get("verifiedHomepage") or {}).get("url")
    if (quality.get("gate")!="G2" or quality.get("sourceEditorialVerified") is not True
            or quality.get("seoIndexable") is not True
            or quality.get("identityVerified") is not True
            or not isinstance(home,str) or not site_scope(home,home)):
        raise ValueError("Only already published source-verified G2 feeds may be audited")
    checked=datetime.now(timezone.utc).isoformat(timespec="seconds")
    try:
        candidates=discover(home)
    except (HTTPError,URLError,OSError,TimeoutError,ValueError,UnicodeError) as err:
        return {"organizationId":oid,"status":"official_site_unavailable",
                "errorType":type(err).__name__,"checkedAt":checked,"record":None}
    if not isinstance(candidates,list):
        raise ValueError("Malformed official feed links")
    tried=0
    for feed in candidates[:2]:
        if not site_scope(home,feed):
            continue
        tried+=1
        try:
            parsed=parse_feed(feed_fetch(feed),oid,home,feed,checked,limit=20)
            return {"organizationId":oid,"status":"official_feed_verified",
                    "checkedAt":checked,"feedCandidatesChecked":tried,
                    "record":parsed}
        except (HTTPError,URLError,OSError,TimeoutError,ValueError,UnicodeError,RuntimeError) as err:
            last=type(err).__name__
    return {"organizationId":oid,
            "status":"no_verified_advertised_feed" if not tried else "feed_unavailable_or_invalid",
            "errorType":last if tried else None,
            "checkedAt":checked,"feedCandidatesChecked":tried,"record":None}


def stage(release, offset, limit, discover=discover_homepage_feeds, feed_fetch=fetch_feed):
    if (release.get("isPublished") is not True
            or release.get("releaseChannel")!="CAI_ORGANIZATIONS_G1_G2"
            or not isinstance(release.get("entities"),list)):
        raise ValueError("Current vetted official CAI release required")
    if offset<0 or not 1<=limit<=20:
        raise ValueError("Feed source audit must stay within 20 official G2 sites per shard")
    orgs=sorted((e for e in release["entities"] if e.get("quality",{}).get("gate")=="G2"),
                key=lambda e:e["organizationId"])
    if len(orgs)<3:
        raise ValueError("CAI G2 historical source baseline missing")
    chosen=orgs[offset:offset+limit]
    rows=[audit_one(org,discover=discover,feed_fetch=feed_fetch) for org in chosen]
    return {"schemaVersion":"CAI_G2_OFFICIAL_FEED_SHARD_V1","offset":offset,
            "sourceCount":len(rows),"records":rows,
            "sourceOnly":True,"calendarEventsAuthorized":False,
            "publicationAuthorized":False}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--release",required=True)
    p.add_argument("--offset",type=int,required=True)
    p.add_argument("--limit",type=int,default=20)
    p.add_argument("--output",required=True)
    a=p.parse_args()
    out=Path(a.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Official feed source audit must never write public content")
    result=stage(json.loads(Path(a.release).read_text(encoding="utf-8")),a.offset,a.limit)
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"offset":a.offset,"audited":result["sourceCount"],
                      "feedVerified":sum(r["record"] is not None for r in result["records"]),
                      "articles":sum(len(r["record"]["posts"]) for r in result["records"]
                                     if r["record"] is not None)},ensure_ascii=False))

if __name__=="__main__":
    main()
