#!/usr/bin/env python3
"""Crag.guide Italy: deterministic, resumable, source-only hierarchy importer.

Root -> children -> recursive subsectors -> individual routes with REAL route
UUIDs extracted from data-route-row/aria-describedby. Never publishes a G1/G2
page, writes review rows to GitHub Pages or guesses a GPS point.

Input: the 2026-11-29 2,460-root source-only snapshot from GitHub Actions.
Output: an isolated staging/checkpoint JSON, NOT under public/.
"""
from __future__ import annotations

import argparse
from collections import Counter, deque
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse, urljoin

from bs4 import BeautifulSoup
from scripts.collect_italy_crag_locations_g0_v1 import (
    BASE, CRAG_PATH, INDEX, OUTPUT_SCHEMA, Reader, RateGate, SourceBlocked,
    location_from_page, require_source_url, robots_policy,
)

SCHEMA = "cimabecco.cragguide-recursive-source-snapshot.g0.v1"
ROUTE_UUID = re.compile(
    r"(?:^|[-_])route-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:$|[^0-9a-f])",
    re.I,
)
ROUTE_COUNT = re.compile(r"\bRoutes?\s*[·:]\s*([\d,]+)", re.I)
SECTOR_COUNT = re.compile(r"\bSectors?\s*[·:]\s*([\d,]+)", re.I)
METRES = re.compile(r"^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*m$", re.I)
BOLTS_EXPLICIT = re.compile(r"^(\d{1,3})\s+(?:bolts?|spit|spits|fix)$", re.I)
PITCHES_EXPLICIT = re.compile(r"^(\d{1,2})\s+(?:pitches|pitch|tiri|tiro)$", re.I)
ROCK_TYPES = {
    "trachite": "Trachite", "trachyte": "Trachite",
    "limestone": "Calcare", "calcare": "Calcare",
    "granite": "Granito", "granito": "Granito",
    "gneiss": "Gneiss", "sandstone": "Arenaria",
    "basalt": "Basalto", "dolomite": "Dolomia",
    "quartzite": "Quarzite", "conglomerate": "Conglomerato",
    "porphyry": "Porfido",
}
BOLTING_TYPES = {
    "spit": "Spit", "fix": "Fix", "resinati": "Resinati",
    "glue-in": "Resinati", "mixed": "Mista",
}
GRADE = re.compile(r"^(?:(?:[3-9][abc]\+?)|(?:[IVX]+[+-]?)|(?:[3-9][+-]?))$", re.I)
GENERIC = re.compile(r"^(?:(?:s\.?\s*n\.?)(?:\s*\d+)?|unknown|unnamed|senza nome|route \d+)$", re.I)
NAME_CLASSES = {"break-words", "font-bold", "text-foreground"}
SOURCE_UUID = re.compile(
    r"^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$", re.I,
)
SOURCE_ROUTE_LINK = re.compile(
    r"^/(?:routes|climbs)/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:/|$)", re.I,
)


def explicit_route_uuid(row: BeautifulSoup) -> str | None:
    """Only a real UUID in an explicit source attribute or route hyperlink.

    Unknown IDs, ordinals and route names are NOT durable identities. Two
    distinct UUIDs in a row mean conflicting evidence and remain in review.
    """
    candidates: set[str] = set()
    for element in [row, *row.find_all(True)]:
        for key in ("data-route-uuid", "data-route-id", "data-climb-uuid"):
            raw = element.get(key)
            if isinstance(raw, str) and SOURCE_UUID.fullmatch(raw.strip()):
                candidates.add(raw.strip().lower())
        href = element.get("href")
        if not isinstance(href, str):
            continue
        parsed = urlparse(urljoin(BASE, href))
        if parsed.hostname != urlparse(BASE).hostname:
            continue
        m = SOURCE_ROUTE_LINK.fullmatch(parsed.path)
        if m:
            candidates.add(m.group(1).lower())
    return next(iter(candidates)) if len(candidates) == 1 else None



def now_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


def source_path(url: str) -> str:
    require_source_url(url)
    p = urlparse(url).path.rstrip("/")
    if not CRAG_PATH.fullmatch(p):
        raise ValueError(f"Not a source crag/sector page: {url!r}")
    return p


def source_id(url: str) -> str:
    return "cragguide:" + source_path(url)


