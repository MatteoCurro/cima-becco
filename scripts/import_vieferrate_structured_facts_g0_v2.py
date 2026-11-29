#!/usr/bin/env python3
"""Conservative factual enrichment of ALL 249 VieFerrate source documents.

Preserve original source names, URL, mountain group and region, and only
unambiguous technical facts. Never copy narrative, photograph, PDF, comments,
public web rating, GPX or map from the site. Physical OSM locations stay
separate until independently verified sameAs. No Outdooractive API.

Read AGENTS.md; docs/MODELLO_METADATI_E_LAYOUT.md §§1,12,30-32.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError

from import_vieferrate_historical_source_g0_v1 import (
    ROOT, approved_url, retrieve,
)

RELEASE = "FERRATA_VIEFERRATE_DOCUMENTED_TECHNICAL_FACTS_G0_V2"
ORIGINAL = Path("public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json")
OUT = Path("build/via-ferrata-g0/vieferrate-technical-facts-v2.json")
MAX_CHARS_PER_SECTION = 18000

SECTIONS = {
    "CARATTERISTICHE": "characteristics",
    "LA FERRATA": "technical",
    "AVVICINAMENTO": "approach",
    "DISCESA": "descent",
    "RITORNO": "descent",
    "PERCORSO STRADALE": "road",
    "ACCESSO": "approach",
    "CONSIDERAZIONI": "considerations",
}
GRADE_LABELS = {
    "estremamente difficile": "estremamente difficile",
    "molto difficile": "molto difficile",
    "difficile": "difficile",
    "medio difficile": "medio difficile",
    "media": "media",
    "medio": "medio",
    "facile": "facile",
}
FIXED_EQUIPMENT = {
    "safety_cable": r"\b(?:cavo|cavi|fune|funi)\s+(?:metallic[aoie]|d[' ]acciaio)|\bcavo\b",
    "chains": r"\bcatene?\b",
    "ladder": r"\bscal(?:a|e)\s+(?:metallic[ahie]|di\s+ferro)|\bscalette?\b",
    "rungs": r"\b(?:pioli|piolo|cambre?|pedivelle?)\b",
    "steps": r"\b(?:staffe|staffa|gradini\s+metallici)\b",
    "suspension_bridge": r"\b(?:ponte\s+tibetano|ponte\s+sospeso|ponti\s+tibetani|ponti\s+sospesi)\b",
    "tunnel": r"\b(?:galleria|gallerie)\b",
}
PERSONAL_EQUIPMENT = {
    "helmet": r"\b(?:casco|caschetto)\b",
    "harness": r"\b(?:imbrago|imbracatura)\b",
    "via_ferrata_set": r"\b(?:kit|set)\s+(?:da|di|per)\s+ferrata\b",
    "headlamp": r"\b(?:lampada\s+frontale|torcia\s+(?:luminosa|frontale)|frontalino)\b",
    "gloves": r"\bguanti\b",
}
RECOMMENDATION_WORDS = re.compile(
    r"\b(?:obbligatori[aoie]?|necessari[aoie]?|indispensabil[ei]|consigliat[aoie]?|"
    r"util[ei]|occorre|serve|servono|munirs[iì]|indossar[ei]|portar[ei]|"
    r"richiest[oi]|raccomandat[oi])\b", re.I)
# A detail page may describe historical equipment, never claim inspection/safety.
TIME = re.compile(
    r"(?<!\d)(?:(\d{1,2})\s*[.:]\s*([0-5]\d)\s*h\b|"
    r"(\d{1,2})\s*(?:h\b|ore?\b)|(\d{1,3})\s*['′](?=\s|$)|"
    r"(\d{1,3})\s*min(?:ut[oi])?\b)", re.I)
METRES = re.compile(r"(?<!\d)(\d{2,4})\s*(?:m\b|mt\b|metri\b)", re.I)
PAIR = re.compile(
    r"(?<!\d)(\d{2,4})\s*(?:m\b|mt\b|metri\b).{0,100}?\bdi\s+cui\b"
    r".{0,32}?(?<!\d)(\d{2,4})\s*(?:m\b|mt\b|metri\b)", re.I)
LAT_LON = re.compile(
    r"\b(?:latitudine|lat)\s*[:=]\s*([34]\d[.,]\d{4,7})"
    r"\s*[,; ]+\s*(?:longitudine|longitude|lon|lng)\s*[:=]\s*"
    r"((?:[5-9]|1\d)[.,]\d{4,7})\b", re.I)
NE = re.compile(
    r"\bN\s*([34]\d[.,]\d{4,7})\s*[,;/ ]+\s*E\s*((?:[5-9]|1\d)[.,]\d{4,7})\b", re.I)


def compact(value):
    return " ".join((value or "").split())


class FactsHTML(HTMLParser):
    """Only headings and two small technical blocks are read into ephemeral RAM."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.section = None
        self.skip = 0
        self.head_tag = None
        self.heading = []
        self.data = defaultdict(list)
        self.comments = False

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        descriptor = (props.get("id") or "") + " " + (props.get("class") or "")
        if re.search(r"(?:^|[\s_-])(?:jcomments|comment-form|comments-list|comment-list)(?:$|[\s_-])",
                     descriptor, re.I):
            self.comments = True
            self.section = None
        if tag in ("script", "style", "noscript"):
            self.skip += 1
            return
        if self.skip or self.comments:
            return
        if re.fullmatch("h[1-6]", tag):
            self.head_tag = tag
            self.heading = []
            return
        if self.section and tag in ("li", "p", "br", "div"):
            self.data[self.section].append("\n")

    def handle_data(self, value):
        if self.skip or self.comments:
            return
        if self.head_tag:
            self.heading.append(value)
        elif self.section and sum(map(len, self.data[self.section])) < MAX_CHARS_PER_SECTION:
            self.data[self.section].append(value)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self.skip:
            self.skip -= 1
            return
        if self.skip or self.comments:
            return
        if self.head_tag == tag:
            heading = compact(" ".join(self.heading)).upper()
            if "COMMENTI" in heading or heading.startswith("AGGIUNGI COMMENTO"):
                self.comments = True
                self.section = None
            else:
                self.section = SECTIONS.get(heading)
            self.head_tag = None
            self.heading = []
        elif self.section and tag in ("li", "p", "div"):
            self.data[self.section].append("\n")

    def section_text(self, name):
        return "\n".join(compact(s) for s in "".join(self.data.get(name, [])).splitlines()
                         if compact(s))[:MAX_CHARS_PER_SECTION]


