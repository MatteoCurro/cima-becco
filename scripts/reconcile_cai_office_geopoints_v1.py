#!/usr/bin/env python3
"""Verify CAI head-office geocoding *evidence* before adding map pins.

Pure staging: never geocode from municipality centroids or use a public OSM
geocoding service for unapproved bulk scans. Verified geocoder results are
provided as a reviewed JSON snapshot with source OSM object and precise address.
These are supplementary to source coordinates tied directly to official cards.
"""
from __future__ import annotations
import argparse
from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlparse

OBJECT = re.compile(r"^https://www.openstreetmap.org/(?:node|way|relation)/[1-9][0-9]*$")
CIVIC = re.compile(r"^\\d{1,5}[A-Za-z]?(?:/[A-Za-z0-9]+)?$")


def ascii_words(s):
    s = unicodedata.normalize("NFKD", s.casefold())
    return " ".join(re.findall(r"[a-z0-9]+", "".join(
        c for c in s if not unicodedata.combining(c))))


def evidence_valid(item, card):
    address = card.get("headOffice", {}).get("addressReported")
    if not address or item.get("candidateId") != card.get("candidateId"):
        return False
    if item.get("exactSourceAddress") != address:
        return False
    if not isinstance(item.get("street"), str) or len(item["street"]) < 4:
        return False
    if not CIVIC.fullmatch(str(item.get("houseNumber", ""))):
        return False
    if not isinstance(item.get("city"), str) or len(item["city"]) < 2:
        return False
    addr = ascii_words(address)
    street = ascii_words(item["street"])
    city = ascii_words(item["city"])
    house = ascii_words(str(item["houseNumber"]))
    if not (street and re.search(r"(?<![a-z0-9])" + re.escape(street) + r"(?![a-z0-9])",addr)
            and re.search(r"(?<![a-z0-9])" + re.escape(house) + r"(?![a-z0-9])",addr)
            and re.search(r"(?<![a-z0-9])" + re.escape(city) + r"(?![a-z0-9])",addr)):
        return False
    postcode = item.get("postcode")
    if postcode and (not re.fullmatch(r"\\d{5}",str(postcode))
                     or str(postcode) not in addr):
        return False
    source = item.get("osmObjectUrl")
    if not isinstance(source, str) or not OBJECT.fullmatch(source):
        return False
    if item.get("licence") != "ODbL-1.0":
        return False
    if item.get("verificationMethod") != "osm_exact_house_address":
        return False
    try:
        dt = datetime.fromisoformat(item.get("checkedAt","").replace("Z","+00:00"))
        if dt.tzinfo is None:
            return False
        lat,lon = float(item["lat"]), float(item["lon"])
    except (ValueError, KeyError, TypeError):
        return False
    return 35 <= lat <= 48 and 6 <= lon <= 19


def stage(directory, proof):
    if directory.get("schemaVersion") != "CAI_PUBLIC_DIRECTORY_CANDIDATES_V1" or \
            directory.get("publishable") is not False:
        raise ValueError("Expected unpublished official CAI directory candidates")
    if proof.get("schemaVersion") != "CAI_OFFICE_OSM_GEOCODE_PROOFS_V1":
        raise ValueError("Expected exact address OSM evidence")
    entities = deepcopy(directory["entities"])
    grouped = {}
    for row in proof.get("results", []):
        key = row.get("candidateId")
        if not isinstance(key,str):
            raise ValueError("Proof candidateId missing")
        grouped.setdefault(key, []).append(row)
    accepted,rejected,conflicts = [],[],[]
    for card in entities:
        key = card["candidateId"]
        if card["headOffice"].get("geo") is not None:
            if key in grouped:
                rejected.append({"candidateId":key,"reason":"source_coordinates_take_precedence"})
            continue
        hits = grouped.get(key, [])
        valid = [v for v in hits if evidence_valid(v,card)]
        if len(valid) != 1 or len(hits) != 1:
            if hits:
                (conflicts if len(hits)>1 else rejected).append({
                    "candidateId":key,"reason":"ambiguous_or_not_exact_civic_match"})
            continue
        item = valid[0]
        card["headOffice"]["geo"] = {
            "point": {"lat":float(item["lat"]), "lon":float(item["lon"])},
            "precision":"osm_address_exact_reviewed",
            "method": "verified_osm_exact_house_address",
            "sourceUrl":item["osmObjectUrl"],
            "licence": "ODbL-1.0", "checkedAt":item["checkedAt"],
            "linkedOfficeAddress":card["headOffice"]["addressReported"]
        }
        card["reviewReasons"] = [v for v in card["reviewReasons"]
                                  if v != "office_geocoding_pending"]
        accepted.append(key)
    out = deepcopy(directory)
    out["entities"] = entities
    out["geocodeAudit"] = {
        "acceptedCount":len(accepted),"rejectedCount":len(rejected),
        "conflictCount":len(conflicts),"acceptedIds":accepted,
        "rejected":rejected,"conflicts":conflicts,
        "sourceMethod":"reviewed_osm_exact_address_only"}
    out["quality"]["headOfficeCoordinates"] = sum(
        x["headOffice"]["geo"] is not None for x in entities)
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--directory",required=True)
    p.add_argument("--proofs",required=True)
    p.add_argument("--output",default="build/cai-public-directory-v1/geocoded-review.json")
    args=p.parse_args()
    out=Path(args.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Reviewed candidate geocodes cannot be published directly")
    d=json.loads(Path(args.directory).read_text(encoding="utf-8"))
    proof=json.loads(Path(args.proofs).read_text(encoding="utf-8"))
    result=stage(d,proof)
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(result,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    print(json.dumps(result["geocodeAudit"],ensure_ascii=False))
    if result["geocodeAudit"]["conflictCount"]:
        raise RuntimeError("Ambiguous address geocodes: keep last valid dataset")


if __name__ == "__main__":
    main()
