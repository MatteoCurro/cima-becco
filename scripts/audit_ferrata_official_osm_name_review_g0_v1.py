#!/usr/bin/env python3
"""G2 source IDs versus G0 OSM relation names: review-only, never same_as.

Reuses the existing offline 203-candidate OSM source census. Name overlap alone
is NOT geographic or physical identity, continuity, safety, a technical
ferrata line or a public itinerary. Only build/ may be written.
"""
import argparse
import json
from pathlib import Path
import re
import sys
import unicodedata

from audit_ferrata_legacy_routes_g0_v1 import ROOT, DATA, census, CHANNEL as LEGACY_CHANNEL
from import_via_ferrata_g0_v1 import _safe_output

OFFICIAL = ROOT / "public/data/atlas/ferrata-dossiers-v1.json"
TARGET = ROOT / "build/via-ferrata-g0/ferrata-osm-official-name-review-g0-v1.json"
CHANNEL = "FERRATA_G2_TO_OSM_SOURCE_NAME_REVIEW_G0_V1"
STOP = {"via","ferrata","ferrate","della","delle","del","dei","di","al","alla",
        "the","klettersteig","steig","sentiero","attrezzato","attrezzata",
        "to","zur","zum","auf","der","den","am","an","per","da"}
WARNING = "Name similarity cannot establish same physical via ferrata or graph connection."


def tokens(value):
    if not isinstance(value, str):
        return frozenset()
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return frozenset(t for t in re.findall(r"[a-z0-9]+", value)
                     if len(t) > 1 and t not in STOP)


def matching(source, observed):
    a, b = tokens(source), tokens(observed)
    if len(a) < 2 or len(b) < 2 or len(a & b) < 2:
        return None
    if a == b:
        return "exact_name_tokens_only"
    if a.issubset(b) or b.issubset(a):
        return "subset_name_tokens_only"
    if len(a & b) >= 3 and len(a & b) / len(a | b) >= 0.7:
        return "similar_name_tokens_only"
    return None


def review(official, osm):
    if (official.get("releaseChannel") != "FERRATA_OFFICIAL_SOURCE_G2_DOSSIERS_V1"
        or official.get("isPublished") is not True
        or not isinstance(official.get("entities"), list)):
        raise ValueError("Official G2 release missing/invalid")
    if (osm.get("releaseChannel") != LEGACY_CHANNEL
        or osm.get("isPublished") is not False
        or not isinstance(osm.get("records"), list)):
        raise ValueError("Requires unpromoted legacy OSM G0 census")
    seen_official, seen_osm = set(), set()
    for doc in official["entities"]:
        if doc.get("quality", {}).get("gate") != "G2" or doc["id"] in seen_official:
            raise ValueError("Invalid/duplicate official ferrata")
        seen_official.add(doc["id"])
    for record in osm["records"]:
        rid = record.get("sourceIds", {}).get("osmRelation")
        if (not isinstance(rid, str) or not re.fullmatch(r"relation/[1-9][0-9]*", rid)
            or record.get("sourceUrl") != "https://www.openstreetmap.org/" + rid
            or record.get("qualityGate") != "G0"
            or rid in seen_osm):
            raise ValueError("Invalid/duplicate original OSM relation source")
        seen_osm.add(rid)
    edges = []
    for doc in official["entities"]:
        names = [doc["name"]] + [x["value"] for x in doc.get("aliases", [])
                                   if x.get("sourceUrl") and x.get("value")]
        for record in osm["records"]:
            name = record.get("nameFromSource")
            hints = [(matching(n, name), n) for n in names]
            hints = [(kind, value) for kind, value in hints if kind]
            if not hints:
                continue
            kind, name_hit = sorted(hints, key=lambda row:(row[0],row[1]))[0]
            edges.append({
                "officialFerrataId": doc["id"], "officialSlug": doc["slug"],
                "officialSourceUrl": doc["sources"][0]["url"],
                "originalOfficialName": name_hit,
                "osmRelation": record["sourceIds"]["osmRelation"],
                "osmSourceUrl": record["sourceUrl"],
                "osmSourceName": name, "evidence": kind,
                "sourceReviewRequired": True,
                "sameAsVerified": False,
                "technicalWayIdsVerified": False,
                "entranceVerified": False, "exitVerified": False,
                "networkConnectivityVerified": False,
                "routingAllowed": False,
                "identityEvidenceNotSufficient": WARNING,
            })
    edges.sort(key=lambda e:(e["officialSlug"], e["osmRelation"]))
    return {
        "schemaVersion":"1.0", "releaseChannel":CHANNEL,
        "isPublished":False, "seoIndexable":False,
        "canonicalIdentitiesCreated":0, "verifiedSameAsLinks":0,
        "technicalGeometriesCreated":0, "routingAllowed":False,
        "warning":WARNING,
        "counts":{"officialG2":len(official["entities"]),
                  "osmG0Candidates":len(osm["records"]),
                  "reviewOnlyPairs":len(edges),
                  "verifiedIdentityPairs":0},
        "reviewPairs":edges,
    }


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--source", type=Path, default=OFFICIAL)
    p.add_argument("--data-dir", type=Path, default=DATA)
    p.add_argument("--out", type=Path, default=TARGET)
    args=p.parse_args()
    out=_safe_output(args.out)
    doc=json.loads(args.source.read_text(encoding="utf-8"))
    original=json.loads((args.data_dir/"routes-manifest.json").read_text(encoding="utf-8"))
    osm=census(original, args.data_dir, None)
    result=review(doc, osm)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False, sort_keys=True)+"\n",
                   encoding="utf-8")
    print(json.dumps(result["counts"], sort_keys=True))


if __name__=="__main__":
    try:
        main()
    except (ValueError, OSError, TypeError) as exc:
        sys.exit(str(exc))
