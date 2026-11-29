#!/usr/bin/env python3
"""Import verified public stage GPX into Cima Becco's existing trekking atlas.

Source identity and geometry have separate gates. This does not build routes by
joining nearby roads/paths or infer official stages from similarly named OSM ways.
Only GPX bytes downloaded from the exact source link become stage geometries.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock
from datetime import date, timedelta
from hashlib import sha256
from html.parser import HTMLParser
from math import asin, cos, radians, sin, sqrt
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
import json
import re
import sys
import time
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "public" / "data"
OUTPUT = DATA / "atlas" / "official-trek-stage-harvest-v1.json"
TRACKS = DATA / "trekking-tracks"
SAT = ROOT / "scripts" / "trekking_stage_sources_v1.json"
CAMMINO_URL = "https://www.regione.vda.it/risorsenaturali/Sentieristica/Cammino_Balteo/Tappe/default_i.aspx"
GTA_INDEX = (
    "https://www.piemonteoutdoor.it/it/attivita/escursionismo/gta-grande-traversata-delle-alpi-tratto-nord-piemonte",
    "https://www.piemonteoutdoor.it/it/attivita/escursionismo/gta-grande-traversata-delle-alpi-tratto-centro-piemonte",
    "https://www.piemonteoutdoor.it/it/attivita/escursionismo/gta-grande-traversata-delle-alpi-tratto-sud-piemonte",
)
# SAT's shared GPX endpoint rate-limits bursts (HTTP 429). One request
# every 12 seconds only for SAT, while independent providers remain parallel.
# The per-process cache avoids re-downloading validated GPX on future runs.
SAT_REQUEST_INTERVAL = 12.0
SAT_LOCK = Lock()
SAT_LAST_REQUEST = [0.0]
CAI_REQUEST_INTERVAL = 1.5
CAI_LOCK = Lock()
CAI_LAST_REQUEST = [0.0]

def pace_cai_request():
    with CAI_LOCK:
        now = time.monotonic()
        delay = CAI_REQUEST_INTERVAL - (now - CAI_LAST_REQUEST[0])
        if delay > 0:
            time.sleep(delay)
        CAI_LAST_REQUEST[0] = time.monotonic()


def pace_sat_request():
    with SAT_LOCK:
        now = time.monotonic()
        delay = SAT_REQUEST_INTERVAL - (now - SAT_LAST_REQUEST[0])
        if delay > 0:
            time.sleep(delay)
        SAT_LAST_REQUEST[0] = time.monotonic()

ALLOWED_HOSTS = {"www.regione.vda.it", "regione.vda.it",
                 "balteus.lovevda.it",
                 "www.lovevda.it","lovevda.it",
                 "www.dolomitibrentatrek.it", "dolomitibrentatrek.it",
                 "www.visittrentino.info", "visittrentino.info",
                 "www.outdooractive.com","outdooractive.com",
                 "www.gardatrentino.it","gardatrentino.it",
                 "www.visitvaldisole.it","visitvaldisole.it",
                 "www.piemonteoutdoor.it", "piemonteoutdoor.it",
                 "sentieri.sat.tn.it",
                 "www.sat.tn.it","sat.tn.it",
                 "altaviadolomitibellunesi.it","www.altaviadolomitibellunesi.it",
                 "www.dolomiti.it","dolomiti.it",
                 "altaviatreks.com","www.altaviatreks.com",
                 "www.meranerland.org","meranerland.org",
                 "www.traillegs.app","traillegs.app",
                 "sentieroitalia.cai.it",
                 "r3-it.storage.cloud.it"}
# The regional site has one actual GPX for each of these published stages.
CAMMINO_PAIRS = (
    ("Pont-Saint-Martin", "Lillianes"), ("Lillianes", "Fontainemore"),
    ("Fontainemore", "Donnas"), ("Donnas", "Arnad"),
    ("Arnad", "Challand-Saint-Victor"), ("Challand-Saint-Victor", "Saint-Vincent"),
    ("Saint-Vincent", "La Magdeleine"), ("La Magdeleine", "Verrayes"),
    ("Verrayes", "Nus"), ("Nus", "Roisan"), ("Roisan", "Doues"),
    ("Doues", "Arpuilles"), ("Arpuilles", "Vétan"), ("Vétan", "La Salle"),
    ("La Salle", "Avise"), ("Avise", "Introd"), ("Introd", "Villeneuve"),
    ("Villeneuve", "Aymavilles"), ("Aymavilles", "Aosta"),
    ("Aosta", "Fénis"), ("Fénis", "Châtillon"), ("Châtillon", "Verrès"),
    ("Verrès", "Pontboset"), ("Pontboset", "Pont-Saint-Martin"),
)

def clean(text):
    return re.sub(r"\s+", " ", text.replace("\xa0", " ")).strip()

class Tokens(HTMLParser):
    """Ordered readable content and anchors, insensitive to HTML nesting."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.items = []
        self.href = None
        self.anchor_text = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.skip += 1
        if self.skip:
            return
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.anchor_text = []

    def handle_data(self, data):
        if self.skip:
            return
        value = clean(data)
        if not value:
            return
        if self.href is not None:
            self.anchor_text.append(value)
        else:
            self.items.append(("text", value, ""))

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self.skip = max(0, self.skip - 1)
            return
        if tag == "a" and self.href is not None:
            self.items.append(("link", clean(" ".join(self.anchor_text)), self.href))
            self.href = None
            self.anchor_text = []

