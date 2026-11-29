#!/usr/bin/env python3
"""Attach verifiable OSM Wiki descriptions to *all observed* national tag keys.

Reads taginfo-wiki.db (the official Wiki-derived Taginfo export) OFFLINE.
Does not guess semantics. Records original Wiki title/language/status, and
flags deprecated/obsolete semantics. Preserves all source keys and samples.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
from urllib.parse import quote

from build_osm_tag_dictionary_g0_v1 import audited_key

WIKI_DUMP_URL = "https://taginfo.openstreetmap.org/download/taginfo-wiki.db.bz2"
SCHEMA = "cimabecco.osm-observed-tag-dictionary.wiki-enriched.g0.v1"
FORBIDDEN_STATUS = frozenset({"deprecated", "obsolete", "discardable"})
MAX_DESCRIPTION_LENGTH = 260


def short_description(text: object) -> str | None:
    if not isinstance(text, str):
        return None
    text = " ".join(text.split())
    if not text:
        return None
    return text[:MAX_DESCRIPTION_LENGTH].rstrip()


def digest(path: Path) -> str:
    h = sha256()
    with path.open("rb") as stream:
        while data := stream.read(8 * 1024 * 1024):
            h.update(data)
    return h.hexdigest()


def wiki_description_index(wiki_db: Path) -> dict[tuple[str,str|None], dict[str,dict]]:
    connection = sqlite3.connect(f"file:{wiki_db.resolve()}?mode=ro", uri=True)
    try:
        exists = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='wikipages'"
        ).fetchone()
        if not exists:
            raise ValueError("Unrecognized Taginfo Wiki schema")
        data: dict[tuple[str,str|None],dict[str,dict]] = {}
        for key,value,lang,title,description,status,approval_status in connection.execute("""
          SELECT key,value,lang,title,description,status,approval_status
          FROM wikipages
          WHERE lang IN ('en','it') AND type='page'
            AND key IS NOT NULL AND title IS NOT NULL
            AND description IS NOT NULL AND length(trim(description))>0
        """):
            desc = short_description(description)
            if not desc:
                continue
            wiki_key = (key,value)
            candidate = {
                "description":desc,
                "url":"https://wiki.openstreetmap.org/wiki/"+quote(title,safe=":"),
                "status":status or approval_status or None,
                "language":lang,
            }
            existing = data.setdefault(wiki_key,{})
            # Same key/language may have redirects/duplicates: first page wins.
            existing.setdefault(lang,candidate)
        return data
    finally:
        connection.close()



def merge_parking_key_observations(doc: dict, parking_db: Path) -> None:
    """Union key coverage across BOTH source indices; retain per-dataset counts.

    The same OSM ID can occur in both views, so total frequencies are explicitly
    view-observation sums, not a count of unique nationwide physical features.
    """
    connection = sqlite3.connect(f"file:{parking_db.resolve()}?mode=ro", uri=True)
    try:
        meta = dict(connection.execute("SELECT key,value FROM metadata"))
        if json.loads(meta.get("schema", "null")) != "cimabecco.osm-parking-source.g0.v1":
            raise ValueError("Unexpected parking index schema")
        if json.loads(meta["sourcePbfSha256"]) != doc["sourcePbfSha256"]:
            raise ValueError("Parking index and outdoor source snapshot SHA mismatch")
        kinds = defaultdict(Counter)
        values = defaultdict(Counter)
        truncated = set()
        observations = 0
        parking_objects = 0
        for table in ("parking", "entrances"):
            for kind, tags_json in connection.execute(
                    f"SELECT kind,tags_json FROM {table}"):
                parking_objects += 1
                for key, value in json.loads(tags_json).items():
                    observations += 1
                    kinds[key][kind] += 1
                    sampled = values[key]
                    if value in sampled:
                        sampled[value] += 1
                    elif len(sampled) < 24:
                        sampled[value] = 1
                    else:
                        truncated.add(key)
        original = {entry["key"]:entry for entry in doc["keys"]}
        additions = 0
        for key, by_kind in sorted(kinds.items()):
            count = sum(by_kind.values())
            if key in original:
                entry = original[key]
                entry["frequencyOutdoorIndex"] = entry["frequency"]
                entry["frequencyParkingIndex"] = count
                entry["frequency"] += count
                for kind,n in by_kind.items():
                    entry["objectsByKind"][kind] = entry["objectsByKind"].get(kind,0) + n
            else:
                entry = audited_key(
                    key,Counter({"tracked":count}),by_kind,values[key],key in truncated
                )
                entry["frequencyOutdoorIndex"] = 0
                entry["frequencyParkingIndex"] = count
                entry["observedValues"] = []
                original[key] = entry
                additions += 1
            entry["parkingObservedValues"] = [
                {"value":val,"observedCountInTrackedSample":n}
                for val,n in sorted(values[key].items(),key=lambda x:(-x[1],x[0]))[:16]
            ]
            entry["parkingValueSamplesTruncated"] = key in truncated
        doc["keys"] = [original[key] for key in sorted(original)]
        doc["distinctObservedKeys"] = len(doc["keys"])
        doc["parkingOnlyKeyCount"] = additions
        doc["parkingSourceObjectsIndexed"] = parking_objects
        doc["parkingTagInstances"] = observations
        doc["frequencyCountsAcrossViewsMayOverlap"] = True
        doc["sourceCoverage"] = (
            "ALL observed keys of outdoor national G0 plus parking national G0; "
            "frequencies per source view; not every tag of all OSM Italy"
        )
    finally:
        connection.close()


def enrich(source: Path, wiki_db: Path, out: Path, report_path: Path, parking_db: Path | None = None) -> dict:
    if not all(p.is_file() for p in (source,wiki_db)):
        raise FileNotFoundError("Source tag dictionary and Taginfo wiki DB required")
    if out.exists() or report_path.exists():
        raise FileExistsError("Do not overwrite semantic dictionary")
    doc = json.loads(source.read_text(encoding="utf-8"))
    if doc.get("schema") != "cimabecco.osm-observed-tag-dictionary.g0.v1":
        raise ValueError("Wrong observed-key source schema")
    original_keys = {row.get("key") for row in doc.get("keys",[])}
    if len(original_keys) != doc.get("distinctObservedKeys") or not original_keys:
        raise ValueError("Source dictionary is incomplete or duplicated")
    if parking_db is not None:
        merge_parking_key_observations(doc, parking_db)
    full_observed_keys = {item["key"] for item in doc["keys"]}
    documented = wiki_description_index(wiki_db)
    added_keys = 0
    added_tags = 0
    warnings = 0
    for row in doc["keys"]:
        key = row["key"]
        key_wiki = documented.get((key,None),{})
        if key_wiki:
            row["wikiDocumentation"] = key_wiki
            added_keys += 1
            if row["semanticStatus"] == "unreviewed":
                row["semanticStatus"] = "wiki_documented_not_editorially_reviewed"
            if any((v["status"] or "").lower() in FORBIDDEN_STATUS for v in key_wiki.values()):
                row["wikiStatusWarning"] = True
                warnings += 1
        for item in row.get("observedValues",[]) + row.get("parkingObservedValues",[]):
            value_wiki = documented.get((key,item["value"]),{})
            if value_wiki:
                item["wikiDocumentation"] = value_wiki
                added_tags += 1
    if {row["key"] for row in doc["keys"]} != full_observed_keys or not original_keys.issubset(full_observed_keys):
        raise ValueError("Wiki enrichment altered observed source keys")
    doc["semanticReviewedKeyCount"] = sum(
        row["semanticStatus"] == "wiki_curated" for row in doc["keys"]
    )
    doc["unreviewedKeyCount"] = sum(
        row["semanticStatus"] != "wiki_curated" for row in doc["keys"]
    )
    doc["schema"] = SCHEMA
    doc["wikiSource"] = {
        "source": "Taginfo Wiki data (OSM Wiki Key:/Tag: pages)",
        "downloadUrl": WIKI_DUMP_URL,
        "wikiDumpSha256": digest(wiki_db),
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "licenseNotes": "See OSM Wiki/Taginfo respective source terms and per-page attribution",
        "descriptionPolicy": "Short wiki source excerpts with individual direct URL, never AI-generated",
    }
    doc["wikiDocumentedKeys"] = added_keys
    doc["wikiDocumentedObservedValueSamples"] = added_tags
    doc["wikiDeprecatedOrObsoleteKeyWarnings"] = warnings
    report = {
        "schema":SCHEMA, "sourceSnapshot":doc["sourceSnapshot"],
        "sourcePbfSha256":doc["sourcePbfSha256"],
        "distinctObservedKeys":doc["distinctObservedKeys"],
        "wikiDocumentedKeys":added_keys,
        "wikiDocumentedValueSamples":added_tags,
        "wikiStatusWarnings":warnings,
        "wikiDumpSha256":doc["wikiSource"]["wikiDumpSha256"],
        "parkingOnlyKeyCount":doc.get("parkingOnlyKeyCount",0),
        "parkingSourceObjectsIndexed":doc.get("parkingSourceObjectsIndexed",0),
    }
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dictionary",type=Path,required=True)
    parser.add_argument("--wiki-db",type=Path,required=True)
    parser.add_argument("--parking-db",type=Path)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    args=parser.parse_args()
    print(json.dumps(enrich(args.dictionary,args.wiki_db,args.out,args.report,args.parking_db),
                     ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