def strict_grade(characteristics):
    # Only a categorical assertion at the beginning of a characteristics item
    # or an explicit field; "some difficult passages" is not a technical grade.
    found = []
    for line in characteristics.splitlines():
        line = compact(line).lower()
        if not line:
            continue
        explicit = re.search(r"\b(?:difficolt[aà]|grado|livello\s+di\s+difficolt[aà])\s*[:=\-]\s*"
                             r"(estremamente difficile|molto difficile|medio difficile|difficile|media|medio|facile)\b", line)
        initial = re.match(r"^(estremamente difficile|molto difficile|medio difficile|difficile|media|medio|facile)"
                           r"(?:[.:;,]|$|\s+(?:via|ferrata|percorso|itinerario|con|ma)\b)", line)
        match = explicit or initial
        if match:
            found.append(match.group(1))
    unique = sorted(set(found))
    return (unique[0] if len(unique) == 1 else None), unique


def role_for_time(line, start, end):
    context = compact(line[max(0,start-38):min(len(line),end+85)]).lower()
    after = compact(line[end:end+65]).lower()
    before = compact(line[max(0,start-45):start]).lower()
    for part in (after, before, context):
        if re.search(r"\b(?:sola\s+ferrata|la\s+ferrata|tratto\s+attrezzato|"
                     r"tratti\s+attrezzati|via\s+attrezzata)\b", part):
            return "technical_section"
        if re.search(r"\b(?:attacco|avvicinamento)\b", part):
            return "approach"
        if re.search(r"\b(?:ritorno|discesa|rientro)\b", part):
            return "descent"
        if re.search(r"\b(?:intera\s+salita|salita\s+totale|percorso\s+completo|"
                     r"giro\s+completo|intero\s+itinerario)\b", part):
            return "whole_tour"
    return None


def time_minutes(match):
    hours, minutes, simple_h, apostrophe, simple_min = match.groups()
    if hours is not None:
        return int(hours)*60+int(minutes)
    if simple_h is not None:
        return int(simple_h)*60
    return int(apostrophe or simple_min)


def durations(characteristics):
    role_values = defaultdict(set)
    for line in characteristics.splitlines():
        matches = list(TIME.finditer(line))
        for i, m in enumerate(matches):
            # Each number belongs to its local clause, never inherit the label
            # attached to the next duration in the same bullet/list item.
            start = matches[i - 1].end() if i else 0
            stop = matches[i + 1].start() if i + 1 < len(matches) else len(line)
            clause = line[start:stop]
            role = role_for_time(clause, m.start() - start, m.end() - start)
            if role:
                val = time_minutes(m)
                if 5 <= val <= 1440:
                    role_values[role].add(val)
    return ({k: next(iter(v)) if len(v) == 1 else None for k,v in sorted(role_values.items())},
            {k: sorted(v) for k,v in role_values.items() if len(v)>1})


