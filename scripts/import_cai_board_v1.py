#!/usr/bin/env python3
"""Bounded metadata-only CAI section board feed importer (RSS2/Atom).

Uses only verified per-organization feed URLs. Never extracts body HTML, photos,
student names, participation fees, undocumented dates or inferred events.
An announcement is NOT a calendar event without a separately verified schedule.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

MAX_BYTES = 1_500_000
MAX_POSTS = 30
VERSION = "cai-board-feed-v1"
ATOM = "{http://www.w3.org/2005/Atom}"


def valid_url(value):
    if not isinstance(value, str) or not value.startswith("https://"):
        return False
    part = urlparse(value)
    return bool(part.hostname and not part.username and not part.password)


def canonical_host(value):
    h = urlparse(value).hostname or ""
    return h[4:] if h.startswith("www.") else h


def within_org_site(url, source_site):
    if not valid_url(url) or not valid_url(source_site):
        return False
    p, site = urlparse(url), urlparse(source_site)
    if canonical_host(url) != canonical_host(source_site):
        return False
    # On the WordPress CAI multisite, different sections are distinct paths.
    if canonical_host(source_site) == "organizzazione.cai.it":
        prefix = site.path.rstrip("/")
        if not prefix or prefix == "/":
            return False
        return p.path.startswith(prefix + "/") or p.path == prefix
    return True


def is_calendar_feed_url(value):
    """Recognize known WordPress event feed routes, not news categories."""
    if not valid_url(value):
        return False
    parsed = urlparse(value)
    segments = parsed.path.rstrip("/").lower().split("/")
    query = parse_qs(parsed.query)
    return (segments[-2:] in (["event", "feed"], ["events", "feed"])
            or "tribe_events" in query.get("post_type", []))


def parse_date(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value.strip()):
            return None
        dt = parsedate_to_datetime(value.strip())
    except (ValueError, TypeError, IndexError):
        try:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        return None
    return dt.isoformat(timespec="seconds")


def clean(value, cap=180):
    if not isinstance(value, str):
        return None
    value = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", value)).strip()
    return value[:cap] or None


def tag_text(element, name):
    node = element.find(name)
    return "".join(node.itertext()).strip() if node is not None else None


def parse_feed(raw, organization_id, source_site, feed_url, checked_at, limit=MAX_POSTS):
    if not (valid_url(feed_url) and within_org_site(feed_url, source_site)):
        raise ValueError("Unverified feed ownership")
    if not isinstance(organization_id, str) or not organization_id.startswith("org:cai:"):
        raise ValueError("Invalid CAI organization id")
    checked = parse_date(checked_at)
    if not checked:
        raise ValueError("Timezone-aware feed check time is required")
    cutoff = datetime.fromisoformat(checked)
    if isinstance(raw, str):
        raw = raw.encode()
    if len(raw) > MAX_BYTES or b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
        raise ValueError("Unsupported or oversized XML source")
    root = ET.fromstring(raw)
    is_rss = root.tag in {"rss", "RDF", "{http://www.w3.org/1999/02/22-rdf-syntax-ns#}RDF"}
    is_atom = root.tag == "{http://www.w3.org/2005/Atom}feed"
    if not (is_rss or is_atom):
        raise ValueError("Unexpected feed root")
    # Calendar feeds can put an event's start or registration date in pubDate.
    # A same-site self link catches feeds served at an alias as well.
    channel = root.find("channel") if is_rss else root
    self_urls = [link.get("href") for link in channel.findall(ATOM + "link")
                 if link.get("rel") == "self"] if channel is not None else []
    if is_calendar_feed_url(feed_url) or any(
        within_org_site(url, source_site) and is_calendar_feed_url(url)
        for url in self_urls
    ):
        raise ValueError("Calendar feed is not a CAI news source")
    entries = root.findall("channel/item") if is_rss else root.findall("{http://www.w3.org/2005/Atom}entry")
    if is_rss and not entries and root.tag.endswith("RDF"):
        entries = root.findall("item")
    posts, ignored, seen = [], 0, set()
    for node in entries[:min(limit * 3, 90)]:
        if is_rss:
            title = clean(tag_text(node, "title"))
            link = clean(tag_text(node, "link"), 600)
            published = parse_date(tag_text(node, "pubDate"))
            categories = [(x.text or "").casefold().strip() for x in node.findall("category")]
        else:
            title = clean(tag_text(node, "{http://www.w3.org/2005/Atom}title"))
            candidates = node.findall("{http://www.w3.org/2005/Atom}link")
            link = next((x.get("href") for x in candidates if x.get("rel", "alternate") == "alternate"), None)
            published = parse_date(tag_text(node, "{http://www.w3.org/2005/Atom}published"))
            if not published:
                published = parse_date(tag_text(node, "{http://www.w3.org/2005/Atom}updated"))
            categories = [(x.get("term") or "").casefold() for x in node.findall("{http://www.w3.org/2005/Atom}category")]
        if not title or not published or not within_org_site(link, source_site):
            ignored += 1
            continue
        # A future publication time is not yet a published item. Do not copy
        # it to the board or interpret it as the start of a course.
        if datetime.fromisoformat(published) > cutoff:
            ignored += 1
            continue
        if link in seen:
            ignored += 1
            continue
        seen.add(link)
        category = ("course_announcement" if any(
            x in {"corsi", "formazione", "scuola", "corsi di escursionismo"} for x in categories)
            else "activity_announcement" if any(
                x in {"escursioni", "attivita", "attività", "gite"} for x in categories)
            else "news")
        posts.append({
            "organizerOrganizationId": organization_id,
            "title": title, "sourceUrl": link, "checkedAt": checked_at,
            "publishedAt": published, "category": category,
            "feedSourceUrl": feed_url, "sourceMethod": "official_feed_metadata"
        })
        if len(posts) >= limit:
            break
    posts.sort(key=lambda x: (x["publishedAt"], x["sourceUrl"]), reverse=True)
    return {"organizationId": organization_id, "feedUrl": feed_url,
            "sourceSite": source_site, "checkedAt": checked_at,
            "posts": posts, "ignored": ignored, "feedCount": len(entries),
            "sha256": sha256(raw).hexdigest()}


def fetch(feed_url):
    req = Request(feed_url, headers={"User-Agent": "CimaBecco-CAI-Board/1.0 (https://www.cimabecco.it)",
                                     "Accept": "application/rss+xml,application/atom+xml,application/xml"})
    with urlopen(req, timeout=18) as response:
        if response.status != 200 or response.geturl() != feed_url:
            raise RuntimeError("Unexpected feed status or redirect")
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise RuntimeError("Feed exceeds cap")
        return body


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--registry", required=True,
                     help="Array: organizationId, verifiedSiteUrl, feedUrl")
    cli.add_argument("--snapshot", help="Local RSS/Atom XML file for one registry entry")
    cli.add_argument("--output", default="build/cai-board-v1/board.json")
    cli.add_argument("--limit", type=int, default=10)
    args = cli.parse_args()
    registry = json.loads(Path(args.registry).read_text(encoding="utf-8"))
    if not isinstance(registry, list) or not (1 <= len(registry) <= 20) \
            or not 1 <= args.limit <= 20:
        cli.error("1..20 evidenced feeds per run only")
    if args.snapshot and len(registry) != 1:
        cli.error("Offline snapshot requires exactly one feed")
    records, errors = [], []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for seed in registry[:args.limit]:
        if not within_org_site(seed.get("feedUrl"), seed.get("verifiedSiteUrl")):
            errors.append({"organizationId": seed.get("organizationId"), "error": "unverified_site_feed"})
            continue
        try:
            body = Path(args.snapshot).read_bytes() if args.snapshot else fetch(seed["feedUrl"])
            records.append(parse_feed(body, seed["organizationId"], seed["verifiedSiteUrl"],
                                      seed["feedUrl"], now))
        except (OSError, ET.ParseError, ValueError, RuntimeError, HTTPError, URLError) as exc:
            errors.append({"organizationId": seed.get("organizationId"),
                           "error": type(exc).__name__})
    report = {"version": VERSION, "generatedAt": now, "records": records,
              "feedCount": len(registry[:args.limit]), "acceptedFeeds": len(records),
              "rejectedFeeds": len(errors), "errors": errors,
              "publishableAsCalendarEvents": False}
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        cli.error("Cannot emit feed to public before organization G2 release")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "records"}))
    if errors:
        raise RuntimeError("Source degraded; previous output must be retained")


if __name__ == "__main__":
    main()
