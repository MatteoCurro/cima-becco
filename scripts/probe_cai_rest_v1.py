#!/usr/bin/env python3
"""Bounded, privacy-preserving capability probe for official CAI REST v2.

This produces ONLY schema/count/identifiers and source metadata, never raw
national dumps, personal member records, position data, or contact details.
The API is advertised in the CAI WordPress REST route index; API existence
does not by itself establish public readability or complete national coverage.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE = "https://www.cai.it/wp-json/cai-section/v2/"
ROUTES = (
    "sections-list-simple",
    "sections-list",
    "sections-detail-simple/9220008",
    "sections/9220008/sub-sections-list",
)
IDENTITY_FIELDS = {"codice", "codicesezione", "codicesottosezione",
                   "sectioncode", "subsectioncode", "id", "code",
                   "sezione_id", "sottosezione_id", "cod"}
SIZE_CAP = 6_000_000
USER_AGENT = "CimaBecco-CAI-Organizations/1.0 (+https://www.cimabecco.it)"


def summarized_schema(payload, depth=0):
    """Describe structure with caps, never echo arbitrary values or contacts."""
    if depth >= 4:
        return {"type": type(payload).__name__}
    if isinstance(payload, list):
        return {"type": "array", "count": len(payload),
                "firstItem": summarized_schema(payload[0], depth + 1) if payload else None}
    if isinstance(payload, dict):
        keys = [str(k)[:80] for k in payload][:80]
        return {"type": "object", "keys": sorted(keys),
                "children": {str(k): summarized_schema(v, depth + 1)
                             for k, v in list(payload.items())[:15]
                             if isinstance(v, (list, dict))}}
    return {"type": type(payload).__name__}


def get_identifiers(data, *, max_items=20):
    """Collect only typed public numeric source IDs at shallow depth."""
    output = []
    def walk(item, depth):
        if len(output) >= max_items or depth > 3:
            return
        if isinstance(item, list):
            for part in item[:max_items]:
                walk(part, depth + 1)
        elif isinstance(item, dict):
            for k, v in item.items():
                if str(k).replace("_", "").casefold() in {
                    x.replace("_", "").casefold() for x in IDENTITY_FIELDS
                } and isinstance(v, (str, int)):
                    candidate = str(v)
                    if re.fullmatch(r"\d{4,15}", candidate):
                        output.append({"key": str(k), "code": candidate})
                        if len(output) >= max_items:
                            return
            for v in item.values():
                if isinstance(v, (list, dict)):
                    walk(v, depth + 1)
    walk(data, 0)
    return output


def probe_one(route, timeout=20):
    if route not in ROUTES:
        raise ValueError("Unapproved CAI REST route")
    url = BASE + route
    req = Request(url, headers={"User-Agent": USER_AGENT,
                                "Accept": "application/json"})
    record = {"url": url, "status": None, "ok": False}
    try:
        with urlopen(req, timeout=timeout) as resp:
            record["status"] = resp.status
            record["finalUrl"] = resp.geturl()
            if resp.geturl().split("?")[0] != url:
                raise ValueError("Unexpected redirect")
            buf = resp.read(SIZE_CAP + 1)
            if len(buf) > SIZE_CAP:
                raise ValueError("Oversized response; abort probe")
            record["sha256"] = sha256(buf).hexdigest()
            record["bytes"] = len(buf)
            record["contentType"] = resp.headers.get("Content-Type")
            obj = json.loads(buf.decode("utf-8-sig"))
            record["schema"] = summarized_schema(obj)
            record["identifierSamples"] = get_identifiers(obj)
            record["ok"] = True
    except (HTTPError, URLError, ValueError, UnicodeError, TimeoutError) as exc:
        record["status"] = getattr(exc, "code", record["status"])
        record["errorType"] = type(exc).__name__
        record["message"] = str(exc)[:180]
    return record


def run(output):
    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    probes = [probe_one(route) for route in ROUTES]
    report = {
        "version": "cai-rest-capabilities-v1", "checkedAt": started,
        "source": "CAI official WordPress REST route registry",
        "nationalCoverageVerified": False,
        "parentHierarchyVerified": False,
        "identitiesPromoted": 0,
        "noPersonalRecordsStored": True,
        "probes": probes,
    }
    out = Path(output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n",
                   encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False))
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--output", default="build/cai-organizations-g0-v1/rest-probe.json")
    args = ap.parse_args()
    run(args.output)
