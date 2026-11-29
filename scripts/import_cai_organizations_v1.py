#!/usr/bin/env python3
"""Cima Becco §34: conservative CAI organization importer (G0, staging only).

No guessed CAI IDs, no subsection/section equivalence, no facilities inferred
from place names, and no publication before a verified identity/quality gate.
Uses only the Python standard library. The raw snapshot is deliberately
minimized: personal officeholders, CF/PIVA and membership records are excluded.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen

VERSION = "cai-organizations-g0-v1"
BASE = "https://www.cai.it"
ENDPOINT = BASE + "/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php"
DIRECTORY = BASE + "/sezioni-territoriali/sezioni-e-sottosezioni/"
USER_AGENT = "CimaBecco-CAI-Organizations/1.0 (+https://www.cimabecco.it)"
TYPES = {"sezione": "cai_section", "sottosezione": "cai_subsection"}
SAFE_CLASSES = {"email", "pec", "telefono", "regione", "sitoweb", "fondazione",
                "numeroiscritti", "orari"}
SAFE_ADDRESS = {"indirizzo1", "indirizzo2", "indirizzo3"}
MAX_BYTES = 1_000_000

# CAI recognizes AGAI as a section with *national* scope.
# Its current keyed JSON uses a shortened name without a SEZ. prefix;
# the current directory uses the complete organization title. Only this
# exact ID+full name+API title+detail URL pair is permitted.
VERIFIED_NATIONAL_SECTION_ALIASES = {
    "9200002": {
        "apiTitle": "ASSOC.GUIDE ALPINE ITAL.",
        "directoryName": "Associazione Guide Alpine Italiane",
        "officialUrl": "https://www.cai.it/sezioni-territoriali/sezioni-nazionali/associazione-guide-alpine-italiane-agai/",
        "directoryDetailUrl": DIRECTORY + "sezione?codice=9200002",
    }
}



def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def digest(data):
    if isinstance(data, (dict, list)):
        data = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    if isinstance(data, str):
        data = data.encode()
    return sha256(data).hexdigest()


def clean(value, limit=500):
    if not isinstance(value, str):
        return None
    value = unescape(re.sub(r"<[^>]*>", " ", value))
    value = re.sub(r"\s+", " ", value).strip()
    return value[:limit] or None


def key_for(tipo, codice):
    if tipo not in TYPES or not re.fullmatch(r"[0-9]{4,15}", str(codice)):
        raise ValueError("Unverified CAI identifier or organization subtype")
    return "cai:" + tipo + ":" + str(codice)


def endpoint_url(tipo, codice):
    key_for(tipo, codice)
    return ENDPOINT + "?" + urlencode({"codice": str(codice), "tipo": tipo})


def validate_registry(entries):
    if not isinstance(entries, list) or not entries or len(entries) > 100:
        raise ValueError("Registry must hold 1..100 separately evidenced IDs")
    seen = set()
    out = []
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("Registry entry must be an object")
        tipo, codice = entry.get("tipo"), str(entry.get("codice", ""))
        key = key_for(tipo, codice)
        evidence = entry.get("evidenceUrl")
        # Every code must have an explicit original reference; the CAI API
        # sample is valid for a bounded pilot, NOT proof of national enumeration.
        if not isinstance(evidence, str) or urlparse(evidence).scheme != "https" \
                or urlparse(evidence).hostname not in {"www.cai.it", "cai.it",
                                                         "organizzazione.cai.it"}:
            raise ValueError("Missing/invalid official evidence URL for " + key)
        if key in seen:
            raise ValueError("Duplicate verified key in registry: " + key)
        seen.add(key)
        out.append({"tipo": tipo, "codice": codice, "sourceKey": key,
                    "evidenceUrl": evidence, "expectedName": clean(entry.get("expectedName"))})
    return out


def fetch(url, retries=2, timeout=18):
    if url != DIRECTORY and not (url.startswith(ENDPOINT + "?")
                                    and urlparse(url).hostname == "www.cai.it"):
        raise ValueError("Non-CAI URL blocked")
    errors = []
    for attempt in range(retries + 1):
        try:
            req = Request(url, headers={"User-Agent": USER_AGENT,
                                        "Accept": "application/json,text/html;q=0.9"})
            with urlopen(req, timeout=timeout) as response:
                if response.geturl().split("?")[0] not in {DIRECTORY, ENDPOINT}:
                    raise ValueError("Unexpected HTTP redirect")
                data = response.read(MAX_BYTES + 1)
                if len(data) > MAX_BYTES:
                    raise ValueError("CAI response exceeds size cap")
                return data, {"status": response.status, "finalUrl": response.geturl(),
                              "etag": response.headers.get("ETag"),
                              "lastModified": response.headers.get("Last-Modified")}
        except (HTTPError, URLError, TimeoutError) as exc:
            status = getattr(exc, "code", None)
            errors.append({"status": status, "error": type(exc).__name__})
            if attempt == retries or status not in {429, 500, 502, 503, 504, None}:
                break
            time.sleep(min(2 ** attempt, 3))
    raise RuntimeError("CAI fetch failed: " + json.dumps(errors))


def discover_candidates(html_bytes):
    """Audit-only probe: explicit API URL references; no inferred enumeration."""
    body = html_bytes.decode("utf-8", "replace")
    discovered = set()
    for m in re.finditer(r"responseWebServiceCAI\.php\?([^\"'\s<>]+)", unescape(body)):
        query = parse_qs(m.group(1).replace("&amp;", "&"))
        tipo, codes = query.get("tipo", []), query.get("codice", [])
        if len(tipo) == 1 and len(codes) == 1:
            try:
                discovered.add(key_for(tipo[0], codes[0]))
            except ValueError:
                continue
    return sorted(discovered)[:250]


def minimized_payload(payload):
    if not isinstance(payload, list) or len(payload) > 8:
        raise ValueError("Unexpected CAI JSON root")
    result = []
    for section in payload:
        if not isinstance(section, dict):
            raise ValueError("Unexpected CAI section")
        cls = section.get("class")
        if cls not in {"generiche", "indirizzi"}:
            continue
        reduced = {"class": cls}
        if cls == "generiche":
            reduced["titlePage"] = clean(section.get("titlePage"))
        blocks = []
        for content in section.get("contents", []):
            if not isinstance(content, dict) or not isinstance(content.get("datas"), list):
                raise ValueError("Unexpected CAI contents schema")
            values = []
            for item in content["datas"]:
                if not isinstance(item, dict):
                    continue
                field = item.get("class")
                if field in (SAFE_CLASSES if cls == "generiche" else SAFE_ADDRESS):
                    values.append({"class": field,
                                   "value": ("withheld_undated" if field in {"orari", "numeroiscritti"}
                                             else clean(item.get("value"), 1000)),
                                   "href": (None if field in {"orari", "numeroiscritti"}
                                            else clean(item.get("href"), 600))})
            blocks.append({"title": clean(content.get("title")), "datas": values})
        reduced["contents"] = blocks
        result.append(reduced)
    if len([x for x in result if x["class"] == "generiche"]) != 1:
        raise ValueError("Missing/duplicate CAI generiche block")
    return result


def field_values(section, item_class):
    return [d["value"] for c in section.get("contents", []) for d in c["datas"]
            if d["class"] == item_class and d.get("value")]


def source_fact(value, key, url, retrieved_at, unit=None):
    return {"value": value, "unit": unit, "sourceId": key, "sourceUrl": url,
            "licence": None, "retrievedAt": retrieved_at, "sourceUpdatedAt": None,
            "method": "reported", "confidence": "official_record_unreconciled"}


def validate_email(value):
    return bool(value and len(value) <= 254 and re.fullmatch(
        r"[^@\s<>]+@[^@\s<>]+\.[A-Za-z]{2,}", value))


def normalize(seed, payload, retrieved_at):
    key = seed["sourceKey"]
    url = endpoint_url(seed["tipo"], seed["codice"])
    minimized = minimized_payload(payload)
    generic = next(x for x in minimized if x["class"] == "generiche")
    title = generic.get("titlePage")
    if not title:
        raise ValueError("CAI entity has no title")
    is_sub = bool(re.match(r"^\s*(SOTTOSEZ\.?|SOTT\.?)\s+", title, re.I))
    is_section = bool(re.match(r"^\s*SEZ\.?\s+", title, re.I))
    national_source = VERIFIED_NATIONAL_SECTION_ALIASES.get(seed["codice"])
    verified_national_alias = bool(
        national_source and seed["tipo"] == "sezione"
        and key == "cai:sezione:" + seed["codice"]
        and seed.get("evidenceUrl") == national_source["directoryDetailUrl"]
        and title.casefold() == national_source["apiTitle"].casefold()
        and (seed.get("expectedName") or "").casefold()
            == national_source["directoryName"].casefold()
    )
    if seed["tipo"] == "sezione" and not is_section and not verified_national_alias:
        raise ValueError("Unconfirmed section subtype: " + title)
    if seed["tipo"] == "sottosezione" and not is_sub:
        raise ValueError("Unconfirmed subsection subtype: " + title)
    name = re.sub(r"^\s*(SEZ\.?|SOTTOSEZ\.?|SOTT\.?)\s+", "", title, flags=re.I).strip()
    if verified_national_alias:
        name = national_source["directoryName"]
    if not name or (seed.get("expectedName") and
                    name.casefold() != seed["expectedName"].casefold()):
        raise ValueError("Title/registered identity mismatch for " + key)
    # CAI can legitimately supply more than one phone/email/website per section.
    # Singleton institutional facts (region/foundation, etc.) still fail closed.
    # Multiple official orari/member counts are source-reported but lack a
    # reference date/location: keep them out of facts instead of rejecting ID.
    repeatable = {"telefono", "email", "pec", "sitoweb", "orari", "numeroiscritti"}
    multiple = [k for k in SAFE_CLASSES - repeatable if len(field_values(generic, k)) > 1]
    if multiple:
        raise ValueError("Conflicting duplicate source fields: " + ",".join(multiple))
    facts = {}
    if verified_national_alias:
        scope = source_fact("national", key, national_source["officialUrl"], retrieved_at)
        scope["method"] = "explicit_CAI_national_section_page_plus_current_directory"
        scope["confidence"] = "two_current_official_CAI_sources"
        facts["sectionScope"] = scope
    region = field_values(generic, "regione")
    if region:
        facts["regionalNameReported"] = source_fact(region[0], key, url, retrieved_at)
    foundation = field_values(generic, "fondazione")
    if foundation:
        year = foundation[0]
        if re.fullmatch(r"\d{4}", year) and 1800 <= int(year) <= datetime.now().year:
            facts["foundationYearReported"] = source_fact(int(year), key, url,
                                                           retrieved_at, "year")
    contacts = []
    unique_contacts = set()
    for cls in ("email", "pec", "telefono"):
        for value in field_values(generic, cls):
            if cls in {"email", "pec"} and not validate_email(value):
                continue
            if cls == "telefono" and not re.fullmatch(r"[\d()+\s./-]{5,35}", value):
                continue
            normalized_contact = value.casefold() if cls in {"email", "pec"} else re.sub(r"\\s+", "", value)
            dedup_key = (cls, normalized_contact)
            if dedup_key in unique_contacts:
                continue
            unique_contacts.add(dedup_key)
            contacts.append({"type": cls, "value": value, "sourceId": key,
                             "sourceUrl": url, "checkedAt": retrieved_at})
    sites = []
    for block in generic["contents"]:
        for item in block["datas"]:
            if item["class"] != "sitoweb":
                continue
            value = item.get("value") or ""
            # Preserve the HTTP scheme declared by CAI; never invent HTTPS
            # from a bare display string such as "www.example.it".
            candidate = item.get("href") or (value if re.match(r"^https?://", value, re.I) else "")
            u = urlparse(candidate)
            if u.hostname and u.scheme in {"http", "https"} and not u.username:
                sites.append({"url": candidate, "sourceId": key,
                              "sourceUrl": url, "checkedAt": retrieved_at})
    address = []
    for section in minimized:
        if section["class"] == "indirizzi":
            for block in section["contents"]:
                if (block["title"] or "").casefold() in {"sede legale", "sede"}:
                    address = [d["value"] for d in block["datas"] if d.get("value")]
                    break
    offices = ([{"officeType": "legal_office_reported", "addressLines": address,
                 "geo": None, "sourceId": key, "sourceUrl": url,
                 "checkedAt": retrieved_at}] if address else [])
    review = []
    if field_values(generic, "orari"):
        review.append("opening_hours_dated_validity_not_confirmed")
        if len(field_values(generic, "orari")) > 1:
            review.append("multiple_official_opening_hours_unresolved")
    if field_values(generic, "numeroiscritti"):
        review.append("members_count_reference_year_not_confirmed")
        if len(field_values(generic, "numeroiscritti")) > 1:
            review.append("multiple_membership_counts_year_unresolved")
    if not offices:
        review.append("head_office_missing")
    review.append("directory_identity_crosscheck_pending")
    if seed["tipo"] == "sottosezione":
        review.append("parent_organization_unverified")
    return {
        "id": "org:" + key, "organizationId": "org:" + key,
        "kind": "organization", "subtype": TYPES[seed["tipo"]],
        "name": name, "displayName": "CAI " + name,
        "aliases": ([title] if verified_national_alias else []), "slug": None, "slugAliases": [],
        "sourceIds": {"cai": {"tipo": seed["tipo"], "codice": seed["codice"]}},
        "headOffice": offices[0] if offices else None, "physicalOffices": [],
        "contacts": contacts, "websites": sites,
        "parentOrganizationId": None, "regionalGroupId": None,
        "affiliatedOrganizations": [], "ownedFacilities": [],
        "operatedFacilities": [], "managedTrails": [], "relations": [],
        "activities": [], "courses": [], "events": [],
        "institutionalMedia": [], "media": [], "textSources": [],
        "facts": facts, "factsAlternatives": [], "history": None,
        "source": {"provider": "cai", "sourceId": key, "url": url,
                   "evidenceUrl": seed["evidenceUrl"], "licence": None,
                   "retrievedAt": retrieved_at},
        "editorialStatus": "raw",
        "quality": {"gate": "G0", "identityVerified": False,
                    "hierarchyVerified": False, "publishable": False,
                    "seoIndexable": False, "reviewRequired": True,
                    "reviewReasons": review}
    }, minimized


def stable_record(record):
    """Value comparison excluding retrieval/check timestamps, not source data."""
    return {
        "id": record["id"], "subtype": record["subtype"],
        "name": record["name"], "headOffice": (
            (record["headOffice"] or {}).get("addressLines")),
        "contacts": [(v["type"], v["value"]) for v in record["contacts"]],
        "websites": [v["url"] for v in record["websites"]],
        "facts": {k: v["value"] for k, v in record["facts"].items()},
        "parentOrganizationId": record["parentOrganizationId"]
    }


def save_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                    encoding="utf-8")


def run(args):
    started = time.monotonic()
    registry = validate_registry(json.loads(Path(args.registry).read_text(encoding="utf-8")))
    if not args.pilot and not args.snapshot:
        # Registry with officially evidenced IDs is required for any live batch.
        # No discovery result is automatically accepted as a valid ID.
        if len(registry) > args.limit:
            registry = registry[:args.limit]
    if args.pilot:
        registry = registry[:1]
        if registry[0]["sourceKey"] != "cai:sezione:9220008":
            raise ValueError("Bounded pilot must use the evidenced Padova sample")
    elif len(registry) > args.limit:
        registry = registry[:args.limit]
    root = Path(args.output)
    previous = {}
    if args.previous:
        prior = json.loads(Path(args.previous).read_text(encoding="utf-8"))
        previous = {v["id"]: stable_record(v) for v in prior.get("organizations", [])}
    discovered, discovery_error = [], None
    if args.probe_directory and not args.snapshot:
        try:
            page, _ = fetch(DIRECTORY)
            discovered = discover_candidates(page)
        except (RuntimeError, ValueError) as exc:
            discovery_error = str(exc)
    fixture = None
    if args.snapshot:
        fixture = json.loads(Path(args.snapshot).read_text(encoding="utf-8"))
        if not isinstance(fixture, dict) or not isinstance(fixture.get("records"), dict) \
                or not isinstance(fixture.get("retrievedAt"), str):
            raise ValueError("Snapshot must have records{} and retrievedAt")
    normalized, raw, review, failures = [], [], [], []
    counters = Counter()
    for seed in registry:
        key = seed["sourceKey"]
        try:
            if fixture is not None:
                if key not in fixture["records"]:
                    raise ValueError("Missing snapshot record " + key)
                payload = fixture["records"][key]
                body = json.dumps(payload, ensure_ascii=False, sort_keys=True).encode()
                fetched_at = fixture["retrievedAt"]
                meta = {"status": 200, "finalUrl": endpoint_url(seed["tipo"], seed["codice"]),
                        "etag": None, "lastModified": None}
            else:
                body, meta = fetch(endpoint_url(seed["tipo"], seed["codice"]))
                payload = json.loads(body.decode("utf-8-sig"))
                fetched_at = utc_now()
            entity, minimized = normalize(seed, payload, fetched_at)
            old = previous.get(entity["id"])
            counters["new" if old is None else
                     ("unchanged" if old == stable_record(entity) else "updated")] += 1
            normalized.append(entity)
            raw.append({"sourceKey": key, "sourceUrl": meta["finalUrl"],
                        "evidenceUrl": seed["evidenceUrl"], "retrievedAt": fetched_at,
                        "httpStatus": meta["status"], "etag": meta["etag"],
                        "lastModified": meta["lastModified"], "sha256": digest(body),
                        "payloadMinimized": minimized})
            review.append({"sourceKey": key, "status": "G0_review",
                           "reasons": entity["quality"]["reviewReasons"]})
            counters["parsedCount"] += 1
        except (ValueError, TypeError, KeyError, UnicodeError, json.JSONDecodeError,
                RuntimeError) as exc:
            failures.append({"sourceKey": key, "type": type(exc).__name__,
                             "message": str(exc)[:250]})
            review.append({"sourceKey": key, "status": "rejected",
                           "reasons": [type(exc).__name__]})
            counters["rejected"] += 1
    present = {r["id"] for r in normalized}
    orphan_ids = sorted(set(previous) - present)
    quality_ok = not failures and not discovery_error
    report = {
        "version": VERSION, "checkedAt": utc_now(), "durationSeconds": round(
            time.monotonic() - started, 3),
        "source": "CAI official keyed JSON", "licence": None,
        "scope": "bounded_verified_codes_only", "nationalEnumerationVerified": False,
        "subsectionsCoverageVerified": False, "publishAllowed": False,
        "sourceCount": len(registry), "parsedCount": counters["parsedCount"],
        "uniqueSourceKeys": len({x["sourceKey"] for x in raw}),
        "new": counters["new"], "updated": counters["updated"],
        "unchanged": counters["unchanged"], "duplicate": 0,
        "missing": len(orphan_ids), "rejected": counters["rejected"],
        "conflict": counters["rejected"], "orphanCandidate": len(orphan_ids),
        "orphanIds": orphan_ids, "retiredCandidate": 0,
        "publishedG2": 0, "seoPagesCreated": 0,
        "feedStatus": "ok" if quality_ok else "degraded",
        "directoryProbe": {"candidates": discovered, "error": discovery_error,
                           "usedForImport": False},
        "errors": failures, "projectionDigest": digest(
            sorted([stable_record(r) for r in normalized], key=lambda v: v["id"]))
    }
    save_json(root / "raw" / "records.json", {"version": VERSION, "records": raw})
    save_json(root / "normalized.json", {"version": VERSION, "organizations": normalized})
    save_json(root / "review.json", {"version": VERSION, "items": review})
    save_json(root / "report.json", report)
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))
    # A publish request is deliberately rejected until G1/G2, identities, geometry,
    # hierarchy and reuse conditions are corroborated. Never touch public/data.
    if args.publish:
        raise RuntimeError("Publication blocked: CAI organizations still G0, review required")
    if failures:
        raise RuntimeError("Import has rejected source records; previous release unchanged")
    return report


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--registry", default="scripts/cai_organization_known_codes_v1.json")
    ap.add_argument("--snapshot", help="Offline snapshot with verified keys and retrievedAt")
    ap.add_argument("--previous", help="Prior normalized.json for delta/orphan audit only")
    ap.add_argument("--output", default="build/cai-organizations-g0-v1")
    ap.add_argument("--pilot", action="store_true", help="Padova only; zero national claims")
    ap.add_argument("--dry-run", action="store_true", help="Staging only (default behavior)")
    ap.add_argument("--publish", action="store_true", help="Fail-closed until G1/G2 gate")
    ap.add_argument("--probe-directory", action="store_true", help="Audit explicit CAI links")
    ap.add_argument("--limit", type=int, default=10)
    args = ap.parse_args()
    if not 1 <= args.limit <= 100:
        ap.error("--limit must be between 1 and 100")
    run(args)


if __name__ == "__main__":
    main()
