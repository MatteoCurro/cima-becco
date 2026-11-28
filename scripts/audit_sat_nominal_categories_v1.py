#!/usr/bin/env python3
"""Audit the official SAT *historical* nominal categories SA / SAA / VF (G0).

The nominal catalogue PDF is dated 30 November 2025, while SAT's public 2026
summary shows newer totals. Do NOT use a 2025 classification as proof of the
current 2026 category. No geometry is changed, no live routes are reclassified,
and no published or routable links are generated.

Source: https://www.sat.tn.it/sentieri/catasto/
Canonical contract: docs/MODELLO_METADATI_E_LAYOUT.md §8.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/sat-nominal-catalogue-g0"
PDF_URL = "https://www.sat.tn.it/wp-content/uploads/2026/03/7.-Catasto-SAT-al-30.11.2025.pdf"
CATALOGUE_PAGE = "https://www.sat.tn.it/sentieri/catasto/"
AS_OF = "2025-11-30"
CHANNEL = "SAT_NOMINAL_CATALOGUE_CATEGORY_HISTORICAL_G0_V1"
MAX_PDF_BYTES = 25 * 1024 * 1024
CATEGORY = {"SA", "SAA", "VF"}
CODE = re.compile(r"^[EO][0-9]{3}[A-Z]?$")
LINE_CODE = re.compile(r"^\s*([EO][0-9]{3}[A-Z]?)\b")
GRADE = re.compile(r"^(T|E|EE|EEA(?:-[A-Z]+)?|EA(?:-[A-Z]+)?)$")
EXPECTED_PUBLIC_2026 = {"SA": 870, "SAA": 142, "VF": 69}


def fetch_pdf():
    req = Request(PDF_URL, headers={
        "User-Agent": "CimaBecco-SAT-historical-audit/1.0 (+https://www.cimabecco.it)",
        "Accept": "application/pdf",
    })
    try:
        with urlopen(req, timeout=85) as response:
            data = response.read(MAX_PDF_BYTES + 1)
    except (HTTPError, URLError, OSError, TimeoutError) as exc:
        raise RuntimeError(f"Historical SAT catasto source unavailable: {exc}") from exc
    if len(data) > MAX_PDF_BYTES or not data.startswith(b"%PDF-"):
        raise ValueError("Official SAT PDF missing, truncated or oversized")
    return data


def extract_text(pdf_path):
    try:
        result = subprocess.run(
            ["pdftotext", "-bbox", "-enc", "UTF-8", str(pdf_path), "-"],
            capture_output=True, text=True, timeout=65, check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(f"PDF text extractor unavailable: {exc}") from exc
    if result.returncode or not result.stdout.strip():
        raise RuntimeError("SAT source PDF has no extractable text; do not OCR or guess")
    return result.stdout


def parse_catalogue_text(text):
    """Column-aligned PDF rows. Fail closed on ambiguous/missing columns."""
    records = []
    review = []
    code_lines = 0
    for line_number, original_line in enumerate(text.splitlines(), 1):
        m = LINE_CODE.match(original_line)
        if not m:
            continue
        code = m.group(1)
        code_lines += 1
        columns = [s.strip() for s in re.split(r"\s{2,}", original_line.strip()) if s.strip()]
        category_positions = [
            i for i, col in enumerate(columns) if col in CATEGORY and i > 0
            and GRADE.fullmatch(columns[i-1])
        ]
        if len(category_positions) != 1 or columns[0] != code:
            review.append({"code": code, "line": line_number,
                           "reason": "ambiguous_or_missing_category_column",
                           "sourceLineSample": original_line.strip()[:220]})
            continue
        idx = category_positions[0]
        tail = columns[idx+1:]
        if len(tail) < 2 or not tail[-1].isdigit() or not tail[-2].isdigit():
            review.append({"code": code, "line": line_number,
                           "reason": "missing_length_columns",
                           "sourceLineSample": original_line.strip()[:220]})
            continue
        records.append({
            "satTrailNumber": code,
            "historicalOfficialCategory": columns[idx],
            "originalDifficulty2025": columns[idx-1],
            "historicalLengthInclinedM": int(tail[-2]),
            "historicalEquippedLengthM": int(tail[-1]),
            "sourceDate": AS_OF,
            "sourceUrl": PDF_URL,
            "sourceLineNumber": line_number,
            "kind": "SAT_historical_nominal_catalogue_row",
            "quality": {"gate": "G0", "current2026CategoryVerified": False,
                        "sourceYear": 2025},
        })
    if not records:
        raise ValueError("No reliably parsed SAT PDF categories")
    return records, review, code_lines



def parse_catalogue_bbox(markup):
    """Read confirmed PDF column positions, not unreliable extracted spaces.

    Official source 12-page PDF: code at x=19, difficulty x=239.52,
    type x=289.08, length x=731–735, equipment x=805–809.
    Ambiguity fails closed and does not classify current 2026 routes.
    """
    try:
        root = ET.fromstring(markup)
    except ET.ParseError as exc:
        raise ValueError(f"Invalid PDF bbox XML: {exc}") from exc
    pages = [e for e in root.iter() if e.tag.rsplit("}", 1)[-1] == "page"]
    if not pages:
        raise ValueError("No PDF bbox pages")
    records, review, code_lines = [], [], 0
    for page_no, page in enumerate(pages, 1):
        try:
            width, height = float(page.attrib["width"]), float(page.attrib["height"])
        except (KeyError, ValueError) as exc:
            raise ValueError("Missing PDF page dimensions") from exc
        if not (830 <= width <= 850 and 1180 <= height <= 1210):
            raise ValueError("Unrecognised official PDF layout: no safe category parsing")
        words = []
        for e in page.iter():
            if e.tag.rsplit("}", 1)[-1] != "word":
                continue
            try:
                words.append((float(e.attrib["xMin"]), float(e.attrib["yMin"]),
                              (e.text or "").strip()))
            except (KeyError, ValueError) as exc:
                raise ValueError("PDF text without positional evidence") from exc
        for x, y, code in words:
            if not 17 <= x <= 21 or not CODE.fullmatch(code):
                continue
            code_lines += 1
            same_row = [(xx, val) for xx, yy, val in words if abs(yy-y) < 1.8]
            def col(low, high, valid):
                return [val for xx, val in same_row if low <= xx <= high and valid(val)]
            types = col(287, 293, lambda w: w in CATEGORY)
            lengths = col(729, 740, lambda w: w.isdecimal())
            # Four-digit equipped lengths begin at x=801.0 (e.g. O305A: 1065m).
            equipment = col(799, 814, lambda w: w.isdecimal())
            grades = col(237, 242, lambda w: bool(GRADE.fullmatch(w)))
            if len(types) != 1 or len(lengths) != 1 or len(equipment) != 1:
                review.append({"code": code, "pdfPage": page_no,
                               "reason": "ambiguous_source_column_coordinates"})
                continue
            if len(grades) != 1:
                review.append({"code": code, "pdfPage": page_no,
                               "reason": "historical_difficulty_cell_unreadable"})
            records.append({
                "satTrailNumber": code, "historicalOfficialCategory": types[0],
                "originalDifficulty2025": grades[0] if len(grades) == 1 else None,
                "historicalLengthInclinedM": int(lengths[0]),
                "historicalEquippedLengthM": int(equipment[0]),
                "sourceDate": AS_OF, "sourceUrl": PDF_URL,
                "sourcePdfPage": page_no, "kind": "SAT_historical_nominal_catalogue_row",
                "quality": {"gate": "G0", "current2026CategoryVerified": False,
                            "sourceYear": 2025,
                            "categoryMethod": "fixed_source_pdf_column_bbox_v1",
                            "historicalDifficultyCellReadable": len(grades) == 1},
            })
    if not records:
        raise ValueError("No official category fields at verified PDF coordinates")
    return records, review, code_lines


def match_with_kml(records, current):
    if (current.get("releaseChannel") != "SAT_TRAILS_TYPED_SOURCE_G0_V1" or
        current.get("isPublished") is not False or
        not isinstance(current.get("records"), list)):
        raise ValueError("SAT 2026 source-only KML audit required")
    current_counts = Counter(row.get("sourceIds", {}).get("satTrailNumberReported")
                             for row in current["records"])
    by_code = {row.get("sourceIds", {}).get("satTrailNumberReported"): row
               for row in current["records"]}
    pdf_count = Counter(r["satTrailNumber"] for r in records)
    rows = []
    counts = Counter()
    for row in records:
        code = row["satTrailNumber"]
        if pdf_count[code] != 1:
            counts["historicalDuplicateCodes"] += 1
            rows.append({"satTrailNumber": code, "status": "historical_duplicate",
                         "historicalOfficialCategory": row["historicalOfficialCategory"]})
            continue
        if current_counts[code] != 1:
            label = "current_duplicate" if current_counts[code] > 1 else "absent_in_current_kml"
            counts[label] += 1
            rows.append({"satTrailNumber": code, "status": label,
                         "historicalOfficialCategory": row["historicalOfficialCategory"]})
            continue
        live = by_code[code]
        historic_grade = row["originalDifficulty2025"]
        current_grade = (live.get("originalDifficulty") or {}).get("value")
        historic_length = row["historicalLengthInclinedM"]
        current_length = (live.get("facts", {}).get("lengthInclinedReportedM") or {}).get("value")
        grade_matches = historic_grade is not None and historic_grade == current_grade
        length_delta = abs(current_length - historic_length) if isinstance(current_length, int) else None
        length_within_5pct = (length_delta is not None and
                              length_delta <= max(20, historic_length * 0.05))
        qa_clean = not live.get("quality", {}).get("requiresReview")
        status = ("historical_grade_unreadable" if historic_grade is None else
                  "historical_consistent_review_only" if grade_matches and
                  length_within_5pct and qa_clean else "historical_current_conflict")
        counts[status] += 1
        rows.append({
            "satTrailNumber": code,
            "status": status,
            "historicalOfficialCategory": row["historicalOfficialCategory"],
            "historicalDifficulty": historic_grade,
            "currentKmlDifficulty": current_grade,
            "historicalEquippedLengthM": row["historicalEquippedLengthM"],
            "historicalLengthInclinedM": historic_length,
            "currentKmlLengthInclinedM": current_length,
            "lengthDeltaM": length_delta,
            "difficultyExactMatch": grade_matches,
            "lengthWithinFivePercent": length_within_5pct,
            "currentKmlQaClean": qa_clean,
            "quality": {"gate":"G0", "current2026CategoryVerified": False,
                        "classificationCanBePublished": False,
                        "sourceAsOf": AS_OF},
        })
    counts["rowsCompared"] = len(rows)
    counts["currentKmlSourceRows"] = len(current["records"])
    counts["historicalPdfUniqueCodes"] = len(pdf_count)
    counts["currentUniqueCodeCount"] = sum(n == 1 for n in current_counts.values())
    counts["currentCodesAbsentInHistoricalPdf"] = sum(
        1 for n, amount in current_counts.items() if n not in pdf_count and amount >= 1)
    return rows, dict(sorted(counts.items()))


def build_audit(pdf, text, current, retrieved_at):
    if not isinstance(pdf, bytes) or not pdf.startswith(b"%PDF-"):
        raise ValueError("Original PDF bytes and signature required")
    if len(pdf) > MAX_PDF_BYTES:
        raise ValueError("Source PDF size exceeds safety limit")
    records, review, source_lines = (parse_catalogue_bbox(text) if "<html" in text[:500] else parse_catalogue_text(text))
    matched, compare_counts = match_with_kml(records, current)
    hist_codes = Counter(r["satTrailNumber"] for r in records)
    by_category = dict(sorted(Counter(r["historicalOfficialCategory"] for r in records).items()))
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False, "current2026CategoriesVerified": False,
        "source": {"name": "Società degli Alpinisti Tridentini (SAT)",
                   "nominalCatalogueUrl": PDF_URL, "overviewUrl": CATALOGUE_PAGE,
                   "historicalAsOf": AS_OF,
                   "retrievedAt": retrieved_at,
                   "originalPdfSha256": sha256(pdf).hexdigest(),
                   "pdfTextSha256": sha256(text.encode("utf-8")).hexdigest(),
                   "currentKmlSourceSha256": current.get("sourceArchiveSha256"),
                   "historicalCategoryFieldName": "ed PAT",
                   "historicalCategoryExtractionMethod": (
                       "fixed_source_pdf_column_bbox_v1" if "<html" in text[:500]
                       else "double_spaced_layout_fixture_v1")},
        "counts": {"pdfRowsWithCode": source_lines,
                   "historicalCategoryRecordsParsed": len(records),
                   "historicalCategoryRowsForReview": len(review),
                   "historicalDuplicateCodeGroups": sum(v > 1 for v in hist_codes.values()),
                   "historicalCategoryDistribution": by_category,
                   "historicalCategoriesNumericallyEqualPublic2026Summary": (
                       by_category == EXPECTED_PUBLIC_2026),
                   "public2026OverviewOnlyNotRowVerified": EXPECTED_PUBLIC_2026,
                   **compare_counts},
        "historicalSourceRecords": records,
        "historicalComparisonsOnly": matched,
        "parseReview": review[:100],
        "quality": {"gate": "G0", "current2026CategoryVerified": False,
                    "officialCategory2025Parsed": True,
                    "automaticFerrataClassificationAllowed": False,
                    "historicalCategoriesNotPromoted": True,
                    "osmWayFerrataSegmentsModified": False,
                    "existingRouteOverlaysModified": False,
                    "publicationAllowed": False,
                    "routingAllowed": False},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pdf", type=Path, help="Use original offline historical SAT PDF")
    parser.add_argument("--text", type=Path, help="Use pre-extracted pdf text for offline test")
    parser.add_argument("--current-kml", required=True, type=Path)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    raw = args.pdf.read_bytes() if args.pdf else fetch_pdf()
    args.out.mkdir(parents=True, exist_ok=True)
    pdf = args.out / "source-sat-nominal-catasto-2025.pdf"
    pdf.write_bytes(raw)
    txt = args.text.read_text(encoding="utf-8") if args.text else extract_text(pdf)
    current = json.loads(args.current_kml.read_text(encoding="utf-8"))
    audit = build_audit(raw, txt, current, retrieved_at=datetime.now(timezone.utc).isoformat())
    (args.out / "source-sat-nominal-catasto-2025-layout.txt").write_text(txt, encoding="utf-8")
    (args.out / "sat-historical-category-audit-g0.json").write_text(
        json.dumps(audit, ensure_ascii=False, sort_keys=True, indent=2)+"\n",
        encoding="utf-8")
    print(json.dumps(audit["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, OSError) as exc:
        sys.exit(str(exc))
