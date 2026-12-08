# Cima Becco — archivio relazionale alpinismo v1 (staging)

Compatible with canonical metadata/layout dictionary §§1, 17, 21, without changing production. Single reproducible artifact; immutable source snapshots. Seven GitHub Actions source artifacts and the checksum-verified original historical lot 04. Inputs, source and field provenance, source licence, original values, qualifiers and alternatives retained. Prior raw API caches remain in their original artifacts; selected source JSON is bundled.

## Model
- entities: person:QID, peak:QID, route:c2c:ID, waypoint:c2c:ID, historical archive IDs and untyped external references. Identity does not depend on slug. Existing person:QID preserved; crosswalks are candidates not automatic merges. A waypoint is not an authoritative peak/hut or route GPX.
- identifiers and aliases: source scoped, unique identifiers; names are not identity.
- facts: sourceId, sourceUrl via join, source value/units, statement ID, raw qualifiers/references, method, confidence, timestamps. Multiple source values retained; facts_alternatives view lists disagreement or variation without choosing a winner.
- events/event_evidence/participants: source-specific historical evidence, exact dates/precision or uncertain year candidates. Candidate cluster keys only suggest duplicate groups with same subject/type/date/precision, never collapse facts from different sources. Explicitly separate route opening, first summit, recorded earlier possible, free, winter, solo and unspecified. Name mention is not a verified first ascender. Preserve 250 original events/609 attributed participant rows exactly, including blocked event and source notes.
- relations and crosswalk: typed edges, source/target stable ID, provenance, explicit candidate status. Source-associated waypoints do not mean access, reached summit or crossing. P19 exact place, municipality only existing verified P635 candidate. No automatic account links or claims.
- media: licence, authorship, source, original binary hash and local archive file where available, review flag. Preserve previous binary photos; fetch up to 60 additional licence/subject-flagged references, no automatic avatar.
- review_queue: ambiguity/conflicts, missing attribution, unresolved participants. All entities and events non-indexable/non-publishable. G0/G1 staging only; existing G2 unaffected.
- inputs: run/artifact IDs and source reports.
- SQLite FK enforcement, indexes for person and subject timeline, reverse relations, candidate event groups, facts alternatives, co-participation candidates (NOT confirmed rope teams); JSONL + CSV mirrors. Schema supports future static JSON adapters, not a replacement for live community/Supabase.

## Macro acquisition
Complete the 3,169 already listed source route candidates by downloading the missing 1,369 details; reuse prior 1,800 details and cache. Retain technical data in original scales. Build unified archive with no deploy, no main merge, no PR. The user can later approve integration after reviewing quality and deduplication. No arbitrary full catalogue extrapolation. Pipeline is read-only except artifact storage. Source text and media still subject to licence and author/version review. Do not equate G1 archive candidate with G2 publication.
