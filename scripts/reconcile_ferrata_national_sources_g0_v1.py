#!/usr/bin/env python3
"""National G0 ferrata source ledger and non-authoritative identity review.

Every source ID is preserved. Name and vicinity are hints only: no sameAs,
technical entrance/exit, ferrata geometry, G1/G2, SEO or routing promotion.
Reuses the existing Veneto-Cortina legal-document crosswalk. No HTTP calls.
Bibbia §§1,12,30–32; docs/FERRATE_PIANO_RICONCILIAZIONE_NAZIONALE_V1.md.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlparse

from reconcile_ferrata_veneto_cortina_batch_g0_v1 import reconcile as legal_cortina_review

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/via-ferrata-g0/national-reconciliation"
CHANNEL = "FERRATA_NATIONAL_SOURCE_CROSSWALK_G0_V1"
FILES = {
    "osm": "public/data/atlas/ferrata-openclimbing-italy-source-g0-v1.json",
    "vieferrate": "public/data/atlas/ferrata-vieferrate-historical-source-g0-v1.json",
    "veneto_legal": "data/snapshots/ferrata-veneto-registry-2016-2022-history-g0-v1.json",
    "veneto_equipped": "data/snapshots/ferrata-veneto-equipped-trails-2016-g0-v1.json",
    "cortina": "data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json",
    "published": "public/data/atlas/ferrata-dossiers-v1.json",
}
BASELINE_MIN = {
    "osm_way": 900, "osm_relation": 80, "osm_node": 10,
    "vieferrate_article": 200, "veneto_ferrata_2016": 54,
    "veneto_amendment_2022": 8, "veneto_equipped_2016": 28,
    "cortina_article": 26, "atlas_g2_anchor": 17,
}
# No generic category word, personal-title or route generic term is identity evidence.
STOP = set("""via vie ferrata ferrate klettersteig sentiero sentieri percorso
    attrezzato attrezzata attrezzati attrezzate route trail itinerario
    monte mont cima della delle degli dello dell del dal dei di da de
    a al allo alla alle all il la lo le gli un una e ed su nel nella
    per con rifugio salita alto alta punto variante nuovo nuova
    percorso localita turistica ferrate vie carlo gianni antonio
    francesco san santa strada ossario ferrataweg""".split())
MAX_REVIEW_PAIRS = 28000


def normalize(value: str) -> str:
    text = unicodedata.normalize("NFKD", value.casefold())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", text))


def terms(name: str) -> frozenset[str]:
    return frozenset(t for t in normalize(name).split() if len(t) >= 3 and t not in STOP)


def geo_point(value, role):
    if not isinstance(value, dict):
        return None
    lat, lng = value.get("lat"), value.get("lng")
    if type(lat) not in (int, float) or type(lng) not in (int, float):
        return None
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ValueError("Invalid source point")
    return {"lat": lat, "lng": lng, "role": role}


def km(a, b):
    p, q = math.radians(a["lat"]), math.radians(b["lat"])
    dp = q - p
    dl = math.radians(b["lng"] - a["lng"])
    h = math.sin(dp/2)**2 + math.cos(p)*math.cos(q)*math.sin(dl/2)**2
    return round(2*6371.0088*math.asin(min(1, math.sqrt(h))), 2)


def source_region(source_url):
    path = urlparse(source_url or "").path.lower()
    if "veneto" in path:
        return "veneto"
    # For historical articles the path itself names the region.
    reg = {"/abruzzo/": "abruzzo", "/lombardia/": "lombardia",
           "/trentino/": "trentino", "/alto-adige/": "alto-adige",
           "/friuli/": "friuli", "/marche/": "marche",
           "/piemonte/": "piemonte", "/valle-d-aosta/": "valle-aosta"}
    return next((value for key, value in reg.items() if key in path), None)


def build(payloads: dict, *, digests=None, checked_at=None, legal_pairs=True):
    """The source ledger is complete even if a document has no name or geo."""
    ledger = []
    by_id = {}
    counts = Counter()
    def put(sid, family, kind, name, url, *, group=None, municipality=None,
            point=None, original_grade=None, refs=None, flags=None):
        if not isinstance(sid, str) or not sid or sid in by_id:
            raise ValueError("Missing or duplicate immutable source ID: " + str(sid))
        row = {
            "sourceId": sid, "family": family, "sourceObjectType": kind,
            "nameOriginal": name if isinstance(name, str) and name.strip() else None,
            "sourceUrl": url, "groupOriginal": group,
            "municipalityOriginal": municipality,
            "geo": point, "regionEvidence": (
                "veneto" if family.startswith("veneto_") or family == "cortina_article" else
                "alto-adige" if family == "atlas_g2_anchor" and "valgardena.it" in (url or "") else
                "trentino" if family == "atlas_g2_anchor" and "visittrentino.info" in (url or "") else
                source_region(url)),
            "originalGrade": original_grade,
            "memberSourceIds": sorted(set(refs or [])),
            "sourceFlags": flags or {},
            "qualityGate": "G0_source_only" if family != "atlas_g2_anchor" else "G2_existing_anchor",
            "sameAsVerified": False, "routingAllowed": False, "seoIndexable": False,
        }
        by_id[sid] = row
        ledger.append(row)
        counts[family] += 1

    osm = payloads["osm"]
    for x in osm["records"]:
        kind = x["osmType"]
        sid = x["id"]
        if sid != f"osm:{kind}:{x['osmId']}" or kind not in ("node", "way", "relation"):
            raise ValueError("OSM identity mismatch")
        put(sid, "osm_" + kind, kind, x.get("nameOriginal"),
            x.get("sourceUrl"),
            point=geo_point(x.get("sourceLocation"),
                            (x.get("sourceLocation") or {}).get("role", "osm_source_reference")),
            original_grade=x.get("originalGradeValue"),
            refs=x.get("sourceMemberIds") if kind == "relation" else [],
            flags={"sourceLinePresent": x.get("sourceLinePresent", False),
                   "sourceParentRelationCandidates": x.get("sourceParentRelationCandidates", []),
                   "originalGradeSystem": x.get("originalGradeSystem")})

    for x in payloads["vieferrate"]["records"]:
        put(x["sourceId"], "vieferrate_article", "historical_article",
            x.get("sourceNameOriginal"), x.get("sourceUrl"),
            group=x.get("sourceGroupOriginal"),
            flags={"detailStatus": x.get("sourceArticleDetailStatus"),
                   "approachPresent": x.get("hasApproachNarrative", False),
                   "descentPresent": x.get("hasDescentNarrative", False)})
    veneto = payloads["veneto_legal"]
    for x in veneto["historical2016"]["rows"]:
        put(x["sourceRegistryId"], "veneto_ferrata_2016", "historical_legal_row",
            x.get("nameOriginal"), x.get("sourceUrl"),
            group=x.get("mountainGroupOriginal"),
            municipality=x.get("municipalityOriginal"),
            flags={"historicalDate": "2016-06-22", "historicalCategory": "ferrata"})
    for x in veneto["amendments2022"]["rows"]:
        put(x["sourceEventId"], "veneto_amendment_2022", "legal_amendment_event",
            x.get("nameOriginal"), x.get("sourceUrl"),
            group=x.get("mountainGroupOriginal"),
            municipality=x.get("municipalityOriginal"),
            flags={"eventDate": veneto["amendments2022"].get("legalDocumentDate"),
                   "operation": x.get("operation"),
                   "historicalTarget": x.get("explicitHistoricalRegistryTarget")})
    for x in payloads["veneto_equipped"]["records"]:
        put(x["sourceRegistryId"], "veneto_equipped_2016", "historical_equipped_trail",
            x.get("nameOriginal"), payloads["veneto_equipped"]["source"]["providedDocumentUrl"],
            group=x.get("mountainGroupOriginal"),
            municipality=x.get("municipalityOriginal"),
            flags={"historicalDate": "2016-06-22", "historicalCategory": "equipped_trail"})
    for x in payloads["cortina"]["sourceArticles"]:
        put(x["sourceId"], "cortina_article", "tour_document",
            x.get("sourceName"), x.get("sourceUrl"),
            flags={"tourTriage": x.get("triage"),
                   "coarseDifficulty": x.get("sourceCoarseDifficultyOriginal")})
    for x in payloads["published"]["entities"]:
        point = (x.get("geo") or {}).get("point") or {}
        source = x.get("sources", [{}])[0]
        put("atlas:" + x["id"], "atlas_g2_anchor", "published_canonical_identity",
            x.get("name"), source.get("url"),
            point=geo_point(point, point.get("role", "official_tour_reference")),
            original_grade=(x.get("technicalDifficulty") or {}).get("originalValue"),
            flags={"atlasId": x["id"], "slug": x.get("slug"),
                   "sourceProviderId": source.get("id")})

    membership = []
    for record in ledger:
        if record["family"] != "osm_relation":
            continue
        for member in record["memberSourceIds"]:
            membership.append({
                "relationSourceId": record["sourceId"], "memberSourceId": member,
                "memberPresentInNationalSource": member in by_id,
                "memberIsTaggedTechnicalWay": bool(
                    member in by_id and by_id[member]["family"] == "osm_way"
                    and by_id[member]["sourceFlags"].get("sourceLinePresent")),
                "relationMembershipVerifiedByOriginalOSMIds": True,
                "samePhysicalFerrataVerified": False, "routingAllowed": False,
            })

    # Inverted index avoids O(n**2) scoring of all unnamed source objects.
    token_index = defaultdict(set)
    for r in ledger:
        if r["nameOriginal"]:
            for token in terms(r["nameOriginal"]):
                token_index[token].add(r["sourceId"])
    candidates = {}
    def candidate(left, right, reasons, *, shared=None, distance=None):
        if left == right or left not in by_id or right not in by_id:
            raise ValueError("Unknown or self candidate")
        if by_id[left]["family"] == by_id[right]["family"]:
            return
        key = tuple(sorted((left, right)))
        old = candidates.setdefault(key, {
            "leftSourceId": key[0], "rightSourceId": key[1],
            "sharedDistinctiveTokens": [],
            "evidence": [], "distanceBetweenSourceReferencePointsKm": None,
            "identityDecision": "candidate_review_only",
            "sameAsAtlasVerified": False, "samePhysicalFerrataVerified": False,
            "technicalEntryExitVerified": False, "routingAllowed": False,
        })
        old["evidence"] = sorted(set(old["evidence"]) | set(reasons))
        old["sharedDistinctiveTokens"] = sorted(
            set(old["sharedDistinctiveTokens"]) | set(shared or []))
        if distance is not None:
            old["distanceBetweenSourceReferencePointsKm"] = distance

    for sid, row in sorted(by_id.items()):
        if not row["nameOriginal"]:
            continue
        own = terms(row["nameOriginal"])
        if not own:
            continue
        targets = set()
        for token in own:
            # Very common toponym words must not generate mass false matches.
            if len(token_index[token]) <= 140:
                targets |= token_index[token]
        for otherid in sorted(targets):
            if otherid <= sid:
                continue
            other = by_id[otherid]
            if row["family"] == other["family"] or not other["nameOriginal"]:
                continue
            shared = own & terms(other["nameOriginal"])
            if not shared:
                continue
            if len(shared) < 2 and not any(len(t) >= 5 for t in shared):
                continue
            if (row["regionEvidence"] and other["regionEvidence"]
                    and row["regionEvidence"] != other["regionEvidence"]):
                continue
            d = None
            if row["geo"] and other["geo"]:
                d = km(row["geo"], other["geo"])
                # Two OSM objects near different valleys or a different tour start
                # are not the same place; distance is a conservative review filter.
                if d > 25:
                    continue
            hints = ["shared_distinctive_name_terms_only"]
            if d is not None:
                hints.append("source_reference_points_within_25km_not_technical_entry")
            if row["groupOriginal"] and other["groupOriginal"] and normalize(
                    row["groupOriginal"]) == normalize(other["groupOriginal"]):
                hints.append("same_named_mountain_group_documentary")
            candidate(sid, otherid, hints, shared=sorted(shared), distance=d)
        if len(candidates) > MAX_REVIEW_PAIRS:
            raise ValueError("National candidate explosion: review matching policy")

    # Keep all previous curated legal↔Cortina documentary review pairs, including
    # odd spelling, one regional label↔two articles and 2022 reclassifications.
    curated_count = 0
    if legal_pairs:
        legal = legal_cortina_review(veneto, payloads["cortina"])
        for row in legal["legalRows"]:
            for entry in row["cortinaDocumentCandidates"]:
                candidate(row["legalSourceId"], entry["cortinaSourceId"],
                          ["existing_veneto_cortina_document_review_only",
                           entry["evidence"]],
                          shared=entry["sharedDistinctiveTokens"])
                if entry["preexistingCuratedReviewPair"]:
                    curated_count += 1
        if curated_count != 4:
            raise ValueError("Previously curated 2022 Veneto-Cortina pairs lost")

    pair_rows = sorted(candidates.values(),
                       key=lambda x: (x["leftSourceId"], x["rightSourceId"]))
    matched = {r[k] for r in pair_rows
               for k in ("leftSourceId", "rightSourceId")}
    membership_ids = {r["memberSourceId"] for r in membership}
    g2 = [r for r in ledger if r["family"] == "atlas_g2_anchor"]
    if len({r["sourceFlags"]["atlasId"] for r in g2}) != len(g2):
        raise ValueError("Duplicate G2 atlas identities")
    if sum(counts.values()) != len(ledger):
        raise ValueError("Source census lost records")
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "checkedAt": checked_at or datetime.now(timezone.utc).isoformat(),
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "routingAllowed": False, "newG1": 0, "newG2": 0,
        "sameAsCrossSourceVerified": 0, "technicalRouteGeometriesVerified": 0,
        "sourceDigestsSha256": digests or {},
        "counts": {
            "sourceRowsTotal": len(ledger),
            "byFamily": dict(sorted(counts.items())),
            "reviewCandidatePairs": len(pair_rows),
            "sourceRecordsWithNameCandidate": len(matched),
            "sourceRecordsWithNoNameCandidate": len(ledger) - len(matched),
            "relationMemberEdgesByOriginalId": len(membership),
            "relationMemberEdgesPresentInExport": sum(
                x["memberPresentInNationalSource"] for x in membership),
            "previousCurated2022PairsRetained": curated_count,
            "existingG2AnchorsPreserved": len(g2),
            "newG1": 0, "newG2": 0, "verifiedSameAs": 0,
        },
        "sourceRecords": sorted(ledger, key=lambda x: x["sourceId"]),
        "candidatePairs": pair_rows,
        "relationMembershipEvidence": membership,
        "interpretation": [
            "All source records remain separate; review pairs are NOT merges.",
            "OSM via OpenClimbing is one origin, not independent confirmation.",
            "A way, relation, guide article, official tour and legal register are different objects.",
            "OSM way center and official tour start are NOT technical entrance or exit.",
            "Historical Venetian classifications are NOT current operational status.",
            "No route or SEO publication occurs in this G0 output.",
        ],
    }


def verify_release(docs):
    if not 1000 <= docs["osm"].get("recordCount", 0) <= 25000:
        raise ValueError("Implausible national OSM source count: fail closed")
    if not 200 <= docs["vieferrate"].get("counts", {}).get("sourceArticlesParsed", 0) <= 650:
        raise ValueError("Incomplete three-index VieFerrate source census")
    if docs["published"].get("isPublished") is not True:
        raise ValueError("Missing currently published G2 release")
    if len(docs["published"]["entities"]) < 17:
        raise ValueError("Unexpected existing ferrata dossier count")
    if len(docs["cortina"]["sourceArticles"]) != 26:
        raise ValueError("Incomplete Cortina source census")
    if len(docs["veneto_legal"]["historical2016"]["rows"]) != 54:
        raise ValueError("Incomplete 2016 ferrata history")
    if len(docs["veneto_legal"]["amendments2022"]["rows"]) != 8:
        raise ValueError("Incomplete 2022 amendments")
    if len(docs["veneto_equipped"]["records"]) != 28:
        raise ValueError("Incomplete equipped trail history")


def run(root=ROOT, out=OUT):
    root, out = Path(root).resolve(), Path(out).resolve()
    if not out.is_relative_to((root / "build").resolve()):
        raise ValueError("G0 review may only be written under build/")
    docs, hashes = {}, {}
    for family, filename in FILES.items():
        raw = (root / filename).read_bytes()
        hashes[family] = sha256(raw).hexdigest()
        docs[family] = json.loads(raw)
    verify_release(docs)
    review = build(docs, digests=hashes)
    if any(review["counts"]["byFamily"].get(family, 0) < minimum
           for family, minimum in BASELINE_MIN.items()):
        raise ValueError("Source family regression: fail closed before output")
    if review["counts"]["byFamily"].get("veneto_ferrata_2016") != 54 or review["counts"]["byFamily"].get("veneto_equipped_2016") != 28 or review["counts"]["byFamily"].get("veneto_amendment_2022") != 8 or review["counts"]["byFamily"].get("cortina_article") != 26:
        raise ValueError("Historical immutable census changed: fail closed")
    out.mkdir(parents=True, exist_ok=True)
    (out / "national-source-review-g0-v1.json").write_text(
        json.dumps(review, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    summary = {
        key: review[key] for key in (
            "schemaVersion", "releaseChannel", "checkedAt", "qualityGate",
            "isPublished", "seoIndexable", "routingAllowed",
            "sourceDigestsSha256", "counts", "interpretation")
    }
    (out / "coverage-report-g0-v1.json").write_text(
        json.dumps(summary, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    print(json.dumps(run(out=args.out)["counts"], ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
