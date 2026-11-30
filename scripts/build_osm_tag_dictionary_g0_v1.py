#!/usr/bin/env python3
"""Exhaustive *observed key* dictionary for CimaBecco's national G0 OSM SQLite.

The tag universe is open-ended, so every observed key is counted and linked to
OSM Wiki/Taginfo, but only vetted keys get semantic descriptions. Raw original
values remain queryable in objects.tags_json: high-cardinality values are NOT
materialized into a huge/unsafe name/address dictionary.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import sqlite3
from urllib.parse import quote

SCHEMA = "cimabecco.osm-observed-tag-dictionary.g0.v1"
MAX_TRACKED_VALUES = 120
MAX_PUBLIC_VALUES = 16
HIGH_CARDINALITY = re.compile(
    r"(?:^|:)(?:name|description|note|fixme|source|website|url|email|phone|"
    r"street|housenumber|ref|operator|wikipedia|wikidata|destination|"
    r"contact|ele|height|length|capacity)(?::|$)", re.I,
)
# Manual semantic registry sourced from OSM Wiki. Links may exist for other
# keys, but those remain 'unreviewed', not inferred by an LLM.
CURATED = {
    "amenity": ("Servizi e attrezzature", "Feature category (e.g. parking); needs a specific value."),
    "highway": ("Tipologia infrastruttura viaria", "Physical way/network classification; not automatically a CAI trail."),
    "parking": ("Tipo di sosta", "Parking configuration: surface, multi-storey, underground, street_side, etc."),
    "access": ("Regime di accesso dichiarato", "Restrictions on access; absent does not mean permitted."),
    "motor_vehicle": ("Accesso veicoli a motore", "Motor vehicle access designation/restriction."),
    "vehicle": ("Accesso veicoli", "Vehicle access designation/restriction."),
    "motorcar": ("Accesso automobili", "Motor car access designation/restriction."),
    "fee": ("Pagamento dichiarato", "Whether a fee is reported; no live pricing and no inference if absent."),
    "capacity": ("Capienza dichiarata", "Reported total capacity, not current free spaces."),
    "capacity:disabled": ("Posti riservati disabilità", "Tagged spaces reserved for disabled parking."),
    "opening_hours": ("Orari dichiarati", "Reported opening hours, not real-time open status."),
    "maxstay": ("Sosta massima dichiarata", "Reported maximum stay."),
    "park_ride": ("Parcheggio di interscambio", "Reported park-and-ride role."),
    "operator": ("Operatore dichiarato", "Reported managing operator; not necessarily owner."),
    "surface": ("Fondo", "Reported surface material."),
    "covered": ("Copertura", "Whether the facility is reported covered."),
    "amenity:car_wash": ("Servizio lavaggio auto", "Additional amenity tag; not proof of parking."),
    "route": ("Tipologia relazione itinerario", "Relation route type; not a verified traversable route."),
    "type": ("Tipo relazione", "OSM relation type."),
    "name": ("Denominazione", "Source name; not an identity crosswalk."),
    "name:it": ("Denominazione italiana", "Italian-language name, if tagged."),
    "ref": ("Codice/segnavia dichiarato", "Reference identifier; not necessarily an official CAI number."),
    "sac_scale": ("Scala escursionistica SAC", "Original SAC hiking difficulty, separate from CAI grade."),
    "via_ferrata_scale": ("Scala via ferrata OSM", "Original via ferrata scale; not equipment safety."),
    "via_ferrata": ("Tag via ferrata", "Explicit ferrata property; interpret with way/route source type."),
    "sport": ("Disciplina sportiva", "Sport classification; sport=climbing alone does not prove an outdoor crag."),
    "climbing": ("Entità di arrampicata", "Specific climbing object type: crag, area, route, etc."),
    "natural": ("Elemento naturale", "Natural feature: cliff is not necessarily climbable."),
    "tourism": ("Tipologia turistica", "Tourism facility and feature classification."),
    "trail_visibility": ("Visibilità traccia riportata", "Tagged trail visibility; not navigational validation."),
    "osmc:symbol": ("Segnavia OSMC", "Original OSMC trail-marking symbol code."),
    "foot": ("Accesso pedonale", "Pedestrian access restriction or designation."),
    "bicycle": ("Accesso biciclette", "Bicycle access designation/restriction."),
    "wikidata": ("Identificativo Wikidata", "External entity identifier; validate subject before linking."),
    "wikipedia": ("Voce Wikipedia", "Linked encyclopedic article, not reusable image license."),
    "source": ("Fonte dichiarata nel mapping", "Mapper-provided source; no independent verification."),
    "website": ("Sito web", "Original source URL; do not treat as an official site without evidence."),
    "ele": ("Quota dichiarata", "Elevation tag, units/context must be validated."),
    "layer": ("Livello cartografico", "Layering for over/under passes; not a literal altitude."),
    "bridge": ("Ponte", "Whether the mapped feature is a bridge."),
    "tunnel": ("Galleria", "Whether the mapped feature is a tunnel."),
    "wheelchair": ("Accessibilità sedia a ruote", "Reported wheelchair accessibility, not independently certified."),
}


def doc_links(key: str) -> dict[str, str]:
    return {
        "osmWiki": "https://wiki.openstreetmap.org/wiki/Key:" + quote(key, safe=":"),
        "taginfo": "https://taginfo.openstreetmap.org/keys/" + quote(key, safe=":"),
    }


def audited_key(key: str, counts: Counter, kind_counts: Counter,
                values: Counter, truncated: bool) -> dict:
    curated = CURATED.get(key)
    observations = sum(kind_counts.values())
    if observations != sum(counts.values()):
        raise ValueError("Inconsistent observed value counts")
    return {
        "key": key,
        "frequency": observations,
        "objectsByKind": dict(sorted(kind_counts.items())),
        "semanticStatus": "wiki_curated" if curated else "unreviewed",
        "labelIt": curated[0] if curated else None,
        "meaning": curated[1] if curated else None,
        "references": doc_links(key),
        "valueInventoryTruncated": truncated,
        "valueSamplePolicy": "high_cardinality_sample" if HIGH_CARDINALITY.search(key)
                             else "bounded_observed_values",
        "observedValues": [
            {"value": val, "observedCountInTrackedSample": cnt}
            for val, cnt in sorted(values.items(), key=lambda p: (-p[1], p[0]))[
                :MAX_PUBLIC_VALUES
            ]
        ],
        "rawValuesAvailableIn": "objects.tags_json",
    }


def generate(index: Path, destination: Path, report_path: Path) -> dict:
    if not index.is_file():
        raise FileNotFoundError("Missing national SQLite source index")
    if destination.exists() or report_path.exists():
        raise FileExistsError("Do not overwrite dictionary outputs")
    conn = sqlite3.connect(f"file:{index.resolve()}?mode=ro", uri=True)
    try:
        meta = dict(conn.execute("SELECT key,value FROM metadata"))
        if json.loads(meta.get("schema", "null")) != "cimabecco.osm-national-source-index.g0.v1":
            raise ValueError("Unexpected OSM source index schema")
        snapshot = json.loads(meta["sourceSnapshot"])
        checksum = json.loads(meta["sourcePbfSha256"])
        keys = Counter()
        by_kind = defaultdict(Counter)
        by_value = defaultdict(Counter)
        overflow = set()
        rows = 0
        tag_instances = 0
        for kind, tags_json in conn.execute("SELECT kind,tags_json FROM objects"):
            rows += 1
            tags = json.loads(tags_json)
            if not isinstance(tags, dict):
                raise ValueError("Malformed tags_json in source index")
            for key, val in tags.items():
                if not isinstance(key, str) or not isinstance(val, str):
                    raise ValueError("Non-string key or value in source index")
                tag_instances += 1
                keys[key] += 1
                by_kind[key][kind] += 1
                values = by_value[key]
                limit = 12 if HIGH_CARDINALITY.search(key) else MAX_TRACKED_VALUES
                if val in values:
                    values[val] += 1
                elif len(values) < limit:
                    values[val] = 1
                else:
                    overflow.add(key)
        if rows == 0 or not keys or sum(keys.values()) != tag_instances:
            raise ValueError("No observed tags or invalid cardinalities")
        records = [
            audited_key(key, Counter({"tracked": sum(by_kind[key].values())}),
                        by_kind[key], by_value[key], key in overflow)
            for key in sorted(keys)
        ]
        result = {
            "schema": SCHEMA,
            "sourceSnapshot": snapshot,
            "sourcePbfSha256": checksum,
            "indexedSourceObjects": rows,
            "tagInstances": tag_instances,
            "distinctObservedKeys": len(records),
            "semanticReviewedKeyCount": sum(r["semanticStatus"] == "wiki_curated" for r in records),
            "unreviewedKeyCount": sum(r["semanticStatus"] == "unreviewed" for r in records),
            "sourceCoverage": "ALL observed keys of the CimaBecco national outdoor G0 index, NOT every tag of OSM Italy",
            "license": "ODbL-1.0",
            "attribution": "© OpenStreetMap contributors; source Geofabrik",
            "values": "Bounded samples only; all raw values preserved in SQLite objects.tags_json",
            "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
            "keys": records,
        }
        report = {
            key: value for key, value in result.items() if key != "keys"
        }
        report["truncatedValueKeys"] = sum(r["valueInventoryTruncated"] for r in records)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n",
                               encoding="utf-8")
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n",
                               encoding="utf-8")
        return report
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(generate(args.index, args.out, args.report), indent=2,
                     ensure_ascii=False))


if __name__ == "__main__":
    main()
