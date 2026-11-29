#!/usr/bin/env python3
"""Discover all CAI directory cards by clicking the WEBSITE's own public paginator.

No guessed query parameters, undocumented endpoints, API-403 bypass, or auth.
Current CAI UI: <button aria-label="Vai alla Pagina successiva">.
All output remains G0 discovery staging; a full browse never makes records G1/G2.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import time

try:
    from scripts.discover_cai_public_directory_v1 import (
        DIRECTORY, cleaned, parse_html, pager_ui_diagnostics)
except ModuleNotFoundError:
    from discover_cai_public_directory_v1 import (
        DIRECTORY, cleaned, parse_html, pager_ui_diagnostics)

NEXT_ARIA = "Vai alla Pagina successiva"
FIRST_HEADING_JS = """() => {
  const headings = [...document.querySelectorAll('h2, h3, h4')];
  const item = headings.find(n =>
    /^(?:Sez\\.|Sezione|Sottosez\\.|Sottosezione|Sott\\.|Assoc\\.guide)/i.test(n.textContent.trim()));
  return item ? item.textContent.trim() : '';
}"""


def combine_pages(pages: list[dict], *, strict_complete: bool = True) -> dict:
    if not pages:
        raise ValueError("No public directory pages")
    base = pages[0]
    at = base["checkedAt"]
    expected = base["reportedResultCount"]
    if expected is None or not 1 <= expected <= 5000:
        raise ValueError("Current CAI result count missing or implausible")
    unique, code_keys, page_stats = {}, {}, []
    for index, document in enumerate(pages, start=1):
        if (document.get("schemaVersion") != "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1"
                or document.get("source", {}).get("url") != DIRECTORY
                or document.get("source", {}).get("method") != "official_public_browser_dom"
                or document.get("publishable") is not False
                or document.get("reportedResultCount") != expected
                or document["quality"]["collisions"]
                or not document["quality"]["sourceAccessibleWithCards"]):
            raise ValueError("Unreliable official CAI page or changed filter/count")
        new_count = 0
        for row in document["entities"]:
            if row["candidateId"] in unique:
                if unique[row["candidateId"]] != row:
                    raise ValueError("Conflicting duplicated CAI card across pages")
                raise ValueError("Repeated CAI card: pagination stuck")
            src = row["sourceIds"]["cai"]
            if src is None:
                raise ValueError("Public directory card lacks code; manual QA required")
            code_key = (src["tipo"], src["codice"])
            if code_key in code_keys:
                raise ValueError("CAI current ID repeated across pages: " + str(code_key))
            code_keys[code_key] = row["candidateId"]
            unique[row["candidateId"]] = row
            new_count += 1
        page_stats.append({"page": index, "visibleCards": len(document["entities"]),
                           "newCandidates": new_count})
    total = len(unique)
    if total > expected:
        raise ValueError("Acquired more cards than official results; filter changed")
    if strict_complete and total != expected:
        raise ValueError(f"Incomplete CAI public directory: {total} of {expected}")
    entities = sorted(unique.values(), key=lambda x: (
        x["sourceIds"]["cai"]["tipo"], x["sourceIds"]["cai"]["codice"]))
    return {
        "schemaVersion": base["schemaVersion"], "checkedAt": at,
        "source": dict(base["source"], method="official_public_browser_dom"),
        "reportedResultCount": expected,
        "parsedCandidateCount": total, "hasUnloadedPages": total < expected,
        "identityCoverageVerified": False, "subsectionCoverageVerified": False,
        "publishable": False, "entities": entities,
        "paginationEvidence": {
            "method": "official_visible_next_button", "controlAriaLabel": NEXT_ARIA,
            "pagesVisited": len(pages), "pages": page_stats,
            "completeOfficialResultSetObserved": total == expected},
        "quality": {
            "candidateCount": total, "explicitCaiCodes": total,
            "headOfficeCoordinates": sum(1 for e in entities
                                         if e["headOffice"]["geo"] is not None),
            "missingAddress": sum(1 for e in entities
                                  if e["headOffice"]["addressReported"] is None),
            "collisions": [], "jsRenderedOrPaginationIncomplete": total < expected,
            "sourceAccessibleWithCards": total > 0},
    }


def browser_pages(*, max_pages=50, delay_seconds=0.45, headless=True):
    if not 1 <= max_pages <= 80:
        raise ValueError("Bounded number of official UI pages required")
    if not 0.2 <= delay_seconds <= 10:
        raise ValueError("Polite UI delay required")
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=headless)
        try:
            page = browser.new_page(locale="it-IT")
            response = page.goto(DIRECTORY, wait_until="domcontentloaded", timeout=35000)
            if response is None or response.status >= 400:
                raise RuntimeError("CAI public UI could not load")
            page.get_by_role("button", name=NEXT_ARIA, exact=True).wait_for(timeout=20000)
            at = datetime.now(timezone.utc).isoformat(timespec="seconds")
            documents = []
            controls = None
            for index in range(max_pages):
                html = page.content()
                if index == 0:
                    controls = pager_ui_diagnostics(html)
                doc = parse_html(html, checked_at=at,
                                 source_mode="official_public_browser_dom")
                if doc["parsedCandidateCount"] == 0:
                    raise RuntimeError(f"CAI UI returned zero cards on page {index+1}")
                documents.append(doc)
                next_button = page.get_by_role("button", name=NEXT_ARIA, exact=True)
                if next_button.is_disabled():
                    break
                previous_first = page.evaluate(FIRST_HEADING_JS)
                if not previous_first:
                    raise RuntimeError("CAI UI did not expose a first card heading")
                next_button.click(timeout=15000)
                page.wait_for_function(
                    "(old) => { const headings = [...document.querySelectorAll('h2, h3, h4')];"
                    " const first = headings.find(n => "
                    " /^(?:Sez\\.|Sezione|Sottosez\\.|Sottosezione|Sott\\.|Assoc\\.guide)/i.test(n.textContent.trim()));"
                    " return first && first.textContent.trim() !== old; }",
                    arg=previous_first, timeout=20000)
                page.wait_for_timeout(int(delay_seconds * 1000))
            else:
                # Reaching max-pages before the paginator's last page is a
                # deliberate incomplete pilot, NEVER a success/full catalog.
                if not page.get_by_role("button", name=NEXT_ARIA,
                                         exact=True).is_disabled():
                    raise RuntimeError(
                        f"Reached max_pages={max_pages} before last CAI page")
            return documents, controls
        finally:
            browser.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--max-pages", type=int, default=50)
    ap.add_argument("--delay-seconds", type=float, default=0.45)
    ap.add_argument("--output", default="build/cai-public-directory-all-v1/candidates.json")
    args = ap.parse_args()
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        ap.error("Only staging output, never deploy unverified discovery")
    pages, pager = browser_pages(max_pages=args.max_pages, delay_seconds=args.delay_seconds)
    folder = out.parent
    folder.mkdir(parents=True, exist_ok=True)
    # Persist even if the final coverage gate fails, for review and restart.
    (folder / "pagination-controls.json").write_text(
        json.dumps(pager, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    try:
        merged = combine_pages(pages)
    except ValueError as exc:
        (folder / "incomplete-source-report.json").write_text(
            json.dumps({"error": str(exc), "pagesFetched": len(pages),
                        "reportedCount": pages[0].get("reportedResultCount") if pages else None,
                        "pageCounts": [x.get("parsedCandidateCount") for x in pages],
                        "publishAllowed": False},
                       indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        raise
    out.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n",
                   encoding="utf-8")
    print(json.dumps({
        "officialCount": merged["reportedResultCount"],
        "pageCount": merged["paginationEvidence"]["pagesVisited"],
        "sourceObservedCards": merged["parsedCandidateCount"],
        "explicitCodes": merged["quality"]["explicitCaiCodes"],
        "mapPointsReported": merged["quality"]["headOfficeCoordinates"],
        "publishAllowed": merged["publishable"]
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
