#!/usr/bin/env python3
"""Batch reconciliation of ALL Veneto legal ferrata records vs Cortina source articles.

G0 documentary evidence only. Historical official names and 2022 amendments
are not a current (2026) register, technical ferrata identity or walkable graph.
No web requests, no new adapter, no public paths, no implicit G1/G2.
"""
from __future__ import annotations

import argparse
from collections import Counter
from difflib import SequenceMatcher
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

from audit_ferrata_veneto_register_g0_v1 import (
    INPUT as VENETO, CORTINA, build as legal_source_review, validate_history,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/via-ferrata-g0/veneto-cortina-batch-review"
CHANNEL = "FERRATA_VENETO_CORTINA_FULL_DOCUMENT_CROSSWALK_G0_V1"
# Stop words are not identity evidence; the whole original source name is kept.
STOP = set("""via ferrata ferrate sentiero attrezzato attrezzata al allo alla alle ai
agli a di del dell della delle dello dei degli da de dal per su e ed la le il lo
gli l d ra col monte cima punta variante varianti nuovo nuova cengia scala
gianni marino antonio francesco""".split())
CORTINA_PREFIX = "https://cortina.dolomiti.org/it/vie-ferrate/"


def norm(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.casefold())
    return " ".join(re.findall(r"[a-z0-9]+", "".join(
        x for x in folded if not unicodedata.combining(x))))


def terms(text: str) -> frozenset[str]:
    return frozenset(w for w in norm(text).split()
                     if len(w) >= 3 and w not in STOP)


def orthographic_hint(one: frozenset[str], two: frozenset[str]) -> bool:
    """Only a review hint for two lone distinctive words, NOT an alias."""
    if len(one) != 1 or len(two) != 1:
        return False
    x, y = next(iter(one)), next(iter(two))
    return (x != y and min(len(x), len(y)) >= 6
            and x[0] == y[0] and x[-2:] == y[-2:]
            and SequenceMatcher(None, x, y).ratio() >= 0.74)


def name_evidence(left: str, right: str) -> dict | None:
    left_terms, right_terms = terms(left), terms(right)
    both = sorted(left_terms & right_terms)
    if not left_terms or not right_terms:
        return None
    if left_terms == right_terms:
        kind = "exact_distinctive_tokens_review_only"
    elif len(both) >= 2:
        kind = "multiple_distinctive_tokens_review_only"
    elif len(both) == 1 and (len(both[0]) >= 4
                             or (len(left_terms) == 1 and len(both[0]) >= 3)):
        kind = "single_distinctive_token_review_only"
    elif not both and orthographic_hint(left_terms, right_terms):
        kind = "possible_spelling_variant_review_only"
    else:
        return None
    return {"evidence": kind, "sharedDistinctiveTokens": both}


def check_cortina(doc: dict) -> list[dict]:
    if (doc.get("releaseChannel") !=
            "FERRATA_CORTINA_OFFICIAL_ARTICLE_IDENTITY_SNAPSHOT_G0_V1"
        or doc.get("qualityGate") != "G0" or len(doc.get("sourceArticles", [])) != 26):
        raise ValueError("Expected the immutable 26-document Cortina G0 source census")
    seen = set()
    for article in doc["sourceArticles"]:
        identity = article.get("sourceId", "")
        slug = identity.removeprefix("cortina:article:")
        if (not identity.startswith("cortina:article:")
            or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug)
            or article.get("sourceUrl") != CORTINA_PREFIX + slug + "/"
            or not article.get("sourceName") or identity in seen
            or article.get("sameAsOsmVerified") is not False
            or article.get("routingAllowed") is not False):
            raise ValueError("Cortina duplicate/invalid identity or G0 gate")
        seen.add(identity)
    return sorted(doc["sourceArticles"], key=lambda x: x["sourceId"])