def parse_html(body):
    t = Tokens()
    t.feed(body.decode("utf-8", "replace"))
    return t.items

def verified_url(base, value):
    url = urljoin(base, (value or "").strip())
    p = urlparse(url)
    if p.scheme != "https" or p.hostname not in ALLOWED_HOSTS:
        raise ValueError("Unexpected source host: " + url)
    return url

def fetch(url, max_bytes=3_000_000, timeout=20):
    verified_url(url, url)
    if urlparse(url).hostname == "sentieri.sat.tn.it":
        pace_sat_request()
    if urlparse(url).hostname == "sentieroitalia.cai.it":
        pace_cai_request()
    request = Request(url, headers={
        "User-Agent": "CimaBecco-StageAtlas/1.0 (+https://www.cimabecco.it/)",
        "Accept": "text/html,application/gpx+xml,application/xml,text/xml,*/*",
    })
    with urlopen(request, timeout=timeout) as response:
        final = response.geturl()
        verified_url(final, final)
        content = response.read(max_bytes + 1)
        if len(content) > max_bytes:
            raise ValueError("Source response exceeds cap")
        return content

def discover_cammino(body):
    links = [(text, href) for typ, text, href in parse_html(body)
             if typ == "link" and re.search(r"\bfile\s*gpx\b", text, re.I)]
    if len(links) != len(CAMMINO_PAIRS):
        raise ValueError("Cammino Balteo index changed: expected 24 GPX, got %s" % len(links))
    result = []
    for i, ((start, finish), (_, href)) in enumerate(zip(CAMMINO_PAIRS, links), 1):
        sid = "CB %02d" % i
        result.append({
            "sourceStageId": sid, "number": i, "slug": "tappa-cb-%02d" % i,
            "type": "source_published_stage",
            "from": start, "to": finish, "sourceUrl": CAMMINO_URL,
            "sourceProvider": "Regione autonoma Valle d'Aosta",
            "sourceIndex": CAMMINO_URL, "gpxUrl": verified_url(CAMMINO_URL, href),
            "sourceReview": "La Regione segnala possibili interruzioni e tratti non percorribili: GPX non equivale ad apertura.",
        })
    return result