def verticals(characteristics):
    total = set()
    technical = set()
    for line in characteristics.splitlines():
        line = compact(line).lower()
        match = PAIR.search(line)
        if match and (re.search(r"\b(?:ferrata|attrezzat)\w*\b", line) and
                      (re.search(r"\b(?:salita|dislivello|totale|intera)\b", line)
                       or re.search(r"\bdi\s+cui\b", line))):
            first, second = int(match.group(1)), int(match.group(2))
            if 10 <= second <= first <= 3500:
                total.add(first)
                technical.add(second)
        elif re.search(r"\bdislivello\b", line):
            values = [int(m.group(1)) for m in METRES.finditer(line)]
            if len(values) == 1 and 10 <= values[0] <= 3500:
                if re.search(r"\b(?:ferrata|attrezzat)\w*\b", line):
                    technical.add(values[0])
                elif re.search(r"\b(?:totale|intera\s+salita|complessivo)\b", line):
                    total.add(values[0])
    return ({"wholeTourGainM": next(iter(total)) if len(total)==1 else None,
             "technicalEquippedPartGainM": next(iter(technical)) if len(technical)==1 else None},
            bool(len(total)>1 or len(technical)>1))


def fixed_equipment(technical_text):
    found = []
    for key,pattern in FIXED_EQUIPMENT.items():
        if re.search(pattern, technical_text, re.I):
            found.append(key)
    return found


def personal_equipment(source_text):
    found = []
    for line in source_text.splitlines():
        if not RECOMMENDATION_WORDS.search(line):
            continue
        for key,pattern in PERSONAL_EQUIPMENT.items():
            if re.search(pattern,line,re.I):
                found.append(key)
    return sorted(set(found))


def explicit_coordinates(text):
    candidates = []
    for regex in (LAT_LON, NE):
        for match in regex.finditer(text):
            lat = float(match.group(1).replace(",","."))
            lng = float(match.group(2).replace(",","."))
            if 35 <= lat <= 49 and 5 <= lng <= 20:
                pair = [round(lat,7),round(lng,7)]
                if pair not in candidates:
                    candidates.append(pair)
    # Multiple different coordinates might mean parking, start, summit,
    # or technical exit, so no selected point is asserted.
    if len(candidates)!=1:
        return None, len(candidates)
    return {"lat":candidates[0][0],"lng":candidates[0][1],
            "role":"source_coordinate_unclassified_not_technical_entry",
            "sourcePositionVerified":False,"routingAllowed":False}, 1


def extract_detail(html):
    parser=FactsHTML()
    parser.feed(html)
    characteristics = parser.section_text("characteristics")
    technical = parser.section_text("technical")
    approach = parser.section_text("approach")
    desc = parser.section_text("descent")
    grade, choices = strict_grade(characteristics)
    times, time_conflicts = durations(characteristics)
    gain, gain_conflict = verticals(characteristics)
    geo, coordinate_mentions = explicit_coordinates(
        "\n".join((characteristics,approach,technical,desc)))
    return {
        "sourceDifficultyOriginal": grade,
        "sourceDifficultySystem": "vieferrate_historical_descriptive_italian"
                                  if grade is not None else None,
        "sourceDifficultyCandidateLabels": choices,
        "timeMinutesByContext": times,
        "timeConflictCandidates": time_conflicts,
        "heightGainMByContext": gain,
        "heightConflict": gain_conflict,
        "fixedFeaturesMentionedHistorically": fixed_equipment(technical),
        "personalGearMentionedWithAdviceHistorically": personal_equipment(
            characteristics+"\n"+technical),
        "explicitSourceCoordinates":geo,
        "explicitCoordinatePairsRecognized":coordinate_mentions,
        "sourceTechnicalSectionObserved": bool(technical),
        "sourceCharacteristicSectionObserved": bool(characteristics),
        "sourceNarrativesCopied": False,
    }