def reconcile(veneto: dict, cortina: dict) -> dict:
    validate_history(veneto)
    articles = check_cortina(cortina)
    # Reuse the pre-existing, individually documented 2022 four source pair
    # reviews: never change them into sameAs or verified geography.
    reviewed = legal_source_review(veneto, cortina)["documentReviewPairs"]
    known = {(r["regional2022SourceId"], r["tourDocumentSourceId"])
             for r in reviewed}
    if len(known) != 4:
        raise ValueError("Four established 2022↔Cortina review pairs required")
    old = veneto["historical2016"]["rows"]
    amendments = veneto["amendments2022"]["rows"]
    superseded = {x["explicitHistoricalRegistryTarget"]: x["sourceEventId"]
                  for x in amendments if x.get("explicitHistoricalRegistryTarget")}
    if len(old) != 54 or len(amendments) != 8:
        raise ValueError("Incomplete historical/regulatory inventory")
    rows = []
    all_source_ids = set()
    for period, records, id_key in (
        ("2016_historical", old, "sourceRegistryId"),
        ("2022_amendment", amendments, "sourceEventId"),
    ):
        for record in records:
            source_id = record[id_key]
            if source_id in all_source_ids:
                raise ValueError("Duplicate legal identity")
            all_source_ids.add(source_id)
            suggestions = []
            for article in articles:
                evidence = name_evidence(record["nameOriginal"], article["sourceName"])
                manual = (source_id, article["sourceId"]) in known
                if not evidence and not manual:
                    continue
                suggestions.append({
                    "cortinaSourceId": article["sourceId"],
                    "cortinaSourceNameOriginal": article["sourceName"],
                    "cortinaSourceUrl": article["sourceUrl"],
                    "cortinaCategoryOriginal": article["sourceCoarseDifficultyOriginal"],
                    "cortinaSourceTriage": article["triage"],
                    "evidence": ("preexisting_two_official_documents_review_only"
                                 if manual else evidence["evidence"]),
                    "sharedDistinctiveTokens": (
                        evidence["sharedDistinctiveTokens"] if evidence else []),
                    "preexistingCuratedReviewPair": manual,
                    "samePhysicalFerrataVerified": False,
                    "sameAsAtlasVerified": False,
                    "technicalEntryExitVerified": False,
                    "networkConnectivityVerified": False,
                    "publishSemanticAtlasEdge": False,
                    "routingAllowed": False,
                })
            suggestions.sort(key=lambda x: (
                not x["preexistingCuratedReviewPair"], x["cortinaSourceId"]))
            rows.append({
                "legalSourceId": source_id,
                "legalPeriod": period,
                "sourceOriginalName": record["nameOriginal"],
                "sourceMunicipalityOriginal": record["municipalityOriginal"],
                "sourceMountainGroupOriginal": record["mountainGroupOriginal"],
                "sourceStartAsText": record["startAsText"],
                "sourceEndAsText": record["endAsText"],
                "sourceAccessTrailsAsText": record["accessTrailsAsText"],
                "sourceUrl": record.get("sourceUrl") or veneto["historical2016"]["sourceUrl"],
                "legalOperation": record.get("operation", "2016_ferrata_history_only"),
                "explicitHistoricalRegistryTarget": record.get("explicitHistoricalRegistryTarget"),
                "supersededBy2022EventId": superseded.get(source_id),
                "current2026ClassificationEstablished": False,
                "physicalPositionVerified": False,
                "technicalGeometryVerified": False,
                "routingAllowed": False,
                "candidateStatus": (
                    "multiple_document_names_to_review" if len(suggestions) > 1 else
                    "one_document_name_to_review" if suggestions else
                    "no_name_evidence_in_26_cortina_documents"),
                "cortinaDocumentCandidates": suggestions,
            })
    if len(rows) != 62 or len({x["legalSourceId"] for x in rows}) != 62:
        raise ValueError("Full 54+8 batch lost or duplicated legal records")
    found_manual = {
        (row["legalSourceId"], edge["cortinaSourceId"])
        for row in rows for edge in row["cortinaDocumentCandidates"]
        if edge["preexistingCuratedReviewPair"]
    }
    if found_manual != known:
        raise ValueError("Lost or altered established 2022 reviewed crosswalk")
    pair_count = sum(len(x["cortinaDocumentCandidates"]) for x in rows)
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "qualityGate": "G0", "isPublished": False, "seoIndexable": False,
        "routingAllowed": False, "newTechnicalFerrataIdentities": 0,
        "current2026OfficialRegisterReconstructed": False,
        "officialSources": {
            "historical2016": veneto["historical2016"]["sourceUrl"],
            "amendments2022": veneto["amendments2022"]["sourceUrl"],
            "aggregate2026NotNamed": veneto["current2026"]["sourceUrl"],
        },
        "counts": {
            "historicalSourceRowsFullyChecked": 54,
            "amendmentEventsFullyChecked": 8,
            "independentCortinaDocumentsCompared": 26,
            "sourceNameComparisons": 62 * 26,
            "documentReviewPairs": pair_count,
            "legalRowsWithReviewCandidates": sum(bool(x["cortinaDocumentCandidates"]) for x in rows),
            "legalRowsWithoutReviewCandidates": sum(not x["cortinaDocumentCandidates"] for x in rows),
            "curated2022SourcePairsRetained": len(found_manual),
            "verifiedSameAsEdges": 0,
            "newG1": 0, "newG2": 0,
            "verifiedRoutingEdges": 0,
        },
        "legalRows": rows,
        "unmatchedCortinaSourceIds": sorted(
            {x["sourceId"] for x in articles} -
            {c["cortinaSourceId"] for row in rows for c in row["cortinaDocumentCandidates"]}),
        "interpretation": (
            "Complete historical/legal-to-tour document name review. A candidate "
            "is NOT a verified physical ferrata, active regional classification, "
            "technical route, verified municipality location or navigable access. "
            "Cortina documents and Venetian historical administrative names are "
            "different entities; independent geography and identity review is required."
        ),
    }


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=OUT)
    args = p.parse_args()
    path = args.out.resolve()
    if not path.is_relative_to((ROOT / "build").resolve()):
        raise SystemExit("Ferrata G0 crosswalk may write only under build/")
    raw_veneto, raw_cortina = VENETO.read_bytes(), CORTINA.read_bytes()
    output = reconcile(json.loads(raw_veneto), json.loads(raw_cortina))
    output["sourceDigestsSha256"] = {
        "venetoLegalHistory": sha256(raw_veneto).hexdigest(),
        "cortinaArticleIdentities": sha256(raw_cortina).hexdigest(),
    }
    path.mkdir(parents=True, exist_ok=True)
    (path / "review.json").write_text(
        json.dumps(output, ensure_ascii=False, sort_keys=True, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(output["counts"], ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