def split_gta_title(text):
    m = re.search(r"\btappa\s*(\d{1,3})([a-z]?)\b[\s:–-]*(.+)", clean(text), re.I)
    if not m:
        return None
    number = int(m.group(1))
    suffix = m.group(2).upper()
    rest = m.group(3).strip(" :—–-")
    # A named start and end are required; no fabricated endpoints.
    pieces = re.split(r"\s+[-–—]\s+", rest, maxsplit=1)
    if len(pieces) != 2 or not all(clean(x) for x in pieces):
        return None
    start, finish = [clean(s) for s in pieces]
    if len(start) > 110 or len(finish) > 120 or number > 160:
        return None
    return number, suffix, start, finish

def discover_gta(body, index_url):
    by_id = {}
    for typ, label, href in parse_html(body):
        if typ != "link" or "gta" not in label.lower() or "tappa" not in label.lower():
            continue
        item = split_gta_title(label)
        if item is None:
            continue
        number, suffix, start, finish = item
        try:
            page_url = verified_url(index_url, href)
        except ValueError:
            continue
        if "/gta-" not in urlparse(page_url).path.lower():
            continue
        sid = "GTA %d%s" % (number, suffix)
        stage = {
            "sourceStageId": sid, "number": number,
            "slug": ("variante-" if suffix else "tappa-") + "gta-%d%s" % (number, suffix.lower()),
            "type": "documented_variant" if suffix else "source_published_stage",
            "from": start, "to": finish, "sourceUrl": page_url,
            "sourceIndex": index_url, "sourceProvider": "PiemonteOutdoor",
        }
        if suffix:
            stage["variantLabel"] = "GTA %d%s" % (number, suffix)
            stage["mainStageSlug"] = "tappa-gta-%d" % number
        by_id[sid] = stage
    if len(by_id) < 5:
        raise ValueError("GTA source index has too few identifiable stages: " + index_url)
    return list(by_id.values())

def labeled_value(items, label):
    label = label.casefold()
    for i, (_, value, _) in enumerate(items):
        if value.casefold() != label:
            continue
        for typ, candidate, _ in items[i + 1:i + 6]:
            if candidate and candidate.casefold() != label:
                return candidate
    return None

def enrich_gta(stage, body):
    items = parse_html(body)
    url = stage["sourceUrl"]
    out = dict(stage)
    for typ, label, href in items:
        if typ == "link" and "scarica gpx" in label.casefold():
            try:
                out["gpxUrl"] = verified_url(url, href)
            except ValueError:
                pass
            break
    distance = labeled_value(items, "Lunghezza")
    gain = labeled_value(items, "Dislivello salita")
    loss = labeled_value(items, "Dislivello discesa")
    duration = labeled_value(items, "Tempo")
    difficulty = labeled_value(items, "Difficoltà")
    if distance and (m := re.search(r"(\d+(?:[.,]\d+)?)\s*km", distance, re.I)):
        out["reportedDistanceKm"] = float(m.group(1).replace(",", "."))
    for key, value in (("reportedGainM", gain), ("reportedLossM", loss)):
        if value and (m := re.search(r"(\d[\d.,]*)\s*m\b", value, re.I)):
            number = float(m.group(1).replace(".", "").replace(",", "."))
            if number <= 9000:
                out[key] = round(number)
    if duration:
        hours = re.search(r"(\d+)\s*or[ae]", duration, re.I)
        minutes = re.search(r"(\d+)\s*min", duration, re.I)
        if hours or minutes:
            value = (int(hours.group(1))*60 if hours else 0) + (int(minutes.group(1)) if minutes else 0)
            if 10 <= value <= 1800:
                out["reportedDurationMinutes"] = value
    if difficulty and 3 < len(difficulty) < 70:
        out["reportedDifficulty"] = difficulty
    return out

def haversine(a, b):
    lon1, lat1 = radians(a[0]), radians(a[1])
    lon2, lat2 = radians(b[0]), radians(b[1])
    h = sin((lat2-lat1)/2)**2 + cos(lat1)*cos(lat2)*sin((lon2-lon1)/2)**2
    return 6371 * 2 * asin(min(1.0, sqrt(h)))

