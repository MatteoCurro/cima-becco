#!/usr/bin/env python3
"""Bounded CAI v2 public REST schema/coverage probe; no PII or raw publication."""
from __future__ import annotations

import json
from collections import Counter
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

HOST = "https://www.cai.it/wp-json/cai-section/v2/"
ROUTES = [
    "sections-list-simple",
    "sections-list",
    "sections-detail-simple/9220008",
    "sections/9220008/sub-sections-list",
]
USER_AGENT = "CimaBecco-CAI-Probe/1.0 (+https://www.cimabecco.it)"


def describe(value, depth=0):
    if isinstance(value, dict):
        result = {"type": "object", "keys": sorted(value.keys())[:45]}
        if depth < 2:
            for key in sorted(value)[:16]:
                nested = value[key]
                if isinstance(nested, (dict, list)):
                    result[key] = describe(nested, depth + 1)
                else:
                    result[key] = type(nested).__name__
        return result
    if isinstance(value, list):
        return {"type": "array", "count": len(value),
                "first": describe(value[0], depth + 1) if value and depth < 3 else None}
    return {"type": type(value).__name__}


def main():
    for route in ROUTES:
        print("ROUTE", route, flush=True)
        try:
            req = Request(HOST + route,
                          headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
            with urlopen(req, timeout=14) as response:
                data = response.read(2_000_001)
                print("HTTP", response.status, "BYTES", len(data), flush=True)
                if len(data) > 2_000_000:
                    print("TOO_LARGE; response ignored", flush=True)
                    continue
            parsed = json.loads(data)
            print("STRUCTURE", json.dumps(describe(parsed), ensure_ascii=False)[:3000],
                  flush=True)
            if isinstance(parsed, list):
                sample = parsed[:5]
            elif isinstance(parsed, dict):
                sample = next((parsed[k][:5] for k in ("data", "sections", "items", "result")
                               if isinstance(parsed.get(k), list)), [])
            else:
                sample = []
            for item in sample:
                if isinstance(item, dict):
                    for key in ("codice", "code", "id", "codiceSezione", "tipo"):
                        if key in item and isinstance(item[key], (int, str)):
                            print("CANDIDATE KEY", key, str(item[key])[:40], flush=True)
        except (HTTPError, URLError, TimeoutError, ValueError) as exc:
            print("FAILED", type(exc).__name__, getattr(exc, "code", ""), flush=True)


if __name__ == "__main__":
    main()