def clean_name(h1: str, depth: int) -> str:
    h1 = re.sub(r"\s+climbing\s*$", "", h1, flags=re.I).strip()
    if depth > 1 and "," in h1:
        h1 = h1.split(",", 1)[0].strip()
    return h1[:180]


def listed_count(soup: BeautifulSoup, pattern: re.Pattern) -> int | None:
    for heading in soup.find_all(["h1", "h2", "h3"]):
        match = pattern.search(heading.get_text(" ", strip=True))
        if match:
            return int(match.group(1).replace(",", ""))
    # Crag root count appears in header summary instead of a Routes heading.
    if pattern is ROUTE_COUNT:
        h1 = soup.find("h1")
        if h1 and h1.parent:
            match = re.search(r"\b([\d,]+)\s+routes?\b", h1.parent.get_text(" ", strip=True), re.I)
            if match:
                return int(match.group(1).replace(",", ""))
    return None


def direct_children(soup: BeautifulSoup, parent_url: str) -> list[str]:
    """Only strict one-level descendants, never 'Other crags' or sibling links."""
    base = source_path(parent_url)
    children: set[str] = set()
    for a in soup.find_all("a", href=True):
        url = urljoin(BASE, a.get("href", ""))
        try:
            path = source_path(url)
        except (SourceBlocked, ValueError):
            continue
        suffix = path[len(base):] if path.startswith(base + "/") else ""
        if suffix.startswith("/") and "/" not in suffix[1:]:
            children.add(BASE + path)
    return sorted(children)


def route_rows(soup: BeautifulSoup, page_url: str) -> tuple[list[dict], list[dict]]:
    rows: list[dict] = []
    issues: list[dict] = []
    seen: set[str] = set()
    for position, row in enumerate(soup.select('[data-route-row="true"]'), 1):
        button = row.select_one('button[aria-describedby]')
        desc = button.get("aria-describedby", "") if button else ""
        match = ROUTE_UUID.search(desc)
        uuid = match.group(1).lower() if match else explicit_route_uuid(row)
        # The source UUID is essential. Never replace it with an ordinal.
        if uuid is None:
            # Preserve even unidentifiable route rows as **provisional source
            # observations** for private review. Ordinal keys are NOT stable
            # canonical route IDs and MUST NEVER be promoted or published.
            title = row.select_one("span.break-words.font-bold.text-foreground")
            name_unresolved = title.get_text(" ", strip=True) if title else None
            grade_tag = row.select_one("[data-route-grade]")
            grade_unresolved = grade_tag.get_text(" ", strip=True) if grade_tag else None
            if not grade_unresolved or not GRADE.fullmatch(grade_unresolved):
                grade_unresolved = None
            provisional_key = "cragguide:unresolved:" + source_path(page_url) + ":row:" + str(position)
            rows.append({
                "sourceKey": provisional_key, "kind": "route",
                "sourceProvider": "cragguide", "sourceUrl": page_url,
                "sourceParentKey": source_id(page_url),
                "parentSourceKey": source_id(page_url),
                "parentMethod": "source_explicit",
                "name": name_unresolved, "gradeReported": grade_unresolved,
                "gradeSystemReported": "French" if grade_unresolved else None,
                "sourceRouteUuid": None, "sourceRoutePosition": position,
                "identityMethod": "source_documented_child",
                "identityConfirmed": False,
                "sourceRouteIdentityConfirmed": False,
                "sourceReuseAllowed": True, "qualityGate": "G0",
                "seoIndexable": False, "canonicalId": None,
                "reviewReasons": ["missing_source_route_uuid",
                                  "provisional_ordinal_key_not_canonical"],
                "sourceEvidence": {
                    "sourceHtmlSelector": '[data-route-row="true"]',
                    "sourceRoutePosition": position,
                    "routeUuidAbsent": True,
                    "unstableProvisionalKey": True,
                },
            })
            issues.append({"pageSourceId": source_id(page_url),
                           "row": position, "reason": "missing_source_route_uuid",
                           "provisionalSourceKey": provisional_key})
            continue
        key = "cragguide:route:" + uuid
        if key in seen:
            issues.append({"pageSourceId": source_id(page_url),
                           "row": position, "reason": "duplicate_source_route_uuid",
                           "sourceKey": key})
            continue
        seen.add(key)
        title_tag = row.find("span", class_=lambda classes:
            isinstance(classes, str) and
            NAME_CLASSES.issubset(set(classes.split())))
        # Class attrs may be a list depending on BeautifulSoup version.
        if title_tag is None:
            for candidate in row.find_all("span"):
                if NAME_CLASSES.issubset(set(candidate.get("class", []))):
                    title_tag = candidate
                    break
        name = title_tag.get_text(" ", strip=True) if title_tag else ""
        grade_tag = row.select_one("[data-route-grade]")
        grade = grade_tag.get_text(" ", strip=True) if grade_tag else ""
        if not GRADE.fullmatch(grade):
            grade = None
        length = None
        bolts = None
        pitches = None
        meta = row.select_one("[data-route-meta]")
        if meta:
            for span in meta.find_all("span"):
                # A source leaf must explicitly name the unit. Repetitions
                # or quickdraws cannot be interpreted as the bolt count.
                if span.find("span"):
                    continue
                value = span.get_text(" ", strip=True)
                m = METRES.fullmatch(value)
                if m and length is None:
                    candidate = int(m.group(1))
                    if 2 <= candidate <= 2000 and not m.group(2):
                        length = candidate
                m = BOLTS_EXPLICIT.fullmatch(value)
                if m and bolts is None and 0 <= int(m.group(1)) <= 200:
                    bolts = int(m.group(1))
                m = PITCHES_EXPLICIT.fullmatch(value)
                if m and pitches is None and 1 <= int(m.group(1)) <= 80:
                    pitches = int(m.group(1))
        valid_name = bool(2 <= len(name) <= 180 and not GENERIC.fullmatch(name))
        rows.append({
            "sourceKey": key,
            "sourceProvider": "cragguide",
            "sourceUrl": page_url,
            "sourceRouteUuid": uuid,
            "sourceParentKey": source_id(page_url),
            "parentSourceKey": source_id(page_url),
            "parentMethod": "source_explicit",
            "kind": "route",
            "name": name or None,
            "gradeReported": grade,
            "gradeSystemReported": "French" if grade else None,
            "lengthReportedM": length,
            "boltsCountReported": bolts,
            "pitchesReported": pitches,
            "sourceRoutePosition": position,
            "identityMethod": "source_documented_child",
            "identityConfirmed": valid_name,
            "sourceRouteIdentityConfirmed": valid_name,
            "sourceReuseAllowed": True,
            "qualityGate": "G0",
            "seoIndexable": False,
            "canonicalId": None,
            "sourceEvidence": {
                "sourceHtmlSelector": '[data-route-row="true"]',
                "sourceRouteUuid": uuid,
                "sourceRouteUuidMethod": ("aria-describedby" if match else
                                          "explicit_html_id_or_route_link"),
                "sourceRoutePosition": position,
                "lengthFromRouteMeta": length is not None,
                "boltsFromExplicitRouteMeta": bolts is not None,
                "pitchesFromExplicitRouteMeta": pitches is not None,
            },
            "reviewReasons": [] if valid_name else ["unidentifiable_route_name"],
        })
    return rows, issues


