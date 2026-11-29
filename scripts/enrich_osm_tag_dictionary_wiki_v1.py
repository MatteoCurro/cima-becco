#!/usr/bin/env python3
"""Attach verifiable OSM Wiki descriptions to *all observed* national tag keys.

Reads taginfo-wiki.db (the official Wiki-derived Taginfo export) OFFLINE.
Does not guess semantics. Records original Wiki title/language/status, and
flags deprecated/obsolete semantics. Preserves all source keys and samples.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
from urllib.parse import quote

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


def enrich(source: Path, wiki_db: Path, out: Path, report_path: Path) -> dict:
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
        for item in row.get("observedValues",[]):
            value_wiki = documented.get((key,item["value"]),{})
            if value_wiki:
                item["wikiDocumentation"] = value_wiki
                added_tags += 1
    if {row["key"] for row in doc["keys"]} != original_keys:
        raise ValueError("Wiki enrichment altered observed source keys")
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
    }
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dictionary",type=Path,required=True)
    parser.add_argument("--wiki-db",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    args=parser.parse_args()
    print(json.dumps(enrich(args.dictionary,args.wiki_db,args.out,args.report),
                     ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
