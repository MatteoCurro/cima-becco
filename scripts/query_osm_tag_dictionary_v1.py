#!/usr/bin/env python3
"""Search source-backed OSM key meanings, then look up raw objects by exact tag.

No LLM inference, no generated aliases, no duplicate physical-entity claims.
Input is the Wiki-enriched observed-key JSON (decompress .zst first).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sqlite3


def load_dictionary(path: Path) -> dict:
    doc = json.loads(path.read_text(encoding="utf-8"))
    if doc.get("schema") not in {
        "cimabecco.osm-observed-tag-dictionary.g0.v1",
        "cimabecco.osm-observed-tag-dictionary.wiki-enriched.g0.v1",
    } or not isinstance(doc.get("keys"), list):
        raise ValueError("Unknown observed-tag dictionary schema")
    if len(doc["keys"]) != doc.get("distinctObservedKeys"):
        raise ValueError("Observed dictionary key count mismatch")
    if len({item["key"] for item in doc["keys"]}) != len(doc["keys"]):
        raise ValueError("Duplicate keys in dictionary")
    return doc


def dictionary_search(doc: dict, term: str, limit: int = 25) -> list[dict]:
    if not isinstance(term, str) or not term.strip():
        raise ValueError("Search term required")
    if not 1 <= limit <= 100:
        raise ValueError("Limit out of range")
    search = term.casefold().strip()
    ranked = []
    for row in doc["keys"]:
        meaning = row.get("meaning") or ""
        wikis = row.get("wikiDocumentation") or {}
        wiki_it = (wikis.get("it") or {}).get("description") or ""
        wiki_en = (wikis.get("en") or {}).get("description") or ""
        key = row["key"]
        score = (
            0 if key.casefold() == search else
            1 if key.casefold().startswith(search) else
            2 if search in key.casefold() else
            3 if search in (row.get("labelIt") or "").casefold() else
            4 if search in (meaning+" "+wiki_it+" "+wiki_en).casefold() else
            99
        )
        if score < 99:
            ranked.append((score,-row.get("frequency",0),key,row))
    ranked.sort(key=lambda item:item[:3])
    return [r[3] for r in ranked[:limit]]


def dictionary_key(doc: dict, key: str) -> dict | None:
    return next((r for r in doc["keys"] if r["key"] == key),None)


def exact_tag_records(index: Path, key: str, value: str,
                      limit: int = 20,
                      bbox: tuple[float,float,float,float] | None = None) -> list[dict]:
    """Source objects for an EXACT key/value. Bbox=(west,south,east,north).
    Neither proximity nor a key match proves an Atlas entity identity.
    """
    if not key or not isinstance(value,str) or not 1 <= limit <= 100:
        raise ValueError("Missing key/value or invalid limit")
    if bbox and (len(bbox) != 4 or bbox[0] >= bbox[2] or bbox[1] >= bbox[3]
                 or any(not -180 <= x <= 180 for x in (bbox[0],bbox[2]))
                 or any(not -90 <= y <= 90 for y in (bbox[1],bbox[3]))):
        raise ValueError("Invalid bbox (west,south,east,north)")
    connection=sqlite3.connect(f"file:{index.resolve()}?mode=ro",uri=True)
    try:
        meta=dict(connection.execute("SELECT key,value FROM metadata"))
        if json.loads(meta.get("schema","null")) != "cimabecco.osm-national-source-index.g0.v1":
            raise ValueError("Wrong OSM source index")
        if bbox:
            sql="""SELECT o.kind,o.osm_id,o.name,t.value
              FROM object_rtree r JOIN objects o ON o.rowid=r.id
              JOIN json_each(o.tags_json) t
              WHERE r.maxlon>=? AND r.minlon<=?
                AND r.maxlat>=? AND r.minlat<=?
                AND t.key=? AND t.value=?
              ORDER BY o.kind,o.osm_id LIMIT ?"""
            params=(bbox[0],bbox[2],bbox[1],bbox[3],key,value,limit)
        else:
            sql="""SELECT o.kind,o.osm_id,o.name,t.value
              FROM objects o JOIN json_each(o.tags_json) t
              WHERE t.key=? AND t.value=?
              ORDER BY o.kind,o.osm_id LIMIT ?"""
            params=(key,value,limit)
        return [
            {"sourceId":f"osm:{kind}:{ident}",
             "sourceUrl":f"https://www.openstreetmap.org/{kind}/{ident}",
             "kind":kind,"osmId":ident,"name":name,"key":key,"value":tag_value}
            for kind,ident,name,tag_value in connection.execute(sql,params)
        ]
    finally:
        connection.close()


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dictionary",type=Path,required=True)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--search",help="Free text search over real Wiki descriptions")
    group.add_argument("--key",help="Exact observed key description")
    group.add_argument("--tag",help="Exact key=value query in source index")
    parser.add_argument("--index",type=Path,help="Source SQLite needed only with --tag")
    parser.add_argument("--bbox",nargs=4,type=float,metavar=("W","S","E","N"))
    parser.add_argument("--limit",type=int,default=20)
    args=parser.parse_args()
    doc=load_dictionary(args.dictionary)
    if args.search is not None:
        result=dictionary_search(doc,args.search,args.limit)
    elif args.key is not None:
        result=dictionary_key(doc,args.key)
        if result is None: parser.error("Key not present in the observed source snapshot")
    else:
        if not args.index: parser.error("--tag requires --index")
        if "=" not in args.tag: parser.error("--tag must be key=value")
        key,value=args.tag.split("=",1)
        if dictionary_key(doc,key) is None:
            parser.error("Unknown key, look up real source keys first with --search")
        result={
            "sourceSnapshot":doc.get("sourceSnapshot"),
            "query":{"key":key,"value":value,"bbox":args.bbox},
            "matches":exact_tag_records(
                args.index,key,value,args.limit,tuple(args.bbox) if args.bbox else None
            ),
            "sourceOnly":True,"entityIdentityVerified":False,
        }
    print(json.dumps(result,ensure_ascii=False,indent=2))


if __name__=="__main__":
    main()