def parse_page(html: str, url: str, parent_url: str | None = None) -> dict:
    """Return source observations plus only explicitly linked descendants."""
    path = source_path(url)
    soup = BeautifulSoup(html, "html.parser")
    h1 = soup.find("h1")
    depth = len(path.split("/")) - 2
    name = clean_name(h1.get_text(" ", strip=True) if h1 else "", depth)
    children = direct_children(soup, url)
    declared_route_count = listed_count(soup, ROUTE_COUNT)
    declared_sector_count = listed_count(soup, SECTOR_COUNT)
    routes, issues = route_rows(soup, url)
    _, point, point_method = location_from_page(html)
    # Only source-declared structured metadata, never descriptions guessed.
    rock_tag = soup.select_one("[data-rock-type]")
    rock_value = (rock_tag.get("data-rock-type") or rock_tag.get_text(" ", strip=True)) if rock_tag else None
    rock_reported = ROCK_TYPES.get(str(rock_value).strip().casefold()) if rock_value else None
    bolting_tag = soup.select_one("[data-bolting-type]")
    bolting_value = (bolting_tag.get("data-bolting-type") or bolting_tag.get_text(" ", strip=True)) if bolting_tag else None
    bolting_reported = BOLTING_TYPES.get(str(bolting_value).strip().casefold()) if bolting_value else None

    if parent_url is None and depth != 1:
        raise ValueError("Only first-level root URLs may start a crawl")
    if parent_url is not None:
        parent_path = source_path(parent_url)
        if not path.startswith(parent_path + "/") or path[len(parent_path) + 1:].count("/") != 0:
            raise ValueError(f"Invalid explicit child relation {url} => {parent_url}")
    # Large multi-location districts are NOT climbing sites. This is an
    # explicit candidate for admin classification, never an auto-merge.
    district_candidate = bool(parent_url is None and children
                              and (declared_route_count or 0) >= 1000)
    kind = ("area" if district_candidate else "site") if parent_url is None else (
        "sector" if depth == 2 else "subsector")
    coordinate_method = (
        "source_site_coordinates" if parent_url is None else
        "source_sector_coordinates" if depth == 2 else "source_subsector_coordinates")
    entity = {
        "sourceKey": source_id(url),
        "sourceProvider": "cragguide",
        "sourceUrl": url,
        "sourceParentKey": source_id(parent_url) if parent_url else None,
        "parentSourceKey": source_id(parent_url) if parent_url else None,
        "parentMethod": "source_explicit" if parent_url else None,
        "kind": kind,
        "name": name or None,
        "identityMethod": "source_documented_child" if parent_url else "source_documented_entity",
        "identityConfirmed": bool(2 <= len(name) <= 180 and not district_candidate),
        "sourceReuseAllowed": True,
        "latitude": point["lat"] if point else None,
        "longitude": point["lon"] if point else None,
        "coordinateMethod": coordinate_method if point else None,
        "coordinateSourceNote": point_method,
        "rockTypeReported": rock_reported,
        "boltingTypeReported": bolting_reported,
        "sourceReportedRoutes": declared_route_count,
        "sourceReportedSectors": declared_sector_count,
        "sourceRouteRowsExtracted": len(routes),
        "sourceChildUrls": children,
        "sourceEvidence": {
            "childLinksAreExplicit": True,
            "sourceRootDistrictCandidate": district_candidate,
            "directSourcePosition": bool(point),
        },
        "reviewReasons": ["district_needs_disambiguation"] if district_candidate else [],
        "qualityGate": "G0",
        "seoIndexable": False,
        "canonicalId": None,
    }
    if declared_route_count and not children and declared_route_count != len(routes):
        entity["reviewReasons"].append("source_route_count_mismatch")
    return {"pageSourceId": source_id(url), "sourceUrl": url, "entity": entity,
            "routes": routes, "children": children, "issues": issues}


