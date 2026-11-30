#!/usr/bin/env python3
"""Fail-closed curated climbing catalogue gate.

A pure quality filter. It NEVER exposes review candidates to static assets:
callers may serialize ONLY the 'public' property. Reviews are returned in
memory for a future authenticated server-side Supabase insert, but never
persisted by this script. No canonical merge, database writes or deploy.
"""
from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse
import re

PUBLIC_KINDS = frozenset({"site", "sector", "subsector", "route"})
PARENT_KINDS = {
    "site": None, "sector": "site", "subsector": ("sector", "subsector"),
    "route": ("site", "sector", "subsector"),
}
GPS_METHODS = frozenset({
    "source_site_coordinates", "source_sector_coordinates",
    "source_subsector_coordinates", "original_osm_crag_coordinates",
    "source_parent_site_reference",
})
IDENTITY_METHODS = frozenset({
    "source_documented_entity", "source_documented_child",
    "verified_cross_source",
})
REVIEW_FLAGS = frozenset({
    "duplicate_identity", "conflicting_parent", "wrong_site_level",
    "inconsistent_geography", "questionable_name", "uncertain_route_identity",
    "data_rights_unresolved", "restricted_access_unverified",
})
GENERIC_NAMES = re.compile(
    r"^(?:settore|sector|falesia|crag|parete|via|route|s\.?\s*n\.?|senza nome|unknown)$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class GateDecision:
    public: tuple[dict[str, Any], ...]
    review_keys: tuple[str, ...]
    review_reasons: dict[str, tuple[str, ...]]
    summary: dict[str, Any]


def safe_url(value: Any) -> bool:
    if not isinstance(value, str) or len(value) > 1024:
        return False
    parsed = urlparse(value)
    return (parsed.scheme == "https"
            and bool(parsed.hostname)
            and not parsed.username and not parsed.password
            and not parsed.fragment)


def valid_name(value: Any) -> bool:
    return (isinstance(value, str) and 2 <= len(value.strip()) <= 180
            and GENERIC_NAMES.fullmatch(value.strip()) is None)


def valid_geo(lat: Any, lon: Any, method: Any) -> bool:
    return (type(lat) in (int, float) and type(lon) in (int, float)
            and 35 <= lat <= 48 and 6 <= lon <= 20
            and isinstance(method, str) and method in GPS_METHODS)


def normalized_source_key(row: dict[str, Any]) -> str | None:
    key = row.get("sourceKey")
    if (not isinstance(key, str) or len(key) > 240
            or not re.fullmatch(r"[a-z0-9][a-zA-Z0-9:_./-]+", key)):
        return None
    return key


def curated_publication_gate(candidates: list[dict[str, Any]]) -> GateDecision:
    """All children need an explicitly approved parent in the *same* snapshot.

    The gate treats the supplied rows as untrusted. A source name alone,
    proximity to a parent or a HDBSCAN microcluster is NEVER sufficient.
    """
    if not isinstance(candidates, list) or not candidates:
        raise ValueError("Candidate snapshot missing")
    by_key: dict[str, dict[str, Any]] = {}
    duplicates: set[str] = set()
    for row in candidates:
        if not isinstance(row, dict):
            raise ValueError("Malformed candidate row")
        key = normalized_source_key(row)
        if key is None:
            raise ValueError("Missing stable sourceKey")
        if key in by_key:
            duplicates.add(key)
        else:
            by_key[key] = row

    reasons: dict[str, set[str]] = {}
    for key, row in by_key.items():
        errs: set[str] = set()
        kind = row.get("kind")
        if kind not in PUBLIC_KINDS:
            errs.add("unsupported_kind")
        if not valid_name(row.get("name")):
            errs.add("uncertain_name")
        if not safe_url(row.get("sourceUrl")):
            errs.add("missing_source_url")
        if row.get("sourceProvider") not in {"cragguide", "osm", "openbeta"}:
            errs.add("unsupported_source")
        if (row.get("sourceProvider") == "cragguide" and
                urlparse(row.get("sourceUrl") or "").hostname != "crag.guide"):
            errs.add("source_url_provider_mismatch")
        if row.get("identityMethod") not in IDENTITY_METHODS:
            errs.add("identity_not_proven")
        if row.get("identityConfirmed") is not True:
            errs.add("unconfirmed_identity")
        if row.get("sourceReuseAllowed") is not True:
            errs.add("reuse_not_confirmed")
        if row.get("conflicts"):
            errs.add("source_conflict")
        if key in duplicates:
            errs.add("duplicate_source_key")
        if kind in {"site", "sector", "subsector"}:
            # A route has its *own* length, bolt count, pitches, grade,
            # or UUID. If attached to a nominal sector, this is a potential
            # type error and MUST be reviewed before publication.
            # sourceReportedRoutes, by contrast, is a sector aggregate.
            if any(row.get(field) is not None
                   for field in ("lengthReportedM", "boltsCountReported",
                                 "pitchesReported", "gradeReported",
                                 "sourceRouteUuid")):
                errs.add("individual_route_facts_on_nonroute")
        if kind in {"site", "sector", "subsector"}:
            if not valid_geo(row.get("latitude"), row.get("longitude"),
                             row.get("coordinateMethod")):
                errs.add("uncertain_position")
            if row.get("coordinateMethod") == "source_parent_site_reference":
                if (kind not in {"sector", "subsector"}
                        or row.get("pointRole") != "site_reference_not_sector"
                        or not row.get("coordinateSourceKey")):
                    errs.add("invalid_site_reference")
        if kind == "route":
            # Grade may be missing and is NOT a reason to drop a real route.
            # Technical data are optional but must not be copied if malformed.
            for fact, lo, hi in (("lengthReportedM", 2, 2000),
                                 ("boltsCountReported", 0, 200),
                                 ("pitchesReported", 1, 80)):
                value = row.get(fact)
                if value is not None and (type(value) is not int or not lo <= value <= hi):
                    errs.add("invalid_" + fact)
            if row.get("sourceRouteIdentityConfirmed") is not True:
                errs.add("route_identity_not_proven")
            if row.get("gradeReported") is not None and (
                not isinstance(row["gradeReported"], str)
                or len(row["gradeReported"]) > 50):
                errs.add("invalid_reported_grade")
        if kind in {"site", "sector", "subsector"}:
            for fact in ("rockTypeReported", "boltingTypeReported"):
                value = row.get(fact)
                if value is not None and (not isinstance(value, str)
                                          or not (2 <= len(value) <= 80)):
                    errs.add("invalid_" + fact)
        parent_kind = PARENT_KINDS.get(kind)
        if parent_kind is None and kind == "site" and row.get("parentSourceKey"):
            # District-level parent is kept in source graph, not inserted
            # as a climbing *site* parent in the curated catalogue.
            errs.add("site_parent_requires_district_review")
        if parent_kind is not None and not row.get("parentSourceKey"):
            errs.add("missing_explicit_parent")
        if row.get("parentMethod") not in (
                ("source_explicit", "verified_cross_source") if
                parent_kind is not None else (None, "not_applicable")):
            errs.add("uncertain_parent_method")
        reasons[key] = errs

    # Resolve dependencies until stable; no source-order assumptions.
    remaining = set(by_key)
    approved: set[str] = set()
    changed = True
    while changed:
        changed = False
        for key in sorted(remaining):
            if reasons[key]:
                continue
            row = by_key[key]
            pk = row.get("parentSourceKey")
            if pk is None:
                approved.add(key)
                remaining.remove(key)
                changed = True
                break
            parent = by_key.get(pk)
            if parent is None:
                reasons[key].add("parent_not_in_snapshot")
                changed = True
                break
            expected = PARENT_KINDS[row["kind"]]
            accepted = {expected} if isinstance(expected, str) else set(expected)
            if parent.get("kind") not in accepted:
                reasons[key].add("wrong_parent_type")
                changed = True
                break
            if pk in approved:
                if row.get("coordinateMethod") == "source_parent_site_reference":
                    site_key = row.get("coordinateSourceKey")
                    site = by_key.get(site_key)
                    ancestor = pk
                    seen_ancestors = set()
                    linked = False
                    while ancestor and ancestor not in seen_ancestors:
                        if ancestor == site_key:
                            linked = True
                            break
                        seen_ancestors.add(ancestor)
                        ancestor = by_key.get(ancestor, {}).get("parentSourceKey")
                    if (not site or site.get("kind") != "site"
                            or site_key not in approved or not linked
                            or site.get("coordinateMethod") != "source_site_coordinates"
                            or row.get("latitude") != site.get("latitude")
                            or row.get("longitude") != site.get("longitude")):
                        reasons[key].add("invalid_site_reference")
                        changed = True
                        break
                approved.add(key)
                remaining.remove(key)
                changed = True
                break
    for key in remaining:
        if not reasons[key]:
            reasons[key].add("parent_unapproved_or_cyclic")

    # Defense in depth: ONLY publish an explicit allowlist of harmless
    # fields; never copy originalSourceFacts, reviewNote, sourceEvidence,
    # reviewReasons, confidence, notes, actor IDs, contact data, etc.
    public_records = []
    for key in sorted(approved):
        row = by_key[key]
        item = {
            "id": key,
            "kind": row["kind"],
            "name": row["name"].strip(),
            "sourceProvider": row["sourceProvider"],
            "sourceUrl": row["sourceUrl"],
            "parentId": row.get("parentSourceKey"),
            "sourceOnly": False,
        }
        if row["kind"] in {"site", "sector", "subsector"}:
            item["point"] = {
                "lat": row["latitude"],
                "lon": row["longitude"],
                "method": row["coordinateMethod"],
                "role": ("site_reference_not_sector"
                         if row["coordinateMethod"] == "source_parent_site_reference"
                         else "source_reported_position"),
            }
            if row["coordinateMethod"] == "source_parent_site_reference":
                item["point"]["coordinateSourceKey"] = row["coordinateSourceKey"]
        if row["kind"] == "route":
            item["gradeReported"] = row.get("gradeReported")
            item["gradeSystemReported"] = row.get("gradeSystemReported")
            optional_facts = ("lengthReportedM", "boltsCountReported", "pitchesReported")
        else:
            optional_facts = ("rockTypeReported", "boltingTypeReported")
        for fact in optional_facts:
            value = row.get(fact)
            if value is None:
                continue
            item[fact] = value
            item.setdefault("factProvenance", {})[fact] = {
                "sourceProvider": row["sourceProvider"],
                "sourceUrl": row["sourceUrl"],
                "sourceEntityId": key,
                "method": ("source_route_meta_exact_uuid" if row["kind"] == "route"
                           else "source_structured_site_fact"),
            }
        public_records.append(item)

    # Safe summaries contain no private draft names or source details.
    outcomes = Counter(by_key[k].get("kind") for k in approved)
    review_keys = tuple(sorted(set(by_key) - approved))
    counts = Counter(reason for key in review_keys for reason in reasons[key])
    summary = {
        "inputUnique": len(by_key),
        "inputRecords": len(candidates),
        "approved": len(approved),
        "review": len(review_keys),
        "approvedByKind": dict(sorted(outcomes.items())),
        "reviewReasonCounts": dict(sorted(counts.items())),
        "sourceRowsDestroyed": 0,
        "requiresPrivateAdminReview": bool(review_keys),
        "safeForStaticPublication": True,
    }
    assert len(approved) + len(review_keys) == len(by_key)
    return GateDecision(
        tuple(public_records), review_keys,
        {k: tuple(sorted(reasons[k])) for k in review_keys},
        summary,
    )
