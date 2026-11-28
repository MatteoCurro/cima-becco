#!/usr/bin/env python3
"""Strict source-page adapter for Valle d'Aosta Alta Via 1 and 2.

Every stage is evidenced by its own regional detail page. Navigation links
only discover the *next* original page, never geometrically join tracks.
"""
from __future__ import annotations

from datetime import date, timedelta
from urllib.parse import parse_qs, urlparse
import re

from import_trekking_stage_gpx_v1 import clean, parse_html, verified_url

VDA_PROJECTS = {
    1: ("alta-via-valle-aosta-1", 17,
        "https://balteus.lovevda.it/it/banca-dati/7/alte-vie/valle-d-aosta/donnas-sassa/2977"),
    2: ("alta-via-valle-aosta-2", 14,
        "https://balteus.lovevda.it/it/banca-dati/7/alte-vie/valle-d-aosta/courmayeur-rifugio-elisabetta-soldini/2976"),
}
STAGE_PATH = re.compile(r"^/it/banca-dati/7/alte-vie/valle-d-aosta/[^/?#]+/\d+/?$")


def field(tokens, label):
    rows = [clean(v) for typ, v, _ in tokens if typ == "text" and clean(v)]
    for i, value in enumerate(rows):
        if value.casefold().rstrip(":") == label.casefold():
            return rows[i + 1] if i + 1 < len(rows) else None
    return None


def place(raw):
    if not raw or len(raw) > 160:
        raise ValueError("Missing or implausible official stage endpoint")
    # Elevation is a separate measured/source-reported fact, not part of place identity.
    match = re.fullmatch(r"(.+?)\s*\(\s*(\d{1,2}(?:\.\d{3})*|\d{3,4})\s*m\s*\)", raw)
    name = clean(match.group(1) if match else raw)
    if not name or len(name) > 125:
        raise ValueError("Invalid official stage endpoint")
    elevation = int(match.group(2).replace(".", "")) if match else None
    if elevation is not None and not (0 <= elevation <= 4800):
        elevation = None
    return name, elevation


def stage_detail(html, number, trek_number, source_url):
    """Only technical facts and exact source-linked GPS, not source prose."""
    tokens = parse_html(html)
    texts = [clean(x) for typ, x, _ in tokens if typ == "text"]
    if not any(re.fullmatch(r"Tappa\s*"+str(number), t, re.I) for t in texts[:35]):
        raise ValueError("Source stage number does not match expected official order")
    if not any(re.search(r"Alta\s+Via\s+n\s*[°º.]?\s*"+str(trek_number)+r"\b", t, re.I)
               for t in texts[:60]):
        raise ValueError("Source page does not identify requested Alta Via")
    fr, start_ele = place(field(tokens, "Partenza"))
    to, end_ele = place(field(tokens, "Arrivo"))
    if fr.casefold() == to.casefold():
        raise ValueError("Source stage has identical endpoints")

    duration_raw = field(tokens, "Durata andata") or ""
    duration_match = re.fullmatch(r"\s*(\d{1,2})\s*h\s*(\d{1,2})\s*", duration_raw, re.I)
    if not duration_match:
        raise ValueError("Source stage missing an independently reported duration")
    duration = int(duration_match.group(1))*60 + int(duration_match.group(2))
    if not (10 <= duration <= 1800):
        raise ValueError("Source stage duration outside verified range")

    gain = loss = None
    displacement = field(tokens, "Dislivello") or ""
    if m := re.search(r"\+\s*(\d{1,2}(?:\.\d{3})*|\d{1,4})\s*m\s*-\s*(\d{1,2}(?:\.\d{3})*|\d{1,4})\s*m", displacement, re.I):
        gain = int(m.group(1).replace(".", ""))
        loss = int(m.group(2).replace(".", ""))
        if gain > 7000 or loss > 7000:
            gain = loss = None

    gpx = []
    next_links = []
    for typ, label, href in tokens:
        if typ != "link":
            continue
        try:
            url = verified_url(source_url, href)
        except ValueError:
            continue
        u = urlparse(url)
        if u.hostname != "balteus.lovevda.it":
            continue
        if label.casefold() == "gpx" and u.path.startswith("/staticmap/percorsotracciato1/") and parse_qs(u.query).get("estensione") == ["gpx"]:
            gpx.append(url)
        if clean(label).casefold() == f"tappa {number+1}" and STAGE_PATH.fullmatch(u.path):
            next_links.append(url)
    if len(set(gpx)) != 1:
        raise ValueError("Missing unique official stage GPX URL")
    if len(set(next_links)) > 1:
        raise ValueError("Conflicting next-stage links on regional source page")

    row = {
        "sourceStageId": f"VDA{trek_number} {number:02d}",
        "number": number,
        "slug": f"tappa-vda{trek_number}-{number:02d}",
        "type": "source_published_stage",
        "from": fr, "to": to,
        "sourceUrl": source_url,
        "sourceProvider": "Regione autonoma Valle d'Aosta — Alte Vie",
        "sourceIndex": VDA_PROJECTS[trek_number][2],
        "sourceCheckedOn": date.today().isoformat(),
        "sourceStageNumberVerified": True,
        "reportedDurationMinutes": duration,
        "reportedGainM": gain, "reportedLossM": loss,
        "reportedStartElevationM": start_ele,
        "reportedEndElevationM": end_ele,
        "gpxUrl": gpx[0],
    }
    return row, next_links[0] if next_links else None


def discover_vda(fetcher, prior=None):
    """Finite source navigation with checkpoint-safe partial failure semantics."""
    projects, errors = {}, []
    for trek_number, (slug, expected, first_url) in VDA_PROJECTS.items():
        previous = {r["sourceStageId"]: r for r in (prior or {}).get(slug, [])}
        # A verified full sequence rarely changes; avoid 31 page fetches on
        # every twice-daily run. Partial or expired sequences still retry.
        cutoff = (date.today()-timedelta(days=30)).isoformat()
        if (len(previous) == expected and
                all(p.get("sourceCheckedOn","") >= cutoff
                    and p.get("sourceStageNumberVerified") is True
                    for p in previous.values())):
            projects[slug] = sorted(previous.values(), key=lambda x: x["number"])
            continue
        current_url = first_url
        seen = set()
        rows = []
        for number in range(1, expected+1):
            if not current_url or current_url in seen:
                errors.append(f"{slug}: official sequence interrupted at stage {number}")
                break
            seen.add(current_url)
            try:
                row, following = stage_detail(fetcher(current_url), number,
                                              trek_number, current_url)
            except Exception as exc:
                errors.append(f"{slug}, stage {number}: {exc}")
                break
            before = previous.get(row["sourceStageId"], {})
            if before.get("sourceUrl") == row["sourceUrl"]:
                # Preserve prior independently verified detail facts and GPX metadata.
                row = {**before, **row}
            rows.append(row)
            current_url = following
        if len(rows) != expected:
            errors.append(f"{slug}: {len(rows)}/{expected} official stages verified in this run")
        if rows:
            # Do not erase cached later stages when the official site is down.
            by_id = dict(previous)
            by_id.update({r["sourceStageId"]: r for r in rows})
            projects[slug] = sorted(by_id.values(), key=lambda x: x["number"])
        elif previous:
            projects[slug] = sorted(previous.values(), key=lambda x: x["number"])
    return projects, errors
