#!/usr/bin/env python3
"""Read-only CAI/Atlas dry run: never writes site data or promotes a route."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlparse

SLUG = re.compile(r"osm-(hiking|ferrata)-([1-9][0-9]*)")
REF = r"[A-Z]{0,4}[0-9]{1,6}(?:[-/.]?[0-9A-Z]{1,6})?"
GENERIC = re.compile(rf"(?:sentiero|percorso|traccia|itinerario)(?:\s+(?:(?:CAI|SAT|REI|n[.°]?)\s*)?{REF})?|{REF}", re.I)
LAND = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ]{2}")
LICENSE = "ODbL 1.0; © Club Alpino Italiano / INFOMONT; © OpenStreetMap contributors"

def read(path):
    with path.open(encoding="utf-8") as file:
        return json.load(file)

def sha(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file,"sha256").hexdigest()

def osm_id(value):
    s = str(value)
    return int(s) if re.fullmatch(r"[1-9][0-9]*",s) else None

def plain(value):
    if isinstance(value,dict):
        value=value.get("it")
    if not isinstance(value,str):
        return None
    if "<" in value or ">" in value or any(ord(c)<32 and c not in "\r\n\t" for c in value):
        return None
    value=" ".join(value.split())
    return value if 0<len(value)<=140 else None

def is_generic(name):
    return not name or bool(GENERIC.fullmatch(name))

def label(value):
    name=plain(value)
    if not name or not LAND.search(name) or is_generic(name):
        return None
    # Keep a known place, but not a bare junction/ref (technical notes live below the title).
    if re.match(r"^(?:bivio|innesto|raccordo|incrocio|quota|intersezione)\b",name,re.I):
        return None
    if len(re.findall(r"\b[A-Z]{2,6}\d{2,5}[A-Z]?\b",name))>1:
        return None
    reduced=re.sub(r"\s*\(?(?:bivio|innesto|incrocio)\s+(?:sent\.?\s*)?[A-Z]{0,3}\d{1,5}[A-Z]?\)?$", "", name, flags=re.I)
    reduced=reduced.rstrip(" -,").strip()
    return reduced if reduced and LAND.search(reduced) else None

def title(properties):
    name=plain(properties.get("name"))
    start,end=label(properties.get("from")),label(properties.get("to"))
    code=plain(properties.get("ref"))
    code=code if code and re.fullmatch(REF,code,re.I) else None
    if name and not is_generic(name) and not re.match(r"SIM_",name,re.I):
        prefixed=re.match(r"^"+REF+r"\s*[-–·:]\s*(.+)$",name,re.I)
        if not prefixed:
            return name,"nome CAI"
        # Preserve a real title imported with a code prefix, not a join of raw endpoint strings.
        clean=prefixed[1].strip()
        if clean and re.match(r"^(?:sentiero|via|cammino|anello|traversata|alta via)\s+\D",clean,re.I):
            return clean,"nome CAI"
    if start and end and start.casefold()!=end.casefold():
        return f"Da {start} a {end}"+(f" · {code}" if code else ""),"estremi CAI"
    if code and bool(start)!=bool(end):
        # A known waypoint is useful; do not make a journey or inferred access out of one label.
        return f"{start or end} · Sentiero {code}","toponimo CAI"
    return None,None

def match_source(route):
    slug=SLUG.fullmatch(route.get("slug",""))
    if not slug:
        raise ValueError(f"Slug OSM non riconosciuto: {route.get('slug')}")
    key=int(slug[2])
    url=urlparse(route.get("sourceUrl",""))
    if url.scheme!="https" or url.hostname not in {"www.openstreetmap.org","openstreetmap.org"} or url.path.rstrip("/")!=f"/relation/{key}":
        raise ValueError(f"Identità OSM non confermata: {route.get('slug')}")
    return key,slug[1]

def main():
    arg=argparse.ArgumentParser(description=__doc__)
    for key in ("atlas","manifest","cai_index","cai_osm_index","region_list","regions","out"):
        arg.add_argument(key,type=Path)
    arg.add_argument("--compact",type=Path,help="Public CSV extracts already reduced to the allowlisted route fields")
    opt=arg.parse_args()
    manifest=read(opt.manifest); lookup=manifest["lookup"]
    expected_files={Path(f).name for tile in manifest["tiles"] for f in tile["files"]}
    local={p.name:p for p in opt.atlas.glob("*.json")}
    if set(local)!=expected_files:
        raise ValueError("Gli shard locali non coincidono con il manifest")
    legacy={}
    for file in sorted(local.values()):
        for r in read(file)["routes"]:
            identifier,kind=match_source(r)
            if identifier in legacy or r["slug"] not in lookup:
                raise ValueError(f"ID duplicato o assente dal manifest: {identifier}")
            legacy[identifier]=(r["slug"],kind,plain(r.get("name")))
    if len(legacy)!=manifest["routeCount"] or len(legacy)!=len(lookup):
        raise ValueError("Conteggio Atlas diverso dal manifest")

    properties=["id","osm_id","name","ref","ref_REI","from","to","cai_scale","osm2cai_status"]
    stable = lambda p: tuple(plain(p.get(k)) if k not in {"id","osm_id","name","osm2cai_status"} else str(p.get(k)) for k in properties if k!="name")
    tag=read(opt.cai_index); cai_ids={osm_id(k) for k in tag}; caib=read(opt.cai_osm_index)
    cai_box={osm_id(k) for k in caib}; reg=read(opt.region_list)
    if None in cai_ids|cai_box:
        raise ValueError("Indice CAI non numerico")
    grouped=defaultdict(list); by_region=[]; unique_internal=set(); raw=0; invalid_geometry=0; file_digests={}
    for region_id in sorted(reg,key=int):
        path=opt.regions/f"{region_id}.geojson"
        if not path.exists() or path.stat().st_size==0:
            continue
        data=read(path)
        if data.get("type")!="FeatureCollection" or not isinstance(data.get("features"),list):
            raise ValueError(f"GeoJSON non valido: {path.name}")
        raw+=len(data["features"])
        size_stats=Counter()
        for f in data["features"]:
            p=f.get("properties") or {}; ik=osm_id(p.get("id")); primary=osm_id(p.get("relation_id")); secondary=osm_id(p.get("osm_id"))
            if primary is not None and secondary is not None and primary!=secondary:
                size_stats["conflicting_relation_ids"]+=1
                continue
            ok=primary or secondary
            geometry=(f.get("geometry") or {})
            if ik:
                unique_internal.add(ik)
            if not ok or not ik:
                size_stats["missing_identity"]+=1
                continue
            if geometry.get("type") not in {"LineString","MultiLineString"} or not geometry.get("coordinates"):
                invalid_geometry+=1;size_stats["missing_geometry"]+=1
                continue
            size_stats["with_identity_and_geometry"]+=1
            keep={k:p.get(k) for k in properties}
            keep["osm_id"]=ok
            grouped[ok].append((keep,region_id))
        header=opt.regions/f"{region_id}.headers"
        raw_headers=header.read_text(errors="replace") if header.exists() else ""
        label=re.search(r"regione_complete_(.*?)\.geojson",raw_headers)
        file_digests[region_id]=sha(path)
        by_region.append({"id":region_id,"name":label[1] if label else None,"rows":len(data["features"]),**size_stats})

    compact_counts={}
    if opt.compact:
        for region_id in sorted(reg,key=int):
            if region_id in file_digests:
                continue
            path=opt.compact/f"{region_id}.json"
            if not path.exists() or path.stat().st_size==0:
                continue
            rows=read(path); compact_counts[region_id]=len(rows)
            for row in rows:
                url1=urlparse(row.get("osm",""));url2=urlparse(row.get("osm2cai",""))
                u1=re.fullmatch(r"/relation/([1-9][0-9]*)/?",url1.path)
                u2=re.fullmatch(r"/resources/hiking-routes/([1-9][0-9]*)/?",url2.path)
                if (url1.scheme,url2.scheme)!=("https","https") or url1.hostname not in {"openstreetmap.org","www.openstreetmap.org"} or not u1 or url2.hostname!="osm2cai.cai.it" or not u2:
                    continue
                oid,cid=int(u1[1]),int(u2[1]);status=osm_id(row.get("sda"))
                if status not in {1,2,3,4}:
                    continue
                unique_internal.add(cid)
                grouped[oid].append(({"id":cid,"osm_id":oid,"name":None,"ref":row.get("ref"),
                    "ref_REI":row.get("codice rei"),"from":row.get("from"),"to":row.get("to"),
                    "cai_scale":row.get("difficoltà"),"osm2cai_status":status},region_id))
    counters=Counter()
    suggestions=[]
    for oid, copies in sorted(grouped.items()):
        counters["regional_unique_osm"]+=1
        if len(copies)>1:
            counters["cross_region_osm"]+=1
        names={n for p,_ in copies if (n:=plain(p.get("name")))}
        if len({stable(p) for p,_ in copies})!=1 or len(names)>1:
            counters["conflicting_cai_metadata"]+=1
            continue
        p=next((p for p,_ in copies if plain(p.get("name"))),copies[0][0]); current=legacy.get(oid); status=p.get("osm2cai_status")
        counters[f"sda_{status}"]+=1
        if current is None:
            counters["new_candidates_not_in_atlas"]+=1
            continue
        counters["regional_exact_matches"]+=1
        slug,kind,old=current
        if kind!="hiking":
            counters["classification_conflict_atlas_ferrata"]+=1
            continue
        proposed,why=title(p)
        if not is_generic(old):
            counters["current_title_protected"]+=1
            continue
        if status!=4:
            counters["title_pending_cai_validation"]+=1
            continue
        if not proposed or not plain(proposed) or proposed.casefold()==(old or "").casefold():
            counters["title_no_better_source"]+=1
            continue
        suggestions.append({"osmId":oid,"caiId":p["id"],"rei":plain(p.get("ref_REI")),"slug":slug,
                            "previous":old,"proposed":proposed,"reason":why,"sda":status,
                            "source":f"https://osm2cai.cai.it/api/v2/hiking-route-osm/{oid}"})
    stats={
        "manifest_sha256":sha(opt.manifest),"atlas_generated":manifest["generatedAt"],"atlas_count":len(legacy),
        "atlas_shards":len(local),"cai_internal_index":len(cai_ids),"cai_bbox_osm":len(cai_box),
        "atlas_cai_bbox_match":len(legacy.keys()&cai_box),"atlas_no_bbox_match":len(legacy.keys()-cai_box),
        "cai_bbox_no_atlas_match":len(cai_box-legacy.keys()),"regions_downloaded":len(by_region),
        "regions_expected":len(reg),"missing_region_ids":sorted(set(reg)-file_digests.keys(),key=int),
        "csv_only_regions":len(compact_counts), "csv_only_rows":sum(compact_counts.values()),
        "regions_without_either_payload":sorted(set(reg)-file_digests.keys()-compact_counts.keys(),key=int),
        "regional_rows_with_duplicates":raw,"regional_unique_internal_ids":len(unique_internal),
        "regional_internal_ids_not_in_index":len(unique_internal-cai_ids),
        "cai_internal_ids_uncovered":len(cai_ids-unique_internal),"invalid_or_missing_geometry_rows":invalid_geometry,
        "title_suggestions":len(suggestions),**counters
    }
    result={"schema":"atlas.osm2cai.crosswalk.audit.v1","published":False,"licence":LICENSE,
            "stats":stats,"regions":by_region,"regional_sha256":file_digests,"csv_only_counts":compact_counts,"titleSuggestions":suggestions,
            "atlasCaiMatches":[{"osmId":n,"slug":legacy[n][0],"caiUpdated":caib[str(n)]}
                               for n in sorted(legacy.keys()&cai_box)],
            "caiWithoutAtlasIds":sorted(cai_box-legacy.keys())}
    opt.out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(stats,ensure_ascii=False,indent=2))

if __name__=="__main__":
    main()