def _read_points(parent, name):
    rows = []
    for p in parent:
        if p.tag.rsplit("}", 1)[-1] != name:
            continue
        lat = float(p.attrib["lat"])
        lon = float(p.attrib["lon"])
        if not (35 <= lat <= 49.5 and -1 <= lon <= 19):
            raise ValueError("Coordinate outside supported Alps/Italian coverage")
        elevation = next((q.text for q in p if q.tag.rsplit("}", 1)[-1] == "ele"), None)
        alt = float(elevation) if elevation not in ("", None) else None
        if alt is not None and not (-200 <= alt <= 5000):
            raise ValueError("Impossible source altitude")
        row = [round(lon, 6), round(lat, 6), round(alt, 1) if alt is not None else None]
        if not rows or rows[-1][:2] != row[:2]:
            rows.append(row)
    return rows

def validate_track_parts(parts):
    """Validate stage geometry consistently for sourced GPX and GeoJSON."""
    if not parts:
        raise ValueError("No full track or route; waypoints cannot become a stage")
    if sum(len(p) for p in parts) > 150000:
        raise ValueError("Unreasonably dense GPX")
    distance = gain = loss = 0.0
    altitude_points = 0
    total_points = 0
    for pts in parts:
        total_points += len(pts)
        altitude_points += sum(x[2] is not None for x in pts)
        for a, b in zip(pts, pts[1:]):
            d = haversine(a, b)
            if d > 7:
                raise ValueError("Source geometry has implausible jump within a track segment")
            distance += d
            if a[2] is not None and b[2] is not None:
                change = b[2] - a[2]
                if change >= 5:
                    gain += change
                if change <= -5:
                    loss -= change
    if not (0.2 <= distance <= 120):
        raise ValueError("Stage length outside plausible range")
    # Keep original distance computation and reduce only map display payload.
    simplified = []
    for p in parts:
        if len(p) > 1900:
            step = (len(p) - 1) // 1899 + 1
            p = p[::step] + ([] if p[-1] == p[::step][-1] else [p[-1]])
        simplified.append(p)
    has_alt = altitude_points >= total_points * .7
    return {
        "parts": simplified, "distanceKmDerived": round(distance, 2),
        "gainMDerived": round(gain) if has_alt else None,
        "lossMDerived": round(loss) if has_alt else None,
        "elevationAvailable": has_alt, "originalPointCount": total_points,
    }

def parse_gpx(raw):
    if len(raw) > 6_000_000:
        raise ValueError("GPX too large")
    root = ET.fromstring(raw)
    if root.tag.rsplit("}", 1)[-1].lower() != "gpx":
        raise ValueError("Not GPX XML")
    parts = []
    for seg in root.iter():
        if seg.tag.rsplit("}", 1)[-1] == "trkseg":
            pts = _read_points(seg, "trkpt")
            if len(pts) > 1:
                parts.append(pts)
    if not parts:
        for route in root.iter():
            if route.tag.rsplit("}", 1)[-1] == "rte":
                pts = _read_points(route, "rtept")
                if len(pts) > 1:
                    parts.append(pts)
    return validate_track_parts(parts)

def slug_for_track(stage):
    return re.sub(r"[^a-z0-9-]", "", stage["slug"])

