#!/usr/bin/env python3
"""Read-only CAI course discovery from verified section sites.

Dates must be explicit course start labels in the same card as a unique
course link, or explicit structured CourseInstance dates. RSS publication
dates and registration dates are never used. No public writes.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import URLError

try:
    from scripts.enrich_cai_history_board_g2_v1 import site_scope
    from scripts.probe_cai_independent_sites_v1 import MAX_BYTES
except ModuleNotFoundError:
    from enrich_cai_history_board_g2_v1 import site_scope
    from probe_cai_independent_sites_v1 import MAX_BYTES

COURSE = re.compile(r"\b(?:cors[oi]|formazione|scuola)\b", re.I)
START = re.compile(r"\b(?:data\s+di\s+inizio\s+(?:del\s+)?cors[oi]|inizio\s+(?:del\s+)?corso)\s*:?\s*(\d{1,2}/\d{1,2}/\d{4}|\d{4}-\d{2}-\d{2})(?![\d/])", re.I)
VOID = set("area base br col embed hr img input link meta param source track wbr".split())
MAX_BOARDS = 3
MAX_DETAILS = 8

def scoped(home, url):
    if not isinstance(url, str):
        return False
    try:
        # Fragments, query filters and encoded traversal are not identities.
        u = urlsplit(url)
        return (site_scope(home, url) and not u.query and not u.fragment
                and "%" not in u.path and "\\" not in u.path
                and not any(p in {".", ".."} for p in u.path.split("/")))
    except (ValueError, AttributeError):
        return False

def key(url):
    u = urlsplit(url)
    return ((u.hostname or "").lower().removeprefix("www."), u.path.rstrip("/") or "/")

def clean(value):
    return " ".join(str(value or "").split())

def day(value):
    if not isinstance(value, str):
        return None
    try:
        if "/" in value:
            d, m, y = map(int, value.split("/"))
            return date(y, m, d).isoformat()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return date.fromisoformat(value).isoformat()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?", value):
            return datetime.fromisoformat(value.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        pass
    return None

class Node:
    def __init__(self, tag, attrs=()):
        self.tag, self.attrs, self.parts = tag, dict(attrs), []
    def text(self):
        if self.tag in {"script", "style", "template", "noscript"}:
            return ""
        return clean(" ".join(x.text() if isinstance(x, Node) else x for x in self.parts))
    def nodes(self):
        yield self
        for p in self.parts:
            if isinstance(p, Node):
                yield from p.nodes()

class Page(HTMLParser):
    def __init__(self, raw):
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.stack = [self.root]
        self.count = 0
        self.feed(raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw)
        self.close()
    def handle_starttag(self, tag, attrs):
        self.count += 1
        if len(self.stack) > 80 or self.count > 12000:
            raise ValueError("Course HTML complexity exceeds cap")
        n = Node(tag, attrs)
        self.stack[-1].parts.append(n)
        if tag not in VOID:
            self.stack.append(n)
    def handle_startendtag(self, tag, attrs):
        self.stack[-1].parts.append(Node(tag, attrs))
    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return
    def handle_data(self, data):
        self.stack[-1].parts.append(data)

def links(node, home, page):
    out = {}
    for n in node.nodes():
        if n.tag != "a" or not isinstance(n.attrs.get("href"), str):
            continue
        url = urljoin(page, n.attrs["href"])
        if scoped(home, url) and key(url) != key(page):
            out.setdefault(url, n.text())
    return out

def headings(node):
    return [n.text() for n in node.nodes()
            if n.tag in {"h1","h2","h3","h4","h5","h6"} and n.text()]

def course_link(url, caption):
    return bool(COURSE.search(caption) or COURSE.search(
        re.sub(r"[-_/]", " ", urlsplit(url).path)))

def candidates_from_page(raw, home, page):
    """Minimum enclosing card: one labelled date, one course heading,
    one course URL; ambiguous aggregate lists cannot become courses."""
    tree = Page(raw).root
    found = {}
    for n in reversed(list(tree.nodes())):
        if n.tag not in {"article", "div", "li", "section", "tr"}:
            continue
        dates = {day(v) for v in START.findall(n.text())}
        dates.discard(None)
        if len(dates) != 1:
            continue
        hs = list(dict.fromkeys(h for h in headings(n) if COURSE.search(h)
                                 and 5 <= len(h) <= 180))
        ls = {key(u):u for u,c in links(n,home,page).items() if course_link(u,c)}
        if len(hs) == 1 and len(ls) == 1:
            u = next(iter(ls.values()))
            found.setdefault(key(u), set()).add((hs[0], next(iter(dates)), u))
    return [(title, start, url) for entries in found.values()
            if len({(t,d) for t,d,_ in entries}) == 1
            for title,start,url in [sorted(entries)[0]]]

def json_nodes(value):
    if isinstance(value, dict):
        yield value
        for v in value.values():
            if isinstance(v, (dict,list)):
                yield from json_nodes(v)
    elif isinstance(value,list):
        for v in value:
            yield from json_nodes(v)

def typed(value, kind):
    t = value.get("@type", [])
    if isinstance(t, str):
        t = [t]
    return isinstance(t, list) and any(isinstance(v,str) and
        v.rstrip("/").split("/")[-1] == kind for v in t)

def detail_candidate(raw, home, page):
    root = Page(raw).root
    evidence = set()
    for n in root.nodes():
        if n.tag != "script" or n.attrs.get("type","").lower() != "application/ld+json":
            continue
        try:
            obj = json.loads("".join(p for p in n.parts if isinstance(p,str)))
        except (ValueError, RecursionError):
            continue
        for item in json_nodes(obj):
            if not typed(item, "Course"):
                continue
            title = clean(item.get("name")) if isinstance(item.get("name"),str) else ""
            instances = item.get("hasCourseInstance", [])
            if isinstance(instances,dict):
                instances = [instances]
            if not isinstance(instances,list) or len(instances) != 1:
                continue
            instance = instances[0]
            if not isinstance(instance,dict) or not typed(instance,"CourseInstance"):
                continue
            url = item.get("url") or page
            if not isinstance(url,str) or not scoped(home,urljoin(page,url)) or key(urljoin(page,url)) != key(page):
                continue
            start = day(instance.get("startDate"))
            if start and 5 <= len(title) <= 180:
                evidence.add((title,start))
    hs = list(dict.fromkeys(h for h in headings(root) if COURSE.search(h) and 5 <= len(h) <= 180))
    dates = {day(v) for v in START.findall(root.text())}
    dates.discard(None)
    if len(hs)==1 and len(dates)==1:
        evidence.add((hs[0],next(iter(dates))))
    # Contradictory dates require manual review, not a guessed choice.
    if len({d for _,d in evidence}) != 1:
        return None
    title,start = sorted(evidence)[0]
    return title,start,page

class SectionRedirect(HTTPRedirectHandler):
    def __init__(self, home):
        self.home = home
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not scoped(self.home,newurl):
            raise ValueError("Redirect outside verified section")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def fetch_page(url, home):
    if not scoped(home,url):
        raise ValueError("Unverified course source")
    req = Request(url,headers={"User-Agent":"CimaBecco-CAI-Courses/1.0 (+https://www.cimabecco.it)",
                               "Accept":"text/html,application/xhtml+xml"})
    with build_opener(SectionRedirect(home)).open(req,timeout=8) as res:
        final = res.geturl()
        if not scoped(home,final) or not any(x in res.headers.get("Content-Type","").lower()
                  for x in ("text/html","application/xhtml+xml")):
            raise ValueError("Unexpected course source")
        raw = res.read(MAX_BYTES+1)
    if len(raw)>MAX_BYTES:
        raise ValueError("Course page exceeds cap")
    return raw,final

def eligible(org):
    q = org.get("quality",{})
    home = (org.get("verifiedHomepage") or {}).get("url")
    return (q.get("gate") in {"G1","G2"} and q.get("identityVerified") is True
            and isinstance(home,str) and scoped(home,home))

def audit_org(org, fetcher=fetch_page):
    if not eligible(org):
        raise ValueError("Course discovery requires a verified CAI identity and site")
    oid,home = org["organizationId"],org["verifiedHomepage"]["url"]
    checked = datetime.now(timezone.utc).isoformat(timespec="seconds")
    known = {key(x["sourceUrl"]):x for x in org.get("courseListings",[])
             if scoped(home,x.get("sourceUrl"))}
    boards = [b["url"] for b in org.get("boardLinks",[])
              if b.get("kind")=="courses" and scoped(home,b.get("url"))]
    details = [x["sourceUrl"] for x in org.get("courseListings",[])
               if scoped(home,x.get("sourceUrl"))]
    details += [x["sourceUrl"] for x in org.get("boardItems",[])
                if x.get("category")=="course_announcement" and scoped(home,x.get("sourceUrl"))]
    observed, errors, cache = {}, [], {}
    def load(u):
        if not scoped(home,u):
            return None
        if key(u) not in cache:
            try:
                raw,target = fetcher(u,home)
                if not scoped(home,target):
                    raise ValueError("Unverified final URL")
                # Validate bounded HTML complexity before downstream traversals.
                Page(raw)
                cache[key(u)] = (raw,target)
            except (OSError,URLError,ValueError,UnicodeError,RecursionError) as err:
                errors.append({"url":u,"errorType":type(err).__name__})
                cache[key(u)] = None
        return cache[key(u)]
    def remember(candidate, evidence):
        title,start,u = candidate
        if scoped(home,u):
            observed.setdefault(key(u),[]).append((title,start,u,evidence))
    source = load(home)
    if source:
        raw,target=source
        boards += [u for u,c in links(Page(raw).root,home,target).items()
                   if course_link(u,c)]
    def unique(urls):
        return list(dict((key(u),u) for u in urls).values())
    for board in unique(boards)[:MAX_BOARDS]:
        source=load(board)
        if source:
            raw,target=source
            for candidate in candidates_from_page(raw,home,target):
                remember(candidate,target)
            details += [u for u,c in links(Page(raw).root,home,target).items()
                        if course_link(u,c) and key(u)!=key(home)]
    board_keys = {key(u) for u in boards} | {key(home)}
    for u in [u for u in unique(details) if key(u) not in board_keys][:MAX_DETAILS]:
        source=load(u)
        if source:
            raw,target=source
            candidate=detail_candidate(raw,home,target)
            if candidate:
                remember(candidate,target)
    records, conflicts = [], []
    for k, entries in sorted(observed.items()):
        if len({d for _,d,_,_ in entries})!=1:
            conflicts.append({"sourceUrl":entries[0][2],"reason":"conflicting_start_dates"})
            continue
        title,start,url,evidence=entries[0]
        old=known.get(k,{})
        records.append({"id":old.get("id") or "cai-course:"+oid+":"+sha256(str(k).encode()).hexdigest()[:24],
            "organizerOrganizationId":oid,"category":"course_announcement","title":title,
            "sourceUrl":old.get("sourceUrl",url),"startsOn":start,"datePrecision":"day",
            "dateType":"course_start_date_reported","registrationStatus":"unverified",
            "sourceMethod":"official_course_directory","timeZone":None,
            "startsAt":None,"endsAt":None,"checkedAt":checked,"evidenceUrl":evidence,
            "change":"new" if not old else "changed" if old.get("startsOn")!=start or old.get("title")!=title else "unchanged"})
    return {"organizationId":oid,"checkedAt":checked,"records":records,
            "unconfirmedExistingIds":[x["id"] for k,x in known.items() if k not in observed],
            "conflicts":conflicts,"errors":errors,"pagesAttempted":len(cache)}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--release",required=True)
    p.add_argument("--output",required=True)
    p.add_argument("--organization-id")
    p.add_argument("--limit",type=int,default=200)
    a=p.parse_args()
    out=Path(a.output).resolve()
    if any(x in out.parts for x in ("public","dist")):
        p.error("Course review may not write publicly")
    data=json.loads(Path(a.release).read_text(encoding="utf-8"))
    if data.get("isPublished") is not True or data.get("releaseChannel")!="CAI_ORGANIZATIONS_G1_G2":
        p.error("Expected canonical published CAI registry")
    orgs=[x for x in data["entities"] if eligible(x) and
          (not a.organization_id or x["organizationId"]==a.organization_id)]
    if not orgs or not 1<=a.limit<=600:
        p.error("No verified section selected or invalid limit")
    with ThreadPoolExecutor(max_workers=8) as pool:
        rows=list(pool.map(audit_org,orgs[:a.limit]))
    report={"schemaVersion":"CAI_COURSE_REVIEW_V1","publicationAuthorized":False,
            "sectionsAudited":len(rows),"coursesFound":sum(len(r["records"]) for r in rows),
            "newCourses":sum(c["change"]=="new" for r in rows for c in r["records"]),
            "changedCourses":sum(c["change"]=="changed" for r in rows for c in r["records"]),
            "records":rows}
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k!="records"}))

if __name__=="__main__":
    main()
