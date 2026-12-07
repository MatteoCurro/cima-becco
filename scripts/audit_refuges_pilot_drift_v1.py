"""Audit live shelter identity continuity separately from the immutable publisher smoke."""
import argparse
import json
from math import isfinite
import re
from collections import Counter
from pathlib import Path

OSM_SOURCE = re.compile(r"https://www\.openstreetmap\.org/((?:node|way|relation)/[1-9]\d*)")
SHELTERS = {"rifugio", "bivacco"}
# Exact observed legacy/source differences, not approval of any official type.
# Evidence, versions and rationale: docs/RIFUGI_PILOTA_OSM_QA.md.
KNOWN_OSM_TRANSITIONS = {
    "way/148898617": ("rifugio", "bivacco"),
    "node/7857094858": ("rifugio", "bivacco"),
    "node/2397050017": ("rifugio", "bivacco"),
    "node/8735866880": ("rifugio", "bivacco"),
    "way/43330269": ("bivacco", "rifugio"),
    # Source-replayed split of wilderness huts; not a public classification.
    "node/11077000110": ("rifugio", "bivacco"),
    "node/1261908246": ("rifugio", "bivacco"),
    "node/14344305435": ("rifugio", "bivacco"),
    "node/6524253891": ("rifugio", "bivacco"),
    "way/1163083715": ("rifugio", "bivacco"),
    "way/175876228": ("rifugio", "bivacco"),
    "way/199050050": ("rifugio", "bivacco"),
    "way/199052540": ("rifugio", "bivacco"),
    "way/199052559": ("rifugio", "bivacco"),
    "way/199054410": ("rifugio", "bivacco"),
    "way/199054434": ("rifugio", "bivacco"),
    "way/199054447": ("rifugio", "bivacco"),
    "way/199054531": ("rifugio", "bivacco"),
    "way/199488213": ("rifugio", "bivacco"),
    "way/199488229": ("rifugio", "bivacco"),
    "way/199488989": ("rifugio", "bivacco"),
    "way/199506056": ("rifugio", "bivacco"),
    "way/355470717": ("rifugio", "bivacco"),
    "way/366431762": ("rifugio", "bivacco"),
    "way/378755179": ("rifugio", "bivacco"),
    "way/438248493": ("rifugio", "bivacco"),
    "way/457171919": ("rifugio", "bivacco"),
    "way/476171140": ("rifugio", "bivacco"),
    "way/484073982": ("rifugio", "bivacco"),
    "way/59411694": ("rifugio", "bivacco"),
    "way/61319179": ("rifugio", "bivacco"),
    "way/67535840": ("rifugio", "bivacco"),
    "way/75093426": ("rifugio", "bivacco"),
    "way/75093447": ("rifugio", "bivacco"),
    "way/81246071": ("rifugio", "bivacco"),
}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def shelters(snapshot):
    by_osm = {}
    for entry in snapshot["places"]:
        if entry.get("kind") not in SHELTERS:
            continue
        match = OSM_SOURCE.fullmatch(entry.get("osmUrl", ""))
        if not match:
            raise ValueError(f"Fonte OSM mancante o invalida: {entry.get('slug')}")
        lat, lng = entry.get('lat'), entry.get('lng')
        if (type(lat) not in (int, float) or type(lng) not in (int, float)
                or not isfinite(lat) or not isfinite(lng) or abs(lat) > 90 or abs(lng) > 180):
            raise ValueError(f'Coordinate OSM mancanti o invalide: {match.group(1)}')
        ident = match.group(1)
        if ident in by_osm:
            raise ValueError(f"ID rifugio/bivacco OSM duplicato: {ident}")
        by_osm[ident] = entry["kind"]
    return by_osm


def audit(baseline, latest, staged, report):
    previous, current = shelters(baseline), shelters(latest)
    missing = sorted(previous.keys() - current.keys())
    if missing:
        raise ValueError("ID OSM rifugio/bivacco non più presenti: " + ", ".join(missing))
    transitions = {ident: (old, current[ident]) for ident, old in previous.items()
                   if old != current[ident]}
    unknown = {ident: change for ident, change in transitions.items()
               if KNOWN_OSM_TRANSITIONS.get(ident) != change}
    if unknown:
        raise ValueError("Riclassificazione OSM non documentata: " + json.dumps(unknown, sort_keys=True))
    expected = {ident for ident, kind in current.items() if kind == "rifugio"}
    seen = set()
    for entry in staged["entities"]:
        ident = entry.get("sourceIds", {}).get("osm")
        if not isinstance(ident, str) or ident in seen:
            raise ValueError(f"ID OSM in staging non valido o duplicato: {ident}")
        if entry.get("quality", {}).get("seoIndexable") is not False or entry["quality"].get("gate") != "G0":
            raise ValueError(f"Rifugio del pilota OSM indicizzabile o senza quality gate: {ident}")
        source = entry.get("sources") or []
        if (len(source) != 1 or source[0].get("licence") != "ODbL-1.0"
                or source[0].get("url") != "https://www.openstreetmap.org/" + ident):
            raise ValueError(f"Provenienza ODbL non valida: {ident}")
        seen.add(ident)
    if (expected != seen or report.get("refuges") != len(expected)
            or report.get("status") != "staging_only" or staged.get("status") != "staging_only"
            or not report.get("snapshotSha256")
            or staged.get("sourceSnapshotSha256") != report["snapshotSha256"]):
        raise ValueError("Lo staging non conserva esattamente i rifugi OSM correnti: " + json.dumps(
            {"missing": sorted(expected - seen), "unexpected": sorted(seen - expected)}, sort_keys=True))
    return {"baselineShelters": len(previous), "currentShelters": len(current),
            "baselineByKind": dict(Counter(previous.values())), "currentByKind": dict(Counter(current.values())),
            "newShelters": sorted(current.keys() - previous.keys()), "documentedOsmTransitions": transitions,
            "stagedRefuges": len(seen), "stagedIndexable": 0}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--current", type=Path, required=True)
    parser.add_argument("--staging", type=Path, required=True)
    args = parser.parse_args()
    evidence = audit(read(args.baseline), read(args.current),
                     read(args.staging / "refuges.json"), read(args.staging / "report.json"))
    print(json.dumps(evidence, ensure_ascii=False, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