def read_roots(snapshot: Path, shard: int, shards: int) -> tuple[list[str], str]:
    raw = snapshot.read_bytes()
    data = json.loads(raw)
    if data.get("schema") != OUTPUT_SCHEMA:
        raise ValueError("Invalid external national snapshot schema")
    records = data.get("siteRecords")
    if not isinstance(records, list) or len(records) < 1500:
        raise ValueError("National index incomplete")
    ids = {r.get("sourceId") for r in records}
    if len(ids) != len(records):
        raise ValueError("Duplicate national roots")
    roots = sorted(source_path(r["sourceUrl"]) for r in records)
    if any(p.count("/") != 2 for p in roots):
        raise ValueError("National snapshot must contain top-level crag roots")
    return [BASE + url for i, url in enumerate(roots) if i % shards == shard], hashlib.sha256(raw).hexdigest()


def initialize(roots: list[str], index_sha: str, shard: int, shards: int,
               previous: Path | None = None) -> dict:
    if previous and previous.exists():
        state = json.loads(previous.read_text(encoding="utf-8"))
        if (state.get("schema") != SCHEMA or state.get("indexSha256") != index_sha
                or state.get("shard") != shard or state.get("shards") != shards):
            raise ValueError("Checkpoint belongs to another source/version/shard")
        if set(state.get("roots", [])) != set(roots):
            raise ValueError("Checkpoint root list has drifted")
        return state
    return {
        "schema": SCHEMA, "indexSha256": index_sha, "shard": shard,
        "shards": shards, "roots": roots, "pending": [{"url": u, "parent": None} for u in roots],
        "pages": {}, "records": {}, "issues": [],
        "status": "source_only_staging_not_published", "seoIndexable": False,
    }