def download_track(project, stage, prior, write, tracks_dir=TRACKS):
    source = stage.get("gpxUrl")
    key = project + "|" + stage["sourceStageId"]
    if not source:
        return key, prior.get(key), None
    rel = "trekking-tracks/%s/%s.json" % (project, slug_for_track(stage))
    path = tracks_dir / project / (slug_for_track(stage) + ".json")
    if prior.get(key) and prior[key].get("gpxUrl") == source and path.is_file():
        return key, prior[key], None
    try:
        raw = fetch(source, max_bytes=6_000_000)
        parsed = parse_gpx(raw)
        if project=="sentiero-della-pace-trentino" and stage.get("reportedDistanceKm") is not None:
            reported=float(stage["reportedDistanceKm"])
            if abs(parsed["distanceKmDerived"]-reported)>max(2.0,.35*reported):
                raise ValueError("Original Pace GPX differs from independent source stage length")
        payload = {
            "schemaVersion": "1.0", "sourceStageId": stage["sourceStageId"],
            "gpxUrl": source, "sha256OriginalGpx": sha256(raw).hexdigest(),
            "sourceGeometryCandidateMethod":stage.get("sourceGeometryCandidateMethod"),
            "sourceGpxLicenceReview":stage.get("sourceGpxLicenceReview"),
            **parsed,
        }
        if write:
            path.parent.mkdir(parents=True, exist_ok=True)
            new = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
            if not path.exists() or path.read_text(encoding="utf-8") != new:
                path.write_text(new, encoding="utf-8")
        return key, {
            "geometryPath": "/data/" + rel, "gpxUrl": source,
            "distanceKmDerived": parsed["distanceKmDerived"],
            "gainMDerived": parsed["gainMDerived"],
            "lossMDerived": parsed["lossMDerived"],
            "elevationAvailable": parsed["elevationAvailable"],
            "originalPointCount": parsed["originalPointCount"],
            "sha256OriginalGpx": payload["sha256OriginalGpx"],
        }, None
    except Exception as exc:
        return key, prior.get(key), str(exc)

