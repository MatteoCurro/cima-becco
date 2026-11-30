#!/usr/bin/env python3
"""Validate the VieFerrate editorial queue and select <=30 unprocessed sources.

Absence from the ledger means pending. Only verified 'published' records enter
the curated release; source documents and ambiguous matches never do.
"""
import argparse
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json"
LEDGER = ROOT / "data/snapshots/ferrata-vieferrate-editorial-ledger-v1.json"
RELEASE = ROOT / "public/data/atlas/ferrata-vieferrate-reviewed-v1.json"
STATUS = {"published", "linked", "review", "error"}
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ROLES = {"ferrata_reference", "ferrata_entry", "ferrata_exit", "technical_waypoint"}
# Frontend/editorial copy is a mountain guide, never internal platform narration.
META_EDITORIAL = re.compile(
    r"\b(?:nostr[oaie]|catalogo|archivio|database|dataset|importazione|"
    r"reconciliato|reconciliate|G0|G1|G2)\b|questa scheda|"
    r"il nostro sito|cima becco (?:propone|presenta|offre)",
    flags=re.IGNORECASE,
)



def read(path):
    with path.open(encoding="utf-8") as file:
        return json.load(file)


def check_sources(source):
    rows = source["records"]
    assert source["counts"]["sourceArticlesParsed"] == 249 and len(rows) == 249
    ids = [row["sourceId"] for row in rows]
    assert len(set(ids)) == 249, "duplicate source IDs"
    return {row["sourceId"]: row for row in rows}


def verify_ledger(ledger, sources):
    assert ledger["schemaVersion"] == "1.0"
    assert ledger["sourceCount"] == 249 and ledger["batchSize"] == 30
    processed = ledger["records"]
    assert isinstance(processed, dict)
    for sid, entry in processed.items():
        assert sid in sources, f"unknown sourceId: {sid}"
        assert entry["status"] in STATUS, f"invalid status for {sid}"
        assert entry["sourceUrl"] == sources[sid]["sourceUrl"], f"source URL mismatch {sid}"
        assert entry.get("checkedAt"), f"missing verification timestamp {sid}"
        if entry["status"] in {"review", "error"}:
            assert isinstance(entry.get("reason"), str) and len(entry["reason"]) >= 12
        if entry["status"] == "linked":
            assert entry.get("canonicalId", "").startswith("cb-ferrata-")
            evidence = entry.get("identityEvidence") or []
            assert len({x.get("url") for x in evidence}) >= 2
        if entry["status"] == "published":
            verify_published(sid, entry)
    published = [e for e in processed.values() if e["status"] == "published"]
    slugs = [e["slug"] for e in published]
    canonical_ids = [e["canonicalId"] for e in published]
    assert len(slugs) == len(set(slugs)), "duplicate published slugs"
    assert len(canonical_ids) == len(set(canonical_ids)), "duplicate canonical ferrata IDs"
    official = read(ROOT / "public/data/atlas/ferrata-dossiers-v1.json")
    existing_slugs = {e["slug"] for e in official["entities"]}
    existing_ids = {e["id"] for e in official["entities"]}
    assert not set(slugs) & existing_slugs, "published slug collides with existing G2"
    assert not set(canonical_ids) & existing_ids, "published ID collides with existing G2"
    return processed


def verify_published(sid, item):
    assert item.get("canonicalId", "").startswith("cb-ferrata-"), sid
    assert item.get("kind") in {"ferrata", "equipped_trail"}, "ferrata vs sentiero attrezzato must be explicit"
    assert SLUG.fullmatch(item.get("slug", "")), sid
    assert len(item.get("name", "")) >= 4, sid
    identity = item.get("identityEvidence") or []
    urls = {x.get("url") for x in identity}
    assert len(urls) >= 2 and item["sourceUrl"] in urls, f"weak identity evidence {sid}"
    assert any(urlparse(url).hostname not in {"www.vieferrate.it", "vieferrate.it"} for url in urls if url), sid
    geo = item.get("geo") or {}
    assert geo.get("role") in ROLES, f"ambiguous coordinate role for {sid}"
    # A generic labelled ferrata location cannot be passed off as the cable start.
    if geo.get("role") == "ferrata_entry":
        note = geo.get("precisionNote") or ""
        assert not re.search(
            r"^(?:Punto identificato come Ferrata|Riferimento etichettato Ferrata|"
            r"Posizione della ferrata indicata dalla fonte)", note, re.I
        ), f"generic ferrata point incorrectly marked as technical entry: {sid}"
    assert geo.get("sourceUrl") in urls, f"unsubstantiated geo for {sid}"
    assert geo.get("method") in {"reported", "crosschecked"}, sid
    assert 35 <= geo.get("lat", 0) <= 48.5 and 6 <= geo.get("lng", 0) <= 20, sid
    writing = item.get("editorial") or {}
    for field in ("summary", "ferrata", "approach", "return"):
        assert isinstance(writing.get(field), str) and len(writing[field]) >= (120 if field == "ferrata" else 30), (sid, field)
    for field in ("summary", "ferrata", "approach", "return", "planning"):
        text = writing.get(field, "")
        assert not META_EDITORIAL.search(text), f"Self-referential editorial prose in {sid}: {field}"
    assert isinstance(item.get("facts"), dict), sid
    assert isinstance(item.get("attribution"), dict) and item["attribution"].get("sourceUrl") == item["sourceUrl"], sid
    assert item["attribution"].get("licenceNote"), sid
    assert item.get("qualityGate") == "G2", sid
    assert item.get("seoIndexable") is True, sid
    assert item.get("routingAllowed") is False, sid


def checked_release(ledger, sources):
    published = []
    for sid, item in ledger["records"].items():
        if item["status"] != "published":
            continue
        verify_published(sid, item)
        published.append({"sourceId": sid, **item})
    published.sort(key=lambda x: x["slug"])
    return {
        "schemaVersion": "1.0",
        "releaseChannel": "FERRATA_VIEFERRATE_REVIEWED_G2_V1",
        "isPublished": bool(published),
        "counts": {"informativeG2Published": len(published), "totalVieFerrateSources": len(sources)},
        "entities": published,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=30)
    ap.add_argument("--write-release", action="store_true")
    args = ap.parse_args()
    if args.limit < 1 or args.limit > 30:
        ap.error("limit must be between 1 and 30")
    sources = check_sources(read(SOURCE))
    ledger = read(LEDGER)
    processed = verify_ledger(ledger, sources)
    remaining = [row for row in read(SOURCE)["records"] if row["sourceId"] not in processed]
    batch = remaining[: args.limit]
    release = checked_release(ledger, sources)
    if args.write_release:
        RELEASE.parent.mkdir(parents=True, exist_ok=True)
        RELEASE.write_text(json.dumps(release, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    elif RELEASE.exists():
        actual = read(RELEASE)
        assert actual == release, "published release differs from quality-gated editorial ledger"
    print(json.dumps({
        "total": 249, "processed": len(processed), "pending": len(remaining),
        "status": dict(Counter(x["status"] for x in processed.values())),
        "published": release["counts"]["informativeG2Published"],
        "nextBatch": [
            {"sourceId": row["sourceId"], "name": row["sourceNameOriginal"],
             "sourceUrl": row["sourceUrl"]} for row in batch
        ],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
