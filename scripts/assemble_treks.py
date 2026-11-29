#!/usr/bin/env python3
"""Trekking atlas from editorially verified source registry + existing OSM tiles.

NO new scraping/Overpass. Source stage tables stay distinct from OSM relation
candidates. A named route is never silently equated with a SAT stage, and
any unavailable source geometry/physical junction remains UNKNOWN.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import unicodedata

DATA=Path(__file__).resolve().parents[1]/"public"/"data"
ROOT=Path(__file__).resolve().parents[1]
MANIFEST=DATA/"routes-manifest.json"
OUT=DATA/"trekking-projects.json"
REGISTRY=ROOT/"scripts/trekking_source_registry_v1.json"
STAGES=ROOT/"scripts/trekking_stage_sources_v1.json"
EDITORIAL_PROJECTS=ROOT/"scripts/trekking_project_editorial_it_v1.json"
EDITORIAL_STAGES=ROOT/"scripts/trekking_stage_editorial_it_v1.json"
ACCOMMODATIONS=ROOT/"scripts/trekking_accommodations_v1.json"
ALPINE_PLACES=DATA/"alpine-places.json"
OFFICIAL_HARVEST=DATA/"atlas"/"official-trek-stage-harvest-v1.json"
SLUG=re.compile(r"^[a-z][a-z0-9-]{2,80}$")
ROUTE_SLUG=re.compile(r"^osm-(?:hiking|ferrata)-[1-9][0-9]*$")
GATE="G1_source_registry__G0_OSM_candidates"


def stage_number(route):
    """OSM labels only; not evidence of a stage in an official guide."""
    name=(route.get("name") or "")+" "+(route.get("trailRef") or "")
    m=re.search(r"\b(?:tappa|stage|etapa|giorno|day)\s*(?:n\.?\s*)?(\d{1,3})\b",name,re.I)
    number=int(m.group(1)) if m else 0
    return number if 1<=number<=100 else None


def _center(route):
    coordinates=route.get("coordinates") or []
    if not coordinates:
        return None
    coords=[p[:2] for p in coordinates if isinstance(p,list) and len(p)>=2
            and all(type(n) in (float,int) and math.isfinite(n) for n in p[:2])]
    if len(coords)!=len(coordinates):
        return None
    return ((min(p[1] for p in coords)+max(p[1] for p in coords))/2,
            (min(p[0] for p in coords)+max(p[0] for p in coords))/2)


def _in_bounds(route, bounds):
    if not bounds:
        return True
    center=_center(route)
    return bool(center and bounds[0]<=center[0]<=bounds[2]
                and bounds[1]<=center[1]<=bounds[3])


def _validate_registry(doc):
    if doc.get("schemaVersion")!="1.0" or not isinstance(doc.get("trails"),list):
        raise ValueError("No source trekking registry")
    seen=set()
    for t in doc["trails"]:
        slug=t.get("slug")
        if not isinstance(slug,str) or not SLUG.fullmatch(slug) or slug in seen:
            raise ValueError("Missing or duplicate trekking slug")
        seen.add(slug)
        source=t.get("source") or {}
        if (not isinstance(t.get("title"),str) or
            not source.get("url","").startswith("https://") or
            not source.get("provider") or not source.get("checkedOn")):
            raise ValueError("Trekking source identity/provenance missing: "+slug)
        match=t.get("match")
        if match:
            compiled=re.compile(match["pattern"],re.I)
            if not compiled.pattern or not isinstance(match.get("bounds",[]),list):
                raise ValueError("Untrusted trek matching rule")
        metrics=t.get("metrics") or {}
        for key,value in metrics.items():
            if key.startswith("published") and key not in ("publishedStart","publishedEnd"):
                if type(value) not in (int,float) or value<=0:
                    raise ValueError("Unverified numeric metric: "+slug+"."+key)
    return doc["trails"]


def _validate_stages(doc, valid_slugs):
    if doc.get("schemaVersion")!="1.0" or not isinstance(doc.get("projects"),dict):
        raise ValueError("Bad official stage source dataset")
    if set(doc["projects"]) - set(valid_slugs):
        raise ValueError("Stage sources refer to missing trekking project")
    for slug,entry in doc["projects"].items():
        ids=set()
        for key,kind in (("mainStages","source_published_stage"),("variants","documented_variant")):
            for row in entry.get(key,[]):
                sid=row.get("sourceStageId")
                if not sid or sid in ids or row.get("type")!=kind or not row.get("sourceUrl","").startswith("https://"):
                    raise ValueError("Duplicate or unknown source stage "+slug)
                ids.add(sid)
                if type(row.get("number")) is not int or row["number"]<1:
                    raise ValueError("Stage number missing: "+slug)
                if row.get("routeSlugs"):
                    raise ValueError("Source stage may not claim OSM geometric identity")
                if row.get("reportedGainM") is not None and row["reportedGainM"]<0:
                    raise ValueError("Invalid stage gain")
        for key in ("mainStages","variants"):
            # Preserve stage numbers even when multiple documented variants
            # of the same numbered stage are published.
            entry.setdefault(key,[])
    return doc["projects"]


def _editorial_project_index(doc, expected):
    if doc.get("schemaVersion") != "1.0":
        raise ValueError("Trekking project editorial schema mismatch")
    records=doc.get("projects",{})
    if set(records) != set(expected):
        raise ValueError("Missing or extra trekking mother-page narratives")
    for slug, row in records.items():
        if not (isinstance(row.get("overview"),str)
                and len(row["overview"])>=240
                and isinstance(row.get("planning"),str)
                and len(row["planning"])>=180):
            raise ValueError("Trekking needs authored, distinct planning text: "+slug)
    return records


def _stage_slug(item):
    """Stable independent permalink, based on source ID rather than route ID."""
    source=item["sourceStageId"]
    if item["type"] == "documented_variant":
        suffix=source.partition("variante ")[2]
        base=source.partition(" variante")[0].lower().replace(" ","-")
        return ("variante-"+base+"-"+
                re.sub(r"[^a-z0-9]+","-",suffix.lower().replace("à","a")).strip("-"))
    return "tappa-"+re.sub(r"[^a-z0-9]+","-",source.lower()).strip("-")


def _linked_place_path(place):
    # Mirrors src/lib/placePermalinks.js: no approximate or coordinate links.
    name=unicodedata.normalize("NFKD",place["name"])
    name="".join(ch for ch in name if not unicodedata.combining(ch))
    name=re.sub(r"[^a-z0-9]+","-",name.lower()).strip("-")[:73].rstrip("-")
    old_slug=place["slug"]
    cai=str((place.get("sourceIds") or {}).get("cai") or "")
    token="cai-"+cai if cai.isdecimal() else old_slug
    if not re.fullmatch(r"(?:osm-[nwr]-\d+|cai-\d+)",token):
        raise ValueError("Not a stable refuge permalink")
    path="rifugi" if place["kind"]=="rifugio" else "bivacchi"
    return "/"+path+"/"+name+"-"+token+"/"


def _normalize_accommodations(dataset, valid_projects, stage_ids, places):
    if dataset.get("schemaVersion")!="1.0":
        raise ValueError("Invalid trek lodging source registry")
    declared=dataset.get("stages",{})
    projects=dataset.get("projects",{})
    if set(declared)!=set(stage_ids):
        raise ValueError("Every source-published stage must carry an accommodation decision")
    if set(projects)-set(valid_projects):
        raise ValueError("Accommodation for a trek not in the registry")
    by_slug={item["slug"]:item for item in places.get("places",[])}
    validated={}
    for slug,rows in [*(("stage:"+sid,v) for sid,v in declared.items()),
                      *(("project:"+slug,v) for slug,v in projects.items())]:
        if not isinstance(rows,list):
            raise ValueError("Accommodation needs a source list: "+slug)
        normalized=[]
        for row in rows:
            if (not isinstance(row.get("name"),str) or not row["name"].strip()
                or not row.get("sourceUrl","").startswith("https://")
                or row.get("sourceRelation")!="explicitly_named_in_stage_or_official_trek"
                or row.get("role") not in ("stage_start","stage_end","stage_end_area",
                                           "route_side_alternative","source_named_accommodation",
                                           "emergency_shelter_only")
                or row.get("kind") not in ("rifugio","bivacco","localita_ricettiva",
                                           "struttura_ricettiva")):
                raise ValueError("Lodging lacks source provenance or semantic role: "+slug)
            entity=row.get("matchedPlaceSlug")
            hit=None
            if entity:
                hit=by_slug.get(entity)
                if not hit or hit["kind"]!=row["kind"]:
                    raise ValueError("Unresolved or wrong-kind canonical refuge link: "+entity)
            normalized.append({
                **row,
                "verifiedAtlasPlaceLink":_linked_place_path(hit) if hit else None,
                "atlasEntityMatchMethod":"manual_source_name_reconciled" if hit else None,
                "isLiveAvailabilityConfirmed":False,
                "overnightSuitabilityVerified":False,
            })
        validated[slug]=normalized
    return validated


def _enrich_source_stages(slug, stages, variant_rows, editorial, accommodations):
    docs=[]
    variants=[]
    seen=set()
    for row in [*stages,*variant_rows]:
        sid=row["sourceStageId"]
        item=editorial.get(sid)
        if not (item and isinstance(item.get("description"),str)
                and len(item["description"])>=280
                and isinstance(item.get("planning"),str)
                and len(item["planning"])>=130
                and isinstance(item.get("passages"),list)
                and len(item["passages"])>=2):
            raise ValueError("Incomplete source-anchored stage narrative: "+sid)
        generated={**row,"accommodations":accommodations["stage:"+sid],
                   "slug":_stage_slug(row),
                   "trekSlug":slug,
                   "title":("Variante "+row["variantLabel"]+" — tappa "+str(row["number"])
                            if row["type"]=="documented_variant"
                            else "Tappa "+str(row["number"])+" — "+row["from"]+" – "+row["to"]),
                   "editorial":{
                       "description":item["description"],
                       "planning":item["planning"],
                       "passages":item["passages"],
                       "sourceDiscrepancy":item.get("sourceDiscrepancy"),
                       "authoredLanguage":"it",
                       "basedOnPublishedSourcePage":row["sourceUrl"],
                       "notLiveTrailCondition":True,
                   },
                   "quality":{
                       "stageIdentitySourceDocumented":True,
                       "isAlgorithmicallyProposed":False,
                       "originalOSMRouteIdentified":False,
                       "sourceStageGraphJoinVerified":False,
                       "openingAndSafetyCurrent":False,
                       "indexableIndependentEditorial":True,
                   }}
        if generated["slug"] in seen:
            raise ValueError("Duplicate trekking stage permalink")
        seen.add(generated["slug"])
        if row["type"]=="documented_variant":
            generated["mainStageSlug"] = _stage_slug(
                next(x for x in stages if x["number"]==row["number"]))
            variants.append(generated)
        else:
            docs.append(generated)
    for idx, row in enumerate(docs):
        row["previousStageSlug"]=docs[idx-1]["slug"] if idx else None
        row["nextStageSlug"]=docs[idx+1]["slug"] if idx+1<len(docs) else None
        row["stageOrdinalInSourceScope"]=idx+1
        row["hasSourceNameContinuityReview"]=bool(
            idx and docs[idx-1].get("to") != row.get("from"))
    for row in variants:
        row["previousStageSlug"]=None
        row["nextStageSlug"]=None
    return docs,variants


def build(routes, registry, stage_sources, editorial_projects=None,
          editorial_stages=None, accommodation_data=None, alpine_places=None):
    trails=_validate_registry(registry)
    stages=_validate_stages(stage_sources,[t["slug"] for t in trails])
    if editorial_projects is None:
        editorial_projects=json.loads(EDITORIAL_PROJECTS.read_text(encoding="utf-8"))
    if editorial_stages is None:
        editorial_stages=json.loads(EDITORIAL_STAGES.read_text(encoding="utf-8"))
    parent_editorial=_editorial_project_index(editorial_projects,[t["slug"] for t in trails])
    if accommodation_data is None:
        accommodation_data=json.loads(ACCOMMODATIONS.read_text(encoding="utf-8"))
    if alpine_places is None:
        alpine_places=json.loads(ALPINE_PLACES.read_text(encoding="utf-8"))
    if editorial_stages.get("schemaVersion") != "1.0":
        raise ValueError("Trekking stage editorial schema mismatch")
    stage_editorial=editorial_stages["stageEditorialBySourceId"]
    expected_stage_ids={
        row["sourceStageId"] for obj in stages.values()
        for row in obj["mainStages"]+obj["variants"]
    }
    if set(stage_editorial) != expected_stage_ids:
        raise ValueError("Trekking stage editorial records missing or unexpected")
    accommodations=_normalize_accommodations(
        accommodation_data,[t["slug"] for t in trails],expected_stage_ids,
        alpine_places)
    compiled={}
    for t in trails:
        match=t.get("match")
        if match:
            compiled[t["slug"]]=(re.compile(match["pattern"],re.I),match.get("bounds"))
    matches={t["slug"]:{} for t in trails}
    for route in routes:
        if route.get("activity")!="hike":
            continue
        slug=route.get("slug")
        if not isinstance(slug,str) or not ROUTE_SLUG.fullmatch(slug):
            continue
        name=" ".join(str(route.get(key) or "") for key in ("name","trailRef"))
        for project,(rx,bounds) in compiled.items():
            if rx.search(name) and _in_bounds(route,bounds):
                matches[project][slug]=route
    projects=[]
    for t in trails:
        slug=t["slug"]
        rows=matches[slug]
        named={}
        for route in rows.values():
            number=stage_number(route)
            if number:
                named.setdefault(number,[]).append(route["slug"])
        ordered_stages=stages.get(slug,{}).get("mainStages",[])
        ordered_variants=stages.get(slug,{}).get("variants",[])
        ordered_stages,ordered_variants=_enrich_source_stages(
            slug,ordered_stages,ordered_variants,stage_editorial,accommodations)
        parent=parent_editorial[slug]
        project={
            "slug":slug,"title":t["title"],
            "slogan":t.get("slogan") or "UN CAMMINO, MOLTE STORIE.",
            "description":parent["overview"],
            "editorial":{"overview":parent["overview"],
                         "planning":parent["planning"],
                         "authoredLanguage":"it",
                         "sourceBasis":t["source"]["url"],
                         "notLiveConditions":True},
            "region":t["region"],"source":t["source"],"metrics":t.get("metrics",{}),
            "accommodations":accommodations.get("project:"+slug,[]),
            "accommodationInventoryComplete":False,
            "documentedStages":ordered_stages,"documentedVariants":ordered_variants,
            "stageScope":stages.get(slug,{}).get("stageScope"),
            "sourceContext":t.get("sourceContext"),
            "routeSlugs":sorted(rows),
            # These are OSM names, NOT a source attestation of official stages.
            "stages":[{"number":n,"routeSlugs":sorted(rs),
                       "method":"explicit_stage_number_in_OSM_relation_name",
                       "officialStageIdentityVerified":False}
                      for n,rs in sorted(named.items())],
            "quality":{
                "sourceIdentityDocumented":True,
                "sourceStageRowsDocumented":len(ordered_stages),
                "sourceStageVariantsDocumented":len(ordered_variants),
                "osmRouteMatchesAreCandidatesOnly":True,
                "sourceStagesSameAsOSMRoutesVerified":False,
                "completePolylineVerified":False,
                "routingAllowed":False,"seoIndexable":True,
                "currentOpenStatusVerified":False,
            },
        }
        projects.append(project)
    return projects



def _harvested_stage_editorial(trek, row, track):
    """Original, fact-bound Italian prose, never represented as site reconnaissance."""
    start, end = row["from"], row["to"]
    sid = row["sourceStageId"]
    provider = row["sourceProvider"]
    km = row.get("reportedDistanceKm")
    if km is None and track:
        km = track.get("distanceKmDerived")
    metrics = []
    if km is not None:
        label = "distanza dichiarata dalla fonte" if row.get("reportedDistanceKm") is not None else "lunghezza calcolata dal GPX, non certificata dalla fonte"
        metrics.append(f"{label}: {str(km).replace('.', ',')} km")
    if row.get("reportedDurationMinutes"):
        mins = row["reportedDurationMinutes"]
        metrics.append(f"tempo di marcia indicato: {mins//60} ore e {mins%60} minuti")
    if row.get("reportedGainM") is not None:
        metrics.append(f"salita riportata: {row['reportedGainM']} metri")
    if row.get("reportedLossM") is not None:
        metrics.append(f"discesa riportata: {row['reportedLossM']} metri")
    if row.get("reportedDifficulty"):
        metrics.append(f"valutazione della fonte: {row['reportedDifficulty']}")
    data = "; ".join(metrics)
    region=row.get("sourceRegion")
    municipality=row.get("sourceMunicipality")
    place_note=(
        f"La fonte colloca questa tappa nella regione {region}"
        + (f", con riferimento amministrativo a {municipality}" if municipality else "")
        + ". " if region else "")
    description=(
        f"{sid}: da {start} a {end}. {place_note}Questa tappa appartiene a {trek['title']} e segue la successione "
        f"riportata da {provider}. La partenza e l'arrivo identificano questa specifica giornata, "
        f"non l'intero attraversamento: consulta la tappa precedente e quella successiva per "
        f"organizzare le soste e il proseguimento. "
        + (f"Nel dettaglio: {row['sourceRouteSummaryIt'].strip()} " if row.get("sourceRouteSummaryIt") else "")
        + (f"I metadati disponibili indicano {data}. " if data else
           "La fonte consultata non fornisce, nel registro importato, distanze e tempi verificati per questa giornata. ")
        + ("La cartografia visualizza la geometria scaricata dal GPX associato a questa stessa tappa; "
           "il tracciato non certifica lo stato di transitabilità al momento della visita. " if track else
           "La geometria della tappa non è ancora stata acquisita o validata: il collegamento esterno "
           "rimanda alla documentazione della fonte, senza sostituirla con una traccia ipotetica. ")
        + f"I luoghi citati qui sono gli estremi pubblicati da {provider}; altri passaggi, accessi e "
        "punti acqua richiedono una verifica puntuale prima di partire."
    )
    planning=(
        f"Per percorrere il collegamento {start} – {end}, controlla i dati aggiornati presso "
        f"{provider}, soprattutto condizioni del fondo, eventuali chiusure, meteo e collegamenti "
        "con l'itinerario principale. I tempi pubblicati non includono automaticamente soste, "
        "attese o deviazioni. Rifugi e servizi non sono necessariamente aperti: verifica "
        "direttamente con il gestore ogni pernottamento, senza affidarti alla semplice vicinanza in mappa."
    )
    return {"description": description, "planning": planning,
            "passages": [start, *[p for p in row.get("sourceIntermediatePlaces",[]) if p and p not in (start,end)], end],
            "authoredLanguage": "it",
            "authoringMethod": "editorial_template_from_verified_stage_facts",
            "sourceDiscrepancy": row.get("sourceReview"),
            "basedOnPublishedSourcePage": row["sourceUrl"],
            "notLiveTrailCondition": True}


def _stage_endpoint_lodging(row, places):
    """Link only exact, unique refuge identities; source endpoint != open beds."""
    def norm(value):
        value = unicodedata.normalize("NFKD", value).casefold()
        return re.sub(r"[^a-z0-9]+", " ", "".join(
            ch for ch in value if not unicodedata.combining(ch))).strip()
    by_name={}
    for p in places.get("places",[]):
        if p.get("kind") in ("rifugio","bivacco") and p.get("name"):
            by_name.setdefault((norm(p["name"]),p["kind"]),[]).append(p)
    output=[]
    for role,key in (("stage_start","from"),("stage_end","to")):
        name=row.get(key) or ""
        first=norm(name).split(" ")
        if not first or first[0] not in ("rifugio","bivacco"):
            continue
        kind="rifugio" if first[0]=="rifugio" else "bivacco"
        matches=by_name.get((norm(name),kind),[])
        hit=matches[0] if len(matches)==1 else None
        output.append({
            "name":name,"kind":kind,"role":role,
            "sourceRelation":"explicitly_named_in_stage_or_official_trek",
            "sourceUrl":row["sourceUrl"],
            "verifiedAtlasPlaceLink":_linked_place_path(hit) if hit else None,
            "isLiveAvailabilityConfirmed":False,
            "overnightSuitabilityVerified":False,
            "identityMatchingRule":"exact_unique_official_place_name" if hit else None,
        })
    # Additional accommodation names are transcribed from the *same* source
    # stage, never selected by nearest geographic distance. An unrecognized
    # name stays source-only; a known atlas object must match uniquely.
    marked={norm(x) for x in row.get("sourceEmergencyOnlyShelters",[])}
    alternative=norm(row.get("sourceAlternativeEnd") or "")
    already={norm(x["name"]) for x in output}
    for name in row.get("sourceNamedAccommodations",[]):
        if not name or norm(name) in already:
            continue
        already.add(norm(name))
        first=norm(name).split(" ")[0]
        kind=first if first in ("rifugio","bivacco") else "struttura"
        matches=by_name.get((norm(name),kind),[]) if kind in ("rifugio","bivacco") else []
        hit=matches[0] if len(matches)==1 else None
        role=("emergency_shelter_only" if norm(name) in marked else
              "route_side_alternative" if alternative==norm(name) else
              "explicit_source_stage_accommodation")
        output.append({
            "name":name,"kind":kind,"role":role,
            "sourceRelation":"explicitly_named_in_this_source_stage_not_proximity",
            "sourceUrl":row["sourceUrl"],
            "verifiedAtlasPlaceLink":_linked_place_path(hit) if hit else None,
            "isLiveAvailabilityConfirmed":False,
            "overnightSuitabilityVerified":False,
            "identityMatchingRule":"exact_unique_official_place_name" if hit else None,
        })
    return output


def _compile_harvested_stage(trek, row, tracks, places):
    """Maintain the exact source stage ID and never fabricate OSM matching."""
    sid = row["sourceStageId"]
    track=tracks.get(trek["slug"]+"|"+sid)
    if track and not (DATA / track["geometryPath"].lstrip("/").removeprefix("data/")).is_file():
        track=None
    label = "Variante " + row["sourceStageId"] if row["type"]=="documented_variant" else "Tappa " + str(row["number"])
    title = label + " — " + row["from"] + " – " + row["to"]
    obj={**row, "title":title, "trekSlug":trek["slug"],
         "accommodations":_stage_endpoint_lodging(row,places),
         "editorial":_harvested_stage_editorial(trek,row,track),
         "quality":{"stageIdentitySourceDocumented":True,
                    "sourceStageGraphJoinVerified":False,
                    "openingAndSafetyCurrent":False,
                    "originalOSMRouteIdentified":False,
                    "indexableIndependentEditorial":True},
         "routeSlugs":[]}
    if track:
        obj.update({k:track.get(k) for k in
                   ("geometryPath","sourceGeometryFormat","distanceKmDerived","gainMDerived",
                    "lossMDerived","elevationAvailable","originalPointCount")})
        obj["quality"]["sourceGpxGeometryValidated"]=True
    else:
        obj["quality"]["sourceGpxGeometryValidated"]=False
    return obj


def _attach_official_harvest(projects, harvest, places=None):
    if not harvest:
        return projects
    if harvest.get("schemaVersion")!="1.0":
        raise ValueError("Official stage harvest schema mismatch")
    tracks=harvest.get("tracks",{})
    places=places or {"places":[]}
    for trek in projects:
        slug=trek["slug"]
        existing={s["sourceStageId"] for s in
                  trek["documentedStages"]+trek["documentedVariants"]}
        for s in trek["documentedStages"]+trek["documentedVariants"]:
            track=tracks.get(slug+"|"+s["sourceStageId"])
            if track and (DATA/track["geometryPath"].lstrip("/").removeprefix("data/")).is_file():
                s.update({k:track.get(k) for k in
                          ("geometryPath","sourceGeometryFormat","distanceKmDerived","gainMDerived","lossMDerived",
                           "elevationAvailable","originalPointCount")})
                s["quality"]["sourceGpxGeometryValidated"]=True
        extra=harvest.get("projects",{}).get(slug,[])
        if not extra:
            continue
        indexed={s["sourceStageId"]:s for s in
                 trek["documentedStages"]+trek["documentedVariants"]}
        for row in extra:
            if row["sourceStageId"] in indexed:
                # CAI indexes the same SAT codes. Keep the SAT dossier and
                # source facts; only attach published CAI ordering evidence.
                if slug=="sentiero-italia" and row.get("sourceOrder"):
                    hit=indexed[row["sourceStageId"]]
                    # A matching code alone is not enough to reconcile two
                    # independent publishers. Preserve SAT sequencing if the
                    # same official ID names different stage endpoints.
                    def same_name(left,right):
                        def canonical(value):
                            value=unicodedata.normalize("NFKD",str(value or ""))
                            value="".join(ch for ch in value if not unicodedata.combining(ch))
                            return re.sub(r"[^a-z0-9]+"," ",value.casefold()).strip()
                        return bool(left and right and canonical(left)==canonical(right))
                    if (same_name(hit.get("from"),row.get("from")) and
                            same_name(hit.get("to"),row.get("to"))):
                        hit["sourceOrder"]=row["sourceOrder"]
                continue
            # The central CAI index is only G0. Publish an independent
            # stage page after its detail provides both endpoints and metrics.
            if slug=="sentiero-italia" and not row.get("detailVerified"):
                continue
            if row.get("detailVerified") is False:
                # G0 source index or conflicting official stage evidence
                # must never generate an independent, thin SEO stage article.
                continue
            if (row.get("type") not in ("source_published_stage","documented_variant")
                    or not row.get("sourceUrl","").startswith("https://")
                    or not re.fullmatch(r"(tappa|variante)-[a-z0-9-]+",row.get("slug",""))
                    or not row.get("from") or not row.get("to")):
                raise ValueError("Conflicting or invalid harvested stage: "+str(row))
            existing.add(row["sourceStageId"])
            item=_compile_harvested_stage(trek,row,tracks,places)
            if item["type"]=="documented_variant":
                trek["documentedVariants"].append(item)
            else:
                trek["documentedStages"].append(item)
        docs=trek["documentedStages"]
        if slug=="sentiero-italia":
            docs.sort(key=lambda x:(x.get("sourceOrder",999999),x["sourceStageId"]))
        else:
            docs.sort(key=lambda x:(x["number"],x["sourceStageId"]))
        for index, s in enumerate(docs):
            if slug=="sentiero-italia":
                # Respect the existing SAT regional navigation; for newer
                # CAI stages, link only consecutive official index entries
                # with confirmed matching endpoint names, not across regions.
                if s.get("sourceProvider")!="SAT":
                    prev=docs[index-1] if index else None
                    next_=docs[index+1] if index+1<len(docs) else None
                    def contiguous(a,b):
                        return bool(a and b and
                            a.get("sourceOrder",0)+1==b.get("sourceOrder") and
                            a.get("sourceRegionGroup",
                                  a.get("sourceStageId","").split(" ")[1][:1])==
                            b.get("sourceRegionGroup",
                                  b.get("sourceStageId","").split(" ")[1][:1]) and
                            (a.get("to") or "").casefold()==(b.get("from") or "").casefold())
                    s["previousStageSlug"]=prev["slug"] if contiguous(prev,s) else None
                    s["nextStageSlug"]=next_["slug"] if contiguous(s,next_) else None
            else:
                s["previousStageSlug"]=docs[index-1]["slug"] if index else None
                s["nextStageSlug"]=docs[index+1]["slug"] if index<len(docs)-1 else None
            s["stageOrdinalInSourceScope"]=index+1
            s["hasSourceNameContinuityReview"]=bool(index and
                            (docs[index-1].get("to") or "").casefold()!=(s.get("from") or "").casefold())
        valid_slugs={r["slug"] for r in docs}
        alt_variants=sorted(
            [r for r in trek["documentedVariants"] if r.get("sourceSubroute")=="alto"],
            key=lambda r:r["number"])
        for item in trek["documentedVariants"]:
            if item.get("mainStageSlug") not in valid_slugs:
                item["mainStageSlug"]=None
            item["previousStageSlug"]=None
            item["nextStageSlug"]=None
        # San Vili Alto is an independently documented alternative sequence,
        # not a chain of branches inferred from the Basso route.
        for left,right in zip(alt_variants,alt_variants[1:]):
            if (right["number"]==left["number"]+1 and
                    (left.get("to") or "").casefold()==(right.get("from") or "").casefold()):
                left["nextStageSlug"]=right["slug"]
                right["previousStageSlug"]=left["slug"]
        trek["quality"]["sourceStageRowsDocumented"]=len(docs)
        trek["quality"]["sourceStageVariantsDocumented"]=len(trek["documentedVariants"])
        trek["stageScope"]="Tappe di fonte documentate per il tratto pubblicato; geometrie solo da GPX verificati"
    return projects

def read_all_routes(data=DATA,manifest=MANIFEST):
    original=json.loads(manifest.read_text(encoding="utf-8"))
    routes=[]
    seen=set()
    for tile in original.get("tiles",[]):
        for rel in tile.get("files",[]):
            if not re.fullmatch(r"routes-tiles/it_\d+_\d+_\d{3}\.json",rel):
                raise ValueError("Unexpected OSM shard path")
            payload=json.loads((data/rel).read_text(encoding="utf-8"))
            for row in payload.get("routes",[]):
                slug=row.get("slug")
                if slug in seen:
                    raise ValueError("Duplicate legacy route identity "+str(slug))
                seen.add(slug)
                routes.append(row)
    if original.get("routeCount") != len(seen):
        raise ValueError("Legacy OSM manifest count diverges")
    return routes


def run(out=OUT, registry=REGISTRY, stages_file=STAGES, data=DATA,
        manifest=MANIFEST, editorial_projects_file=EDITORIAL_PROJECTS,
        editorial_stages_file=EDITORIAL_STAGES,
        accommodations_file=ACCOMMODATIONS, places_file=ALPINE_PLACES,
        harvest_file=OFFICIAL_HARVEST):
    source=json.loads(registry.read_text(encoding="utf-8"))
    stage_source=json.loads(stages_file.read_text(encoding="utf-8"))
    authored_parents=json.loads(editorial_projects_file.read_text(encoding="utf-8"))
    authored_stages=json.loads(editorial_stages_file.read_text(encoding="utf-8"))
    authored_stays=json.loads(accommodations_file.read_text(encoding="utf-8"))
    atlas_places=json.loads(places_file.read_text(encoding="utf-8"))
    projects=build(read_all_routes(data,manifest),source,stage_source,
                   authored_parents,authored_stages,authored_stays,atlas_places)
    if harvest_file.is_file():
        projects=_attach_official_harvest(projects,json.loads(harvest_file.read_text(encoding="utf-8")),atlas_places)
    doc={
        "schemaVersion":"3.0", "releaseChannel":GATE,
        "generatedAt":datetime.now(timezone.utc).date().isoformat(),
        "sourceRegistryCheckedOn":source.get("checkedOn"),
        "isFullRoutingGraph":False,"isSEOComplete":False,
        "projects":projects,
    }
    new=json.dumps(doc,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n"
    if not out.exists() or out.read_text(encoding="utf-8")!=new:
        out.parent.mkdir(parents=True,exist_ok=True)
        temp=out.with_name(out.name+".tmp")
        temp.write_text(new,encoding="utf-8")
        temp.replace(out)
    print(json.dumps({
        "projects":len(projects),
        "sourceDocumentedStageRows":sum(len(p["documentedStages"]) for p in projects),
        "sourceDocumentedVariants":sum(len(p["documentedVariants"]) for p in projects),
        "projectsWithOSMSourceCandidates":sum(bool(p["routeSlugs"]) for p in projects),
        "sourceAuthoredStageDossiers":sum(len(p["documentedStages"])+len(p["documentedVariants"]) for p in projects),
        "officiallyNamedLodgingMentions":sum(len(p["accommodations"])+sum(
            len(x["accommodations"]) for x in p["documentedStages"]+p["documentedVariants"])
            for p in projects),
        "linkedAtlasRefugeOrBivouacMentions":sum(
            sum(bool(x.get("verifiedAtlasPlaceLink")) for x in
                p["accommodations"]+[y for st in p["documentedStages"]+p["documentedVariants"]
                                     for y in st["accommodations"]])
            for p in projects),
        "namedOSMRelationsLinked":sum(len(p["routeSlugs"]) for p in projects),
        "output":str(out),
    },ensure_ascii=False,sort_keys=True))
    return doc


if __name__=="__main__":
    run()