def build(original, html_by_url, unavailable, *, captured_at):
    if original.get("releaseChannel") != "FERRATA_VIEFERRATE_HISTORICAL_SOURCE_INDEX_G0_V1":
        raise ValueError("Not a previously reviewed VieFerrate index")
    records=original.get("records",[])
    if len(records)!=249 or len({x["sourceId"] for x in records})!=249:
        raise ValueError("National VieFerrate source index not complete")
    expected={r["sourceUrl"] for r in records}
    if set(html_by_url)&set(unavailable) or set(html_by_url)|set(unavailable)!=expected:
        raise ValueError("Incomplete or foreign source-detail census")
    rows=[]
    for original_record in records:
        url=approved_url(original_record["sourceUrl"])
        if url != original_record["sourceUrl"]:
            raise ValueError("Source URLs changed unexpectedly")
        entry={
            "sourceId":original_record["sourceId"],
            "sourceUrl":url,
            "sourceNameOriginal":original_record["sourceNameOriginal"],
            "sourceGroupOriginal":original_record.get("sourceGroupOriginal"),
            "sourceIndexUrl":original_record.get("sourceIndexUrl"),
            "sourceRegionUrlSegment":url.split("/pag-relazioni/",1)[1].split("/",1)[0],
            "sourceDetailStatus":"parsed" if url in html_by_url else "source_unavailable",
            "sourceDetailErrorClass":unavailable.get(url),
            "facts":extract_detail(html_by_url[url]) if url in html_by_url else None,
            "qualityGate":"G0","isPublished":False,"seoIndexable":False,
            "sameAsOSMVerified":False,"routingAllowed":False,
            "currentOperationalStatus":None,
            "sourcePositionVerified":False,
        }
        rows.append(entry)
    counts=Counter()
    for row in rows:
        counts["sourceDocuments"]+=1
        if row["facts"] is None:
            counts["unavailableDetails"]+=1
            continue
        counts["parsedDetails"]+=1
        f=row["facts"]
        counts["withExplicitDifficulty"]+=bool(f["sourceDifficultyOriginal"])
        counts["withHistoricalFixedEquipment"]+=bool(f["fixedFeaturesMentionedHistorically"])
        counts["withHistoricalPersonalGearAdvice"]+=bool(f["personalGearMentionedWithAdviceHistorically"])
        counts["withTechnicalPartDuration"]+=f["timeMinutesByContext"].get("technical_section") is not None
        counts["withApproachDuration"]+=f["timeMinutesByContext"].get("approach") is not None
        counts["withWholeTourGain"]+=f["heightGainMByContext"]["wholeTourGainM"] is not None
        counts["withTechnicalPartGain"]+=f["heightGainMByContext"]["technicalEquippedPartGainM"] is not None
        counts["withOneUnclassifiedExplicitCoordinate"]+=f["explicitSourceCoordinates"] is not None
        counts["withMultipleExplicitCoordinates"]+=f["explicitCoordinatePairsRecognized"]>1
        counts["withTimeConflicts"]+=bool(f["timeConflictCandidates"])
        counts["withVerticalConflicts"]+=f["heightConflict"]
    return {
        "releaseChannel":RELEASE, "schemaVersion":"2.0",
        "sourceCheckedAtUtc":captured_at,
        "qualityGate":"G0","isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "sourceAttribution":"VieFerrate.it, original authors; names, historical technical facts and direct source URLs only",
        "licenceVariant":"unverified_do_not_republish_copyright_text",
        "sourceOfTruth":"original_published_article",
        "technicalEntryExitVerified":False,"sameAsOSMVerified":False,
        "newG1":0,"newG2":0,
        "counts":dict(sorted(counts.items())),
        "records":rows,
        "interpretation":[
            "These 249 records are documentary articles, NOT 249 unique physical ferratas.",
            "No narrative, article markup, photos, ratings, comments or GPX are republished.",
            "Difficulty labels are historic descriptive words, NOT UIAA, A-F, CAI or OSM grades.",
            "Fixed features and personal-gear mentions are historical text observations, NOT current safety certification.",
            "Times and elevation distinguish equipped portion, approach, descent and whole tour; unknown is null.",
            "Explicit source coordinates do not establish the technical entrance or route geometry.",
            "OSM geographic candidates are separate G0 records pending independently verified identity.",
        ],
    }


def fetch_records(original, delay):
    records=original["records"]
    available={}
    unavailable={}
    for index,record in enumerate(records):
        url=approved_url(record["sourceUrl"])
        try:
            available[url]=retrieve(url)
        except (HTTPError,URLError,TimeoutError,OSError,ValueError) as exc:
            unavailable[url]=type(exc).__name__
        if index < len(records)-1:
            time.sleep(delay)
    return available,unavailable


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-index",type=Path,default=ORIGINAL)
    p.add_argument("--out",type=Path,default=OUT)
    p.add_argument("--delay",type=float,default=.40)
    args=p.parse_args()
    if not .30<=args.delay<=3:
        raise SystemExit("Polite and bounded request pacing required")
    repo=Path(__file__).resolve().parents[1]
    output=args.out.resolve()
    if not output.is_relative_to((repo/"build").resolve()):
        raise SystemExit("Full document audit may only be saved in build/")
    data=json.loads(args.source_index.read_text(encoding="utf-8"))
    if len(data.get("records",[])) != 249:
        raise SystemExit("Source index must contain all 249 original documents")
    html,errors=fetch_records(data,args.delay)
    report=build(data,html,errors,captured_at=datetime.now(timezone.utc).isoformat())
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,ensure_ascii=False,sort_keys=True,indent=2)+"\n",
                      encoding="utf-8")
    print(json.dumps(report["counts"],ensure_ascii=False,sort_keys=True))
    if report["counts"]["parsedDetails"]<220:
        raise SystemExit("Inadequate source detail coverage; preserve artifact for diagnosis")


if __name__=="__main__":
    main()