def get_sources(sat_file=SAT, fetcher=fetch, only=None, cached_projects=None):
    stages = {}
    errors = []
    if only in (None, "vda"):
        from import_vda_alte_vie_v1 import discover_vda
        regional, issues = discover_vda(fetcher, cached_projects)
        stages.update(regional)
        errors.extend(issues)
    if only in (None, "dbt"):
        from import_dbt_official_stages_v1 import run as discover_dbt
        brenta,issues = discover_dbt(fetcher, cached_projects)
        if brenta:
            stages["dolomiti-brenta-trek"]=brenta
        errors.extend("Dolomiti Brenta Trek: "+x for x in issues)
    if only in (None, "sat-treks"):
        from import_sat_multi_treks_v1 import run as discover_sat_treks
        sat_treks, issues = discover_sat_treks(fetcher,cached_projects)
        stages.update(sat_treks)
        errors.extend(issues)
    if only in (None, "bellunesi-vigilius-frassati"):
        from import_bellunesi_vigilius_frassati_v1 import run as discover_walking_stages
        official,issues=discover_walking_stages(fetcher,cached_projects)
        stages.update(official)
        errors.extend(issues)
    if only in (None, "dolomiti-editions"):
        from import_dolomiti_edition_stages_v1 import run as discover_dolomiti_editions
        edition, issues = discover_dolomiti_editions(fetcher,cached_projects)
        stages.update(edition)
        errors.extend(issues)
    if only in (None, "merano"):
        from import_merano_stages_v1 import run as discover_merano
        merano,issues=discover_merano(fetcher,cached_projects)
        stages.update(merano)
        errors.extend(issues)
    if only in (None, "tmb"):
        from import_tmb_regional_v1 import run as discover_tmb
        tour, issues = discover_tmb(fetcher,cached_projects)
        stages.update(tour)
        errors.extend(issues)
    if only in (None, "alpiedi"):
        from import_alpiedi_sat_v1 import run as discover_alpiedi
        ledro, issues = discover_alpiedi(fetcher,cached_projects)
        stages.update(ledro)
        errors.extend(issues)
    if only in (None, "frassati-pastori"):
        from import_frassati_pastori_v1 import run as discover_frassati_pastori
        sourced, issues = discover_frassati_pastori(fetcher,cached_projects)
        stages.update(sourced)
        errors.extend(issues)
    if only in (None, "perimetro"):
        from import_perimetro_sat_pdf_v1 import run as discover_perimetro
        historical, issues = discover_perimetro(fetcher,cached_projects)
        stages.update(historical)
        errors.extend(issues)
    if only in (None, "via-alpina"):
        from import_via_alpina_116_v1 import run as discover_via_alpina
        modern, issues = discover_via_alpina(fetcher,cached_projects)
        stages.update(modern)
        errors.extend(issues)
    if only in (None, "av9"):
        from import_av9_independent_v1 import run as discover_av9
        publisher, issues = discover_av9(fetcher,cached_projects)
        stages.update(publisher)
        errors.extend(issues)
    if only in (None, "pace-35"):
        from import_sentiero_pace_35_v1 import run as discover_pace
        pace, issues = discover_pace(fetcher,cached_projects)
        stages.update(pace)
        errors.extend(issues)
    if only in (None, "cammino"):
        try:
            stages["cammino-balteo"] = discover_cammino(fetcher(CAMMINO_URL))
        except Exception as exc:
            errors.append("Cammino Balteo: " + str(exc))
    if only in (None, "gta"):
        gta = {}
        old_gta={x["sourceStageId"]:x for x in
                 (cached_projects or {}).get("gta-grande-traversata-alpi",[])}
        for index_url in GTA_INDEX:
            try:
                listed = discover_gta(fetcher(index_url), index_url)
                gta.update({s["sourceStageId"]: s for s in listed})
            except Exception as exc:
                errors.append("GTA index: " + str(exc))
        if gta:
            output = []
            pending=[]
            for stage in gta.values():
                old=old_gta.get(stage["sourceStageId"],{})
                checked=old.get("detailCheckedOn")
                stale=bool(checked and checked < (date.today()-timedelta(days=30)).isoformat())
                if (old.get("sourceUrl")==stage["sourceUrl"] and old.get("gpxUrl")
                        and not stale):
                    output.append({**stage,**old,
                        "detailCheckedOn":old.get("detailCheckedOn") or date.today().isoformat()})
                else:
                    pending.append(stage)
            with ThreadPoolExecutor(max_workers=5) as pool:
                futures = {pool.submit(fetcher, s["sourceUrl"]): s for s in pending}
                for future in as_completed(futures):
                    stage = futures[future]
                    try:
                        enriched=enrich_gta(stage, future.result())
                        enriched["detailCheckedOn"]=date.today().isoformat()
                        output.append(enriched)
                    except Exception as exc:
                        errors.append(stage["sourceStageId"] + ": " + str(exc))
                        output.append(old_gta.get(stage["sourceStageId"],stage))
            stages["gta-grande-traversata-alpi"] = sorted(
                output, key=lambda s: (s["number"], s.get("type") == "documented_variant",
                                       s["sourceStageId"]))
    sat_doc = json.loads(sat_file.read_text(encoding="utf-8"))
    for project, obj in sat_doc["projects"].items():
        if only not in (None, "sat"):
            continue
        stages[project] = [dict(s) for s in obj["mainStages"] + obj["variants"]]
        for stage in stages[project]:
            if "slug" not in stage:
                sid = stage["sourceStageId"].lower()
                if "variante" in sid:
                    base, _, suffix = sid.partition(" variante ")
                    stage["slug"] = ("variante-" + base.replace(" ", "-") + "-" +
                                     re.sub(r"[^a-z0-9]+", "-", suffix).strip("-"))
                else:
                    stage["slug"] = "tappa-" + re.sub(r"[^a-z0-9]+", "-", sid).strip("-")
    return stages, errors

