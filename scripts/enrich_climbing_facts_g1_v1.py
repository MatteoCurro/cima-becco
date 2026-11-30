#!/usr/bin/env python3
"""Enrich already approved climbing G1 entities with source-backed technical facts.

Independent from import and safe for a concurrent national crawler:
- original source UUID + exact parent must match the published G1 record
- additional providers require an explicit *verified* external identity crosswalk
- rock is a SITE fact unless the sector's own source independently states it
- no draft/unknown-name rows, speculative grade, guessed bolts or inferred length
- every public field comes with an explicit, review-safe fact provenance
- no media, editorial descriptions, unlicensed bulk content or live closures
"""
from __future__ import annotations
import argparse
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
from urllib.parse import urlparse

G1 = "cimabecco.climbing-curated-public.v1"
SOURCE = "cimabecco.cragguide-recursive-source-snapshot.g0.v1"
CROSSWALK = "cimabecco.climbing-verified-identity-crosswalk.v1"
ROCK_EVIDENCE = "cimabecco.climbing-verified-geology-facts.v1"
FIELDS = ("lengthReportedM", "boltsCountReported", "pitchesReported",
          "rockTypeReported", "boltingTypeReported")
# Rock type is geology, bolt type is an attribute, count is a separate fact.
METADATA_ALLOWED = set(FIELDS) | {"factProvenance"}
SOURCES = {"cragguide", "osm", "openbeta", "local_guide", "falesia_it"}
ROCK_LABELS = {
    "limestone": "Calcare", "granite": "Granito", "gneiss": "Gneiss",
    "dolomite": "Dolomia", "sandstone": "Arenaria", "basalt": "Basalto",
    "trachyte": "Trachite", "trachite": "Trachite",
    "quartzite": "Quarzite", "conglomerate": "Conglomerato",
    "porphyry": "Porfido",
}
BOLT_TYPE = {"spit": "Spit", "fix": "Fix", "resin": "Resinati",
             "glue-in": "Resinati", "mixed": "Mista"}


def safe_url(url: object) -> bool:
    if not isinstance(url, str) or len(url) > 1024:
        return False
    p = urlparse(url)
    return p.scheme == "https" and bool(p.hostname) and not p.username and not p.password


def numeric(value: object, lo: int, hi: int) -> int | None:
    if type(value) is int and lo <= value <= hi:
        return value
    if isinstance(value, str) and value.isascii() and value.isdigit():
        result = int(value)
        return result if lo <= result <= hi else None
    return None


