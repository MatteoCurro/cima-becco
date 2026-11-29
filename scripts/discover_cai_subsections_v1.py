#!/usr/bin/env python3
"""Discover CAI subsection *candidates* from explicitly identified official directories.

The CAI 2025 social report counts 524 sections / 308 subsections. This module
does not translate those aggregate numbers into fictional entities. SAT local
sections are candidate CAI subsections, not independent national CAI sections.
Only a current official CAI identifier and verified parent can promote a
candidate into the Atlas via the strict organization G0/G1 import pipeline.
No public/ data, personal contact details, member counts or copied prose.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
from html import unescape
import json
from pathlib import Path
import re
import time
import unicodedata
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

TARGET_2025 = {"sections": 524, "subsections": 308}
REPORT_2025 = "https://www.cai.it/wp-content/uploads/2026/06/Bilancio-Sociale_CAI-2025_Web.pdf"
ALLOWED_HOSTS = {"organizzazione.cai.it", "www.sat.tn.it", "www.caibergamo.it", "www.caicampania.it", "www.caitorino.it"}
MAX_HTML_BYTES = 1_500_000
CHILD_PATTERN = re.compile(
    r"^sottosezione\s+(?:di\s+)?(.{2,115}?)\s*\(\s*sez\.?\s+di\s+(.{2,90}?)\s*\)$", re.I)
SECTION_CHILD_PATTERN = re.compile(
    r"^sottosezione\s+(?:di\s+)?(.{2,115}?)$", re.I)


def compact(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\xa0", " ")).strip()


def normalized_name(value: str) -> str:
    value = unicodedata.normalize("NFKD", compact(value).casefold())
    # Zero-width format characters occasionally split words in CAI HTML.
    # They are not word boundaries; do not let them break exact witnesses.
    return re.sub(r"[^a-z0-9]+", " ", "".join(
        x for x in value if not unicodedata.combining(x)
        and unicodedata.category(x) != "Cf")).strip()


def source_has_explicit_subsection_witness(
        normalized_visible_text: str, name: str, parent: str, label: str) -> bool:
    """Require source-visible child AND explicit parent in one bounded label.

    This is used only for manually configured official-page witnesses, never
    for automatic CAI codes, membership, addresses or inferred hierarchy.
    """
    # Real CAI Calabria HTML (live pilot 29/11/2026) contains the
    # malformed visual label "SOTTOSE ZIONE SERRE CALABRE". Repair
    # *only* this lexical split for preconfigured official witnesses;
    # section/parent identity still has to match the same visible label.
    normalized_visible_text = re.sub(
        r"\b(?:sottose\s+zione|sotto\s+sezione)\b",
        "sottosezione", normalized_visible_text)
    if normalized_name(label) in normalized_visible_text:
        return True
    child = re.escape(normalized_name(name))
    mother = re.escape(normalized_name(parent))
    # A CAI page may say "Sottosezione di ..." or "sezione di ..." rather
    # than the abbreviated fixture "Sez. di ...". Permit up to three
    # intervening visible words, not an arbitrary cross-page association.
    expression = (r"\bsottosezione(?:\s+di)?\s+" + child
                  + r"(?:\s+[a-z0-9]+){0,3}\s+sez(?:ione)?\s+di\s+"
                  + mother + r"\b")
    return re.search(expression, normalized_visible_text) is not None


class DirectoryText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.anchors = []
        self.text_blocks = []
        self._href = None
        self._chunks = []
        self._ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template"}:
            self._ignored += 1
        if tag == "a" and not self._ignored:
            self._href = dict(attrs).get("href")
            self._chunks = []

    def handle_data(self, data):
        if self._ignored:
            return
        txt = compact(data)
        if txt:
            self.text_blocks.append(txt)
            if self._href is not None:
                self._chunks.append(txt)

    def handle_endtag(self, tag):
        if tag in {"script", "style", "template"}:
            self._ignored = max(0, self._ignored - 1)
        if tag == "a" and self._href is not None:
            txt = compact(" ".join(self._chunks))
            if txt:
                self.anchors.append((txt, self._href))
            self._href = None
            self._chunks = []


def source_ok(source: dict) -> None:
    url = source.get("url", "")
    u = urlparse(url)
    if not u.scheme == "https" or u.hostname not in ALLOWED_HOSTS or u.username:
        raise ValueError("Source must be an allowlisted official HTTPS site")
    if source.get("mode") not in {"sat_local_sections", "parent_section_list", "regional_list", "regional_heading_blocks", "parent_section_links"}:
        raise ValueError("Unknown official directory mode")
    if not source.get("region"):
        raise ValueError("Region required")
    if source["mode"] not in {"regional_list", "regional_heading_blocks"} and not source.get("parentName"):
        raise ValueError("Explicit official parent required")
    if source["mode"] == "sat_local_sections" and u.path != "/sezioni/":
        raise ValueError("SAT directory URL mismatch")
    if source["mode"] == "parent_section_list" and u.hostname not in {"organizzazione.cai.it", "www.caibergamo.it"}:
        raise ValueError("CAI parent directory URL mismatch")
    if source["mode"] == "parent_section_links" and (u.hostname != "www.caitorino.it" or u.path != "/gruppi-sottosezioni/"):
        raise ValueError("CAI parent anchor directory URL mismatch")
    if source["mode"] == "regional_list" and u.hostname != "organizzazione.cai.it":
        raise ValueError("CAI regional directory URL mismatch")
    if source["mode"] == "regional_heading_blocks" and (u.hostname != "www.caicampania.it" or u.path != "/chi-siamo/sottosezioni/"):
        raise ValueError("Campania official directory URL mismatch")


def fetch(source: dict) -> str:
    source_ok(source)
    req = Request(source["url"], headers={
        "User-Agent": "CimaBecco-OfficialCAI-Directory/1.0 (+https://www.cimabecco.it)",
        "Accept": "text/html"})
    with urlopen(req, timeout=25) as response:
        dest = urlparse(response.geturl())
        if response.status != 200 or dest.hostname != urlparse(source["url"]).hostname:
            raise RuntimeError("Official directory HTTP status / redirect host invalid")
        data = response.read(MAX_HTML_BYTES + 1)
    if len(data) > MAX_HTML_BYTES or not data:
        raise ValueError("Official directory empty or exceeds size cap")
    return data.decode("utf-8-sig", errors="replace")


def entries_from_html(html: str, source: dict) -> list[dict]:
    source_ok(source)
    parser = DirectoryText()
    parser.feed(html)
    output = {}
    if source["mode"] == "sat_local_sections":
        for txt, href in parser.anchors:
            url = urljoin(source["url"], href)
            u = urlparse(url)
            if (u.hostname != "www.sat.tn.it" or not
                re.fullmatch(r"/sezioni/[a-z0-9-]+/?", u.path, re.I)):
                continue
            name = compact(txt)
            if not 2 <= len(name) <= 115 or normalized_name(name) in {"sezioni", "trento in via manci"}:
                continue
            key = normalized_name(name)
            if key:
                output.setdefault(key, {"name": name, "detailUrl": url,
                    "parentName": source["parentName"],
                    "hierarchyEvidence": "SAT_official_parent_directory_and_CAI_2025_regional_total"})
    elif source["mode"] == "parent_section_links":
        # CAI Torino distinguishes its actual SOTTOSEZIONI from Gruppi.
        # Follow only explicit subsection anchor labels on the official
        # section domain, never generic site navigation 'Gruppi' or schools.
        by_path = {}
        for label, href in parser.anchors:
            m = re.match(r"^sottosezione\s+(?:(?:di)\s+)?(.{2,85}?)\s*(?:>.*)?$", compact(label), re.I)
            if not m:
                continue
            url = urljoin(source["url"], href)
            parsed = urlparse(url)
            if parsed.scheme != "https" or parsed.hostname != "www.caitorino.it":
                continue
            name = compact(m.group(1)).split(" - ")[0].strip(" >")
            if not name or len(name) > 85:
                continue
            # Same source page often links both brief menu label and expanded
            # descriptive label; keep the most specific visible name.
            path_key = parsed.path.rstrip("/")
            older = by_path.get(path_key)
            if older is None or len(name) > len(older["name"]):
                by_path[path_key] = {"name": name, "detailUrl": url,
                                    "parentName": source["parentName"],
                                    "hierarchyEvidence": "CAI_parent_official_subsection_links"}
        for row in by_path.values():
            output.setdefault(normalized_name(row["name"]), row)
    elif source["mode"] == "regional_heading_blocks":
        # Campania publishes paired headings: "Sottosezione di X" followed
        # immediately by "sottosezione della sezione di Y". Ignore people
        # and addresses, never infer parents from nearby page sections.
        entries = parser.text_blocks
        explicit_parent = re.compile(
            r"^sottosezione\s+della\s+sezione\s+di\s+(.{2,90})$", re.I)
        for i, label in enumerate(entries):
            m = SECTION_CHILD_PATTERN.fullmatch(compact(label))
            if m is None:
                continue
            sibling = [explicit_parent.fullmatch(compact(v))
                       for v in entries[i+1:i+3]]
            proof = next((match for match in sibling if match is not None), None)
            if proof is None:
                continue
            name, parent = compact(m.group(1)), compact(proof.group(1))
            key = normalized_name(parent) + "/" + normalized_name(name)
            if key not in output:
                output[key] = {"name": name, "parentName": parent,
                               "detailUrl": None,
                               "hierarchyEvidence": "CAI_regional_explicit_heading_parent"}
    else:
        # A dedicated parent-section page can prove organizational hierarchy;
        # a regional page must explicitly state "(Sez. di Parent)".
        for txt in parser.text_blocks + [v[0] for v in parser.anchors]:
            label = compact(txt)
            if source["mode"] == "regional_list":
                m = CHILD_PATTERN.fullmatch(label)
                if not m:
                    continue
                name, parent = (compact(x) for x in m.groups())
                proof = "CAI_regional_explicit_parent"
            else:
                m = SECTION_CHILD_PATTERN.fullmatch(label)
                if not m:
                    continue
                name, parent = compact(m.group(1)), source["parentName"]
                proof = "CAI_parent_section_official_list"
            if not name or not parent or len(name) > 115 or len(parent) > 90:
                continue
            key = normalized_name(parent) + "/" + normalized_name(name)
            if key.strip("/") and key not in output:
                output[key] = {"name": name, "parentName": parent,
                               "detailUrl": None, "hierarchyEvidence": proof}
    if source["mode"] == "regional_list":
        # A CAI page can wrap subsection titles in nested spans/strong elements.
        # The minimal HTMLParser records each text node; recover a *complete*
        # label only when the source explicitly prints the section parent in
        # the same text span. This is not a proximity/name-based parent guess.
        visible_text = compact(unescape(re.sub(r"<[^>]+>", " ", html)))
        inline = re.compile(
            r"sottosezione\s+(?:di\s+)?(.{2,115}?)\s*"
            r"\(\s*sez\.?\s+di\s+(.{2,90}?)\s*\)", re.I)
        for match in inline.finditer(visible_text):
            name, parent = (compact(v) for v in match.groups())
            if (not name or not parent or "sottosezione" in name.casefold()
                or len(name) > 115 or len(parent) > 90):
                continue
            key = normalized_name(parent) + "/" + normalized_name(name)
            output.setdefault(key, {"name": name, "parentName": parent,
                                    "detailUrl": None,
                                    "hierarchyEvidence": "CAI_regional_explicit_parent_html_text"})
    if source["mode"] == "regional_list" and source.get("explicitLabelWitnesses"):
        # Some official labels are split across markup with unusual Unicode.
        # A witness is only admitted if the complete SECTION+PARENT text is
        # actually present in the visible CAI page; no phantom subsections.
        visible = normalized_name(" ".join(parser.text_blocks))
        for label in source["explicitLabelWitnesses"]:
            label = compact(label)
            match = CHILD_PATTERN.fullmatch(label)
            if not match:
                continue
            name, parent = [compact(x) for x in match.groups()]
            if not source_has_explicit_subsection_witness(
                    visible, name, parent, label):
                continue
            key = normalized_name(parent) + "/" + normalized_name(name)
            output.setdefault(key, {"name": name, "parentName": parent,
                                    "detailUrl": None,
                                    "hierarchyEvidence": "CAI_regional_exact_visible_parent_witness"})
    return list(output.values())


def resolve_parent(candidates: list[dict], verified_parent_data: dict | None) -> int:
    if verified_parent_data is None:
        return 0
    organizations = verified_parent_data.get("organizations")
    if not isinstance(organizations, list):
        raise ValueError("Verified parents input needs organizations[]")
    names = {}
    for org in organizations:
        source_id = org.get("sourceIds", {}).get("cai", {})
        evidence = org.get("identityEvidence", {})
        if (source_id.get("tipo") != "sezione" or
            evidence.get("crosscheck") != "same_CAI_code+same_subtype+exact_name" or
            evidence.get("verifiedAgainstCurrentKeyedApiAt") is None):
            continue
        key = normalized_name(org.get("name", ""))
        names.setdefault(key, []).append(org)
    linked = 0
    for cand in candidates:
        found = names.get(normalized_name(cand["parentName"]), [])
        if len(found) != 1:
            continue
        cand["parentOrganizationId"] = found[0]["organizationId"]
        cand["reviewReasons"].remove("parent_current_cai_code_unverified")
        linked += 1
    return linked


def build(sources: list[dict], html_by_url: dict[str, str],
          checked_at: str, verified_parent_data: dict | None = None) -> dict:
    if not isinstance(sources, list) or not 1 <= len(sources) <= 50:
        raise ValueError("Bounded official source list required")
    all_candidates = {}
    stats = []
    conflicts = []
    for src in sources:
        source_ok(src)
        if src["url"] not in html_by_url:
            raise ValueError("Missing successful source download")
        items = entries_from_html(html_by_url[src["url"]], src)
        stats.append({"url": src["url"], "region": src["region"],
                      "mode": src["mode"], "candidateCount": len(items),
                      "meetsConfiguredFloor": len(items) >= src.get("minimumCount", 1)})
        for item in items:
            key = normalized_name(src["region"]) + "/" + normalized_name(item["parentName"]) + "/" + normalized_name(item["name"])
            if key in all_candidates:
                prev = all_candidates[key]
                if item.get("detailUrl") and prev.get("detailUrl") not in {None, item["detailUrl"]}:
                    conflicts.append(key)
                continue
            item.update({"candidateId": "cai-subsection-candidate:" +
                         sha256(key.encode("utf-8")).hexdigest()[:20],
                         "kind": "organization_candidate", "subtype": "cai_subsection",
                         "sourceIds": {"cai": None}, "regionReported": src["region"],
                         "sourceUrl": src["url"], "checkedAt": checked_at,
                         "parentOrganizationId": None,
                         "quality": {"gate": "discovery_only", "publishable": False,
                                     "seoIndexable": False},
                         "reviewReasons": ["official_subsection_code_unverified",
                                           "parent_current_cai_code_unverified"]})
            all_candidates[key] = item
    output = sorted(all_candidates.values(), key=lambda x: x["candidateId"])
    linked = resolve_parent(output, verified_parent_data)
    return {"schemaVersion": "CAI_SUBSECTION_CANDIDATES_V1", "checkedAt": checked_at,
            "referenceSource": REPORT_2025, "referenceYear": 2025,
            "target": TARGET_2025, "nationalCurrentCoverageVerified": False,
            "publishable": False, "subsections": output,
            "sourceStats": stats,
            "quality": {"candidateCount": len(output), "verifiedParentLinks": linked,
                        "verifiedSubsectionCodes": 0, "currentG2": 0,
                        "remainingToSourceReference": max(0, 308 - len(output)),
                        "allSourceFloorsPassed": all(x["meetsConfiguredFloor"] for x in stats),
                        "conflicts": conflicts}}



def fetch_with_coverage_retry(source: dict, *, sleep_seconds: float = 1) -> str:
    """Retry once when an official HTTP-200 body silently loses its cards.

    The *second* source still has to pass the unchanged floor in build().
    Never manufacture a candidate from a previous response.
    """
    source_html = fetch(source)
    found = len(entries_from_html(source_html, source))
    required = source.get("minimumCount", 1)
    if found >= required:
        return source_html
    print("CAI_SOURCE_BELOW_FLOOR_RETRY", json.dumps({
        "url": source["url"], "observed": found,
        "minimum": required}, ensure_ascii=False))
    time.sleep(sleep_seconds)
    return fetch(source)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", default="scripts/cai_subsection_official_sources_v1.json")
    p.add_argument("--verified-parents", help="Current, separately verified CAI G0 records")
    p.add_argument("--offline-snapshots", help="JSON object: official URL -> fixture HTML")
    p.add_argument("--output", default="build/cai-subsections-v1/candidates.json")
    args = p.parse_args()
    src = json.loads(Path(args.sources).read_text(encoding="utf-8"))
    offline = (json.loads(Path(args.offline_snapshots).read_text(encoding="utf-8"))
               if args.offline_snapshots else None)
    html = {}
    errors = []
    for item in src:
        try:
            source_ok(item)
            html[item["url"]] = (offline[item["url"]] if offline is not None
                                 else fetch_with_coverage_retry(item))
        except (RuntimeError, ValueError, KeyError, OSError) as exc:
            errors.append({"url": item.get("url"), "reason": type(exc).__name__,
                           "message": str(exc)[:150]})
    parents = (json.loads(Path(args.verified_parents).read_text(encoding="utf-8"))
               if args.verified_parents else None)
    # No degraded output may quietly pass as a full catalog.
    subset = [s for s in src if s["url"] in html]
    result = build(subset, html, datetime.now(timezone.utc).isoformat(timespec="seconds"),
                   parents) if subset else {"subsections": [], "quality": {}}
    result["sourceFailures"] = errors
    # When an official source misses its coverage floor, expose only a tiny
    # normalized text window around a *preconfigured* witness for diagnosis.
    # This does not invent a record or lower the fail-closed quality gate.
    for src, stat in zip(subset, result.get("sourceStats", [])):
        if stat["meetsConfiguredFloor"] or not src.get("explicitLabelWitnesses"):
            continue
        diagnostic_parser = DirectoryText()
        diagnostic_parser.feed(html[src["url"]])
        visible = normalized_name(" ".join(diagnostic_parser.text_blocks))
        for witness in src["explicitLabelWitnesses"]:
            match = CHILD_PATTERN.fullmatch(compact(witness))
            if not match:
                continue
            name, parent = match.groups()
            index = visible.find(normalized_name(name))
            print("CAI_MISSING_SOURCE_WITNESS", json.dumps({
                "source": src["url"],
                "expectedName": name,
                "expectedParent": parent,
                "nameVisible": index >= 0,
                "parentVisible": normalized_name(parent) in visible,
                "nearName": visible[max(index - 32, 0):index + 110]
                    if index >= 0 else None,
                "matchingAnchorLabels": [
                    compact(t)[:120] for t, _ in diagnostic_parser.anchors
                    if normalized_name(name) in normalized_name(t)
                ][:3],
            }, ensure_ascii=False))
    out = Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Discovery candidates are never publishable")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"quality": result.get("quality"), "sourceFailures": errors},
                     ensure_ascii=False))
    if errors or not result["quality"].get("allSourceFloorsPassed") or result["quality"].get("conflicts"):
        raise RuntimeError("CAI subsection source coverage degraded: keep prior snapshot")


if __name__ == "__main__":
    main()