def run(write=False, only=None, output=OUTPUT, tracks_dir=TRACKS, sat_file=SAT, fetcher=fetch):
    prior = {"schemaVersion": "1.0", "projects": {}, "tracks": {}}
    if output.is_file():
        prior = json.loads(output.read_text(encoding="utf-8"))
        if prior.get("schemaVersion") != "1.0":
            raise ValueError("Unexpected prior trekking harvest schema")
    observed, errors = get_sources(sat_file, fetcher, only, prior.get("projects"))
    projects = {k: list(v) for k, v in prior.get("projects", {}).items()}
    for project, rows in observed.items():
        if project not in ("cammino-balteo", "gta-grande-traversata-alpi",
                            "alta-via-valle-aosta-1", "alta-via-valle-aosta-2",
                            "dolomiti-brenta-trek",
                            "alta-via-del-porfido", "sentiero-san-vili",
                            "itinerario-marchetti",
                            "alta-via-dolomiti-bellunesi", "via-vigilius",
                            "sentiero-frassati-trentino",
                            "alta-via-dolomiti-1", "alta-via-dolomiti-2",
                            "alta-via-dolomiti-3", "alta-via-dolomiti-4",
                            "alta-via-dolomiti-5", "alta-via-dolomiti-6",
                            "alta-via-dolomiti-7", "alta-via-dolomiti-8",
                            "alta-via-merano", "tour-du-mont-blanc",
                            "alpiedi-ledro-alps-trek", "sentiero-frassati-trentino",
                            "alta-via-dei-pastori","perimetro-del-trentino", "via-alpina", "alta-via-dolomiti-9",
                            "sentiero-della-pace-trentino"):
            continue
        existing = {r["sourceStageId"]: r for r in projects.get(project, [])}
        for row in rows:
            # Retry a partially unavailable detail without erasing previously
            # verified fields (GPX link, time, ascent etc).
            saved = existing.get(row["sourceStageId"], {})
            existing[row["sourceStageId"]] = {**saved, **row}
        projects[project] = sorted(
            existing.values(), key=lambda s: (s["number"], s["sourceStageId"]))
    tracks = dict(prior.get("tracks", {}))
    requests = [(project, s) for project, stages in observed.items() for s in stages
                if s.get("gpxUrl") and s.get("detailVerified") is not False]
    # The SAT GPX server enforces ~12 seconds between requests. Cap uncached
    # work per run to avoid starving the CAI/OSM stages and Actions timeout;
    # verified cached files are already present and require no download.
    max_sat_uncached = 12
    used_sat_uncached = 0
    bounded_requests = []
    queued_sat = 0
    for project, stage in requests:
        key=project+"|"+stage["sourceStageId"]
        existing=tracks.get(key) or {}
        path=tracks_dir/project/(slug_for_track(stage)+".json")
        is_cached=(existing.get("gpxUrl")==stage["gpxUrl"] and path.is_file())
        if stage["gpxUrl"].startswith("https://sentieri.sat.tn.it/") and not is_cached:
            if used_sat_uncached >= max_sat_uncached:
                queued_sat += 1
                continue
            used_sat_uncached += 1
        bounded_requests.append((project,stage))
    with ThreadPoolExecutor(max_workers=5) as pool:
        futures = [pool.submit(download_track, project, stage, tracks, write, tracks_dir)
                   for project, stage in bounded_requests]
        for future in as_completed(futures):
            key, meta, error = future.result()
            if meta:
                tracks[key] = meta
            if error:
                errors.append(key + " GPX: " + error)
    result = {
        "schemaVersion": "1.0", "projects": projects,
        "tracks": dict(sorted(tracks.items())),
    }
    if write and (not output.exists() or
                  json.loads(output.read_text(encoding="utf-8")) != result):
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False,
                                     sort_keys=True, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "projects": {k: len(v) for k, v in sorted(projects.items())},
        "geoVerified": len(result["tracks"]), "queuedSatGpxDownloads": queued_sat,
        "newSatGpxAttempted": used_sat_uncached, "sourceErrors": len(errors),
        "errorExamples": errors[:12], "write": write, "output": str(output),
    }, ensure_ascii=False))
    return result, errors

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--only", choices=("sat", "cammino", "gta", "vda", "dbt", "sat-treks", "bellunesi-vigilius-frassati", "dolomiti-editions", "merano", "tmb", "alpiedi", "frassati-pastori", "perimetro","via-alpina","av9","pace-35"))
    args = parser.parse_args()
    run(write=args.write, only=args.only)