def save_atomic(output: Path, state: dict) -> None:
    if "public" in output.parts or "dist" in output.parts:
        raise ValueError("Never place staging/review observations in a public build")
    output.parent.mkdir(parents=True, exist_ok=True)
    tmp = output.with_suffix(output.suffix + ".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                   encoding="utf-8")
    tmp.replace(output)


def crawl(state: dict, reader: Reader, max_pages: int, output: Path | None = None) -> dict:
    pending = deque(state["pending"])
    processed = 0
    while pending and processed < max_pages:
        entry = pending[0]
        url, parent = entry["url"], entry["parent"]
        key = source_id(url)
        if key in state["pages"]:
            pending.popleft()
            continue
        # Permission/rate errors stop the whole shard; do not retry endlessly.
        html = reader.html(url)
        if html is None:
            state["pages"][key] = {"status": "not_found_404", "sourceUrl": url}
            state["issues"].append({"sourceUrl": url, "reason": "not_found_404"})
            pending.popleft()
            processed += 1
            continue
        parsed = parse_page(html, url, parent)
        entity = parsed["entity"]
        if key in state["records"]:
            raise ValueError("Duplicate source page ID in checkpoint")
        state["records"][key] = entity
        for route in parsed["routes"]:
            k = route["sourceKey"]
            if k in state["records"]:
                state["issues"].append({"sourceKey": k, "sourceUrl": url,
                                        "reason": "route_uuid_duplicate_across_pages"})
                # Both identities remain in the original observations only;
                # the ambiguous canonical record must NOT be published.
                state["records"][k]["identityConfirmed"] = False
                state["records"][k]["reviewReasons"].append("duplicate_uuid_across_pages")
                continue
            state["records"][k] = route
        state["issues"].extend(parsed["issues"])
        state["pages"][key] = {
            "status": "parsed", "sourceUrl": url,
            "parentSourceKey": source_id(parent) if parent else None,
            "htmlSha256": hashlib.sha256(html.encode("utf-8")).hexdigest(),
            "sourceRouteRows": len(parsed["routes"]), "sourceChildPages": len(parsed["children"]),
        }
        pending.popleft()
        queued = {x["url"] for x in pending}
        for child in parsed["children"]:
            child_id = source_id(child)
            if child_id not in state["pages"] and child not in queued:
                pending.append({"url": child, "parent": url})
                queued.add(child)
        processed += 1
        if output and processed % 20 == 0:
            state["pending"] = list(pending)
            save_atomic(output, state)
    state["pending"] = list(pending)
    state["status"] = ("source_only_snapshot_complete" if not pending
                       else "source_only_checkpoint_incomplete")
    state["stats"] = {
        "roots": len(state["roots"]), "pagesFetched": len(state["pages"]),
        "pendingPages": len(pending), "records": len(state["records"]),
        "byKind": dict(sorted(Counter(r["kind"] for r in state["records"].values()).items())),
        "issues": len(state["issues"]),
        "publishedCanonicalEntities": 0, "privateReviewRowsCreated": 0,
        "seoIndexable": False,
    }
    if output:
        save_atomic(output, state)
    return state


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--snapshot", type=Path, help="existing national external-crag-locations.json")
    p.add_argument("--seed-root", help="one source URL: small source-real pilot only")
    p.add_argument("--shard", type=int, default=0)
    p.add_argument("--shards", type=int, default=1)
    p.add_argument("--max-pages", type=int, default=30)
    p.add_argument("--spacing", type=float, default=0.6)
    p.add_argument("--previous", type=Path)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    if (a.snapshot is None) == (a.seed_root is None):
        p.error("Exactly one of --snapshot or --seed-root required")
    if not (0 <= a.shard < a.shards <= 100) or not (1 <= a.max_pages <= 2000):
        p.error("Invalid sharding or page limit")
    if not (0.3 <= a.spacing <= 10):
        p.error("Invalid source request spacing")
    if a.seed_root:
        if a.shard != 0 or a.shards != 1:
            p.error("Seed pilot requires one shard")
        roots = [require_source_url(a.seed_root)]
        if source_path(roots[0]).count("/") != 2:
            p.error("Seed pilot must be top-level crag")
        index_sha = "pilot:" + hashlib.sha256(roots[0].encode()).hexdigest()
    else:
        roots, index_sha = read_roots(a.snapshot, a.shard, a.shards)
    state = initialize(roots, index_sha, a.shard, a.shards, a.previous)
    robots, _ = robots_policy()
    reader = Reader(RateGate(a.spacing), robots)
    try:
        crawl(state, reader, a.max_pages, a.output)
    except (SourceBlocked, RuntimeError):
        state["status"] = "paused_source_access_error"
        save_atomic(a.output, state)
        raise
    print(json.dumps(state["stats"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