def rock(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    return ROCK_LABELS.get(value.strip().casefold())


def bolt_type(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    return BOLT_TYPE.get(value.strip().casefold())


def source_fact(entity: dict, name: str, value: object, provider: str,
                url: str, source_id: str, method: str, audit: Counter) -> None:
    if value is None:
        return
    if provider not in SOURCES or not safe_url(url) or not isinstance(source_id, str):
        raise ValueError("Invalid technical fact provenance")
    existing = entity.get(name)
    if existing is not None:
        if existing != value:
            audit["conflictingFieldProposals"] += 1
        return
    entity[name] = value
    entity.setdefault("factProvenance", {})[name] = {
        "sourceProvider": provider, "sourceUrl": url,
        "sourceEntityId": source_id, "method": method,
    }
    audit["added:" + name] += 1


def verified_links(crosswalk: dict) -> list[dict]:
    if crosswalk.get("schema") != CROSSWALK or not isinstance(crosswalk.get("links"), list):
        raise ValueError("Explicit identity registry required")
    links = crosswalk["links"]
    seen = set()
    for link in links:
        if not isinstance(link, dict) or set(link) - {
            "canonicalId", "externalId", "provider", "evidenceMethod",
            "verified", "sourceUrl", "parentConfirmed"
        }:
            raise ValueError("Crosswalk contains unsupported fields")
        key = (link.get("canonicalId"), link.get("externalId"), link.get("provider"))
        if (link.get("verified") is not True or
            link.get("parentConfirmed") is not True or
            link.get("evidenceMethod") not in {
                "exact_shared_source_id", "manual_identity_and_parent_review",
            } or link.get("provider") not in {"osm", "openbeta"} or
            not safe_url(link.get("sourceUrl")) or key in seen):
            raise ValueError("Unverified or duplicated cross-provider identity")
        seen.add(key)
    return links


def read_sources(snapshot: dict, published: dict[str, dict], audit: Counter) -> None:
    if snapshot.get("schema") != SOURCE or not isinstance(snapshot.get("records"), dict):
        raise ValueError("Wrong crag.guide snapshot contract")
    records = snapshot["records"]
    for id_, row in published.items():
        raw = records.get(id_)
        if not raw:
            continue
        if (raw.get("sourceKey") != id_ or
            raw.get("kind") != row["kind"] or
            raw.get("parentSourceKey") != row.get("parentId") or
            raw.get("sourceUrl") != row.get("sourceUrl") or
            raw.get("name", "").strip() != row.get("name") or
            raw.get("identityConfirmed") is not True):
            audit["rejectedCragGuideMismatch"] += 1
            continue
        if row["kind"] == "route":
            if raw.get("sourceRouteIdentityConfirmed") is not True or not raw.get("sourceRouteUuid"):
                audit["rejectedRouteWithoutStableUuid"] += 1
                continue
            length = numeric(raw.get("lengthReportedM"), 2, 2000)
            source_fact(row, "lengthReportedM", length, "cragguide",
                        raw["sourceUrl"], id_, "source_route_meta_exact_uuid", audit)
            # Newer recursive snapshots may already carry explicit bolts/pitches.
            source_fact(row, "boltsCountReported",
                        numeric(raw.get("boltsCountReported"), 0, 200),
                        "cragguide", raw["sourceUrl"], id_, "source_route_explicit", audit)
            source_fact(row, "pitchesReported",
                        numeric(raw.get("pitchesReported"), 1, 80),
                        "cragguide", raw["sourceUrl"], id_, "source_route_explicit", audit)
        elif row["kind"] in {"site", "sector", "subsector"}:
            source_fact(row, "rockTypeReported", rock(raw.get("rockTypeReported")),
                        "cragguide", raw["sourceUrl"], id_, "source_geology_explicit", audit)
            source_fact(row, "boltingTypeReported", bolt_type(raw.get("boltingTypeReported")),
                        "cragguide", raw["sourceUrl"], id_, "source_hardware_explicit", audit)


def read_geology(data: dict, published: dict[str, dict], audit: Counter) -> None:
    if data.get("schema") != ROCK_EVIDENCE or not isinstance(data.get("siteFacts"), list):
        raise ValueError("Invalid independently verified rock facts")
    for fact in data["siteFacts"]:
        if not isinstance(fact, dict) or set(fact) - {
            "canonicalSiteId", "name", "rockType", "evidenceStatus",
            "sources", "scope"
        }:
            raise ValueError("Invalid site geology evidence")
        if fact.get("evidenceStatus") != "reviewed" or fact.get("scope") != "site":
            continue
        row = published.get(fact.get("canonicalSiteId"))
        if not row or row["kind"] != "site" or row["name"] != fact.get("name"):
            audit["geologyNotMatchingApprovedSite"] += 1
            continue
        source_links = fact.get("sources")
        if not isinstance(source_links, list) or len(source_links) < 2 or not all(
            isinstance(source, dict) and
            set(source) == {"sourceProvider", "sourceUrl"} and
            source["sourceProvider"] in {"local_guide", "falesia_it"} and
            safe_url(source["sourceUrl"]) for source in source_links
        ):
            raise ValueError("Geology requires two attributed source references")
        parsed_rock = rock(fact.get("rockType"))
        if parsed_rock is None:
            raise ValueError("Unknown factual rock type")
        # The first cited source anchors provenance; other corroboration URLs
        # remain visible as safe source links, with no copied descriptions.
        src = source_links[0]
        source_fact(row, "rockTypeReported", parsed_rock,
                    src["sourceProvider"], src["sourceUrl"], row["id"],
                    "reviewed_site_geology_two_independent_sources", audit)
        row["factProvenance"]["rockTypeReported"]["corroboratingUrls"] = [
            source["sourceUrl"] for source in source_links[1:]
        ]


def read_external(links: list[dict], osm: dict | None, openbeta: dict | None,
                  published: dict[str, dict], audit: Counter) -> None:
    if not links:
        return
    osm_rows = {r.get("id"): r for r in osm.get("records", [])} if osm else {}
    beta_rows = {r.get("id"): r for r in openbeta.get("records", [])} if openbeta else {}
    for link in links:
        target = published.get(link["canonicalId"])
        if not target:
            audit["crosswalkRefersToUnpublishedEntity"] += 1
            continue
        provider = link["provider"]
        evidence = (osm_rows if provider == "osm" else beta_rows).get(link["externalId"])
        if evidence is None:
            audit["crosswalkExternalMissing"] += 1
            continue
        src_url = evidence.get("sourceUrl")
        if src_url != link["sourceUrl"]:
            audit["crosswalkSourceUrlMismatch"] += 1
            continue
        if target["kind"] == "route":
            if provider == "osm" and evidence.get("sourceKind") != "route":
                audit["externalWrongKind"] += 1
                continue
            if provider == "openbeta" and evidence.get("parentIdentityVerified") is not False:
                audit["externalWrongContract"] += 1
                continue
            if provider == "osm":
                tags = evidence.get("originalSourceTags") or {}
                # climbing:bolted=yes and climbing:bolts=yes do NOT report a count.
                bolts = numeric(tags.get("climbing:bolts"), 0, 200)
                length = numeric(tags.get("climbing:length"), 2, 2000)
                if length is None and evidence.get("lengthMinReportedM") == evidence.get("lengthMaxReportedM"):
                    length = numeric(evidence.get("lengthMinReportedM"), 2, 2000)
                pitches = numeric(tags.get("climbing:pitches"), 1, 80)
            else:
                bolts = numeric(evidence.get("boltsCountReported"), 0, 200)
                length = numeric(evidence.get("lengthM"), 2, 2000)
                pitches = None
            method = "verified_external_route_identity_and_parent"
            source_fact(target, "boltsCountReported", bolts, provider, src_url,
                        link["externalId"], method, audit)
            source_fact(target, "lengthReportedM", length, provider, src_url,
                        link["externalId"], method, audit)
            source_fact(target, "pitchesReported", pitches, provider, src_url,
                        link["externalId"], method, audit)
        elif target["kind"] in {"site", "sector", "subsector"} and provider == "osm":
            if evidence.get("sourceKind") not in {"crag", "area"}:
                audit["externalWrongKind"] += 1
                continue
            tags = evidence.get("originalSourceTags") or {}
            source_fact(target, "rockTypeReported", rock(tags.get("climbing:rock")),
                        provider, src_url, link["externalId"],
                        "verified_external_site_rock", audit)


def enrich(manifest: dict, snapshot: dict, rock_data: dict, crosswalk: dict,
           osm: dict | None = None, openbeta: dict | None = None) -> tuple[dict, dict]:
    if manifest.get("schema") != G1 or manifest.get("qualityGate") != "G1" or (
        manifest.get("publicationEnabled") is not True or manifest.get("seoIndexable") is not False or
        not isinstance(manifest.get("records"), list)
    ):
        raise ValueError("Not the approved public G1 catalogue")
    result = deepcopy(manifest)
    rows = result["records"]
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or row.get("id") in seen or row.get("sourceProvider") != "cragguide":
            raise ValueError("Invalid canonical G1 records")
        seen.add(row["id"])
        if set(row) & set(FIELDS) and not isinstance(row.get("factProvenance"), dict):
            raise ValueError("Pre-existing technical facts without provenance")
    idx = {r["id"]: r for r in rows}
    audit: Counter = Counter()
    read_sources(snapshot, idx, audit)
    read_geology(rock_data, idx, audit)
    read_external(verified_links(crosswalk), osm, openbeta, idx, audit)
    # Every public fact must have a corresponding safe per-field citation.
    for row in rows:
        facts = {field for field in FIELDS if row.get(field) is not None}
        refs = row.get("factProvenance") or {}
        if set(refs) != facts:
            raise ValueError("Provenance mismatch on " + row["id"])
        for field, ref in refs.items():
            if set(ref) - {"sourceProvider", "sourceUrl", "sourceEntityId", "method", "corroboratingUrls"}:
                raise ValueError("Private provenance field")
            if not safe_url(ref.get("sourceUrl")):
                raise ValueError("Untrusted fact URL")
            if "corroboratingUrls" in ref and not all(safe_url(u) for u in ref["corroboratingUrls"]):
                raise ValueError("Unsafe corroboration URL")
    # Preserve existing rows, IDs, counts, source evidence and G1/noindex.
    if len(rows) != len(manifest["records"]):
        raise ValueError("Unexpected record removal")
    if any((r["id"],r["name"],r["parentId"],r["kind"]) !=
           (old["id"],old["name"],old["parentId"],old["kind"])
           for r,old in zip(rows,manifest["records"])):
        raise ValueError("Unexpected canonical mutation")
    audit["approvedRecordsUnchanged"] = len(rows)
    audit["externalCrosswalkVerified"] = len(crosswalk["links"])
    audit["newCanonicalRoutes"] = 0
    audit["unapprovedCandidatesPublished"] = 0
    return result, dict(sorted(audit.items()))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--current", type=Path, required=True)
    p.add_argument("--source-snapshot", type=Path, required=True)
    p.add_argument("--geology", type=Path, required=True)
    p.add_argument("--crosswalk", type=Path, required=True)
    p.add_argument("--osm", type=Path)
    p.add_argument("--openbeta", type=Path)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--audit", type=Path, required=True)
    args = p.parse_args()
    if any(folder in args.audit.parts for folder in ("public", "dist")):
        p.error("Private audit must not enter GitHub Pages")
    manifest = json.loads(args.current.read_text(encoding="utf-8"))
    snapshot = json.loads(args.source_snapshot.read_text(encoding="utf-8"))
    geology = json.loads(args.geology.read_text(encoding="utf-8"))
    crosswalk = json.loads(args.crosswalk.read_text(encoding="utf-8"))
    osm = json.loads(args.osm.read_text(encoding="utf-8")) if args.osm else None
    openbeta = json.loads(args.openbeta.read_text(encoding="utf-8")) if args.openbeta else None
    out,audit = enrich(manifest, snapshot, geology, crosswalk, osm, openbeta)
    for path, value in ((args.output,out),(args.audit,audit)):
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix+".tmp")
        tmp.write_text(json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
        tmp.replace(path)
    print("CURATED_FACTS_G1_ENRICHED",json.dumps(audit,sort_keys=True))


if __name__=="__main__":
    main()
