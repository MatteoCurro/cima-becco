# Cima Becco — OpenClimbing photo-topo: import, review, authoring

**Scope:** photography of crags/sectors and lines of individual climbing routes on photographs. **Status:** isolated implementation branch; no automated promotion of G0 or modified production catalogue. Follow `AGENTS.md` and canonical §§1,13–18,30–32 of `docs/MODELLO_METADATI_E_LAYOUT.md`.

## Why this source matters

OpenClimbing indexes climbing entities from OpenStreetMap and displays `wikimedia_commons:path` polylines over specific Wikimedia Commons photographs. Its SQLite export **is an OSM-derived source, not an independent catalogue**. Cima Becco already imports Italy's OSM entities with `scripts/import_openclimbing_sqlite_routes_v1.py` and `scripts/import_openclimbing_inventory_g0_v1.py`; never re-create or merge existing routes by matching a similar name or coordinates.

A photo-topo is a **pair of an exact Wikimedia photograph and 2D annotations**. Its normalized 0–1 points cannot be rendered over a different photograph, Street View panorama or map, even of the same rock. Protection markers record what OSM contributors drew, **not safety certificates**.

## Implementation phases

| Phase | Scope | Implemented in this branch |
|---|---|---|
| A. Source inventory | Reuse the existing official SQLite downloader; extract Italian `route` / `route_bottom` photo slots and corresponding `:path` tags, count valid photos and routes, hold candidates as G0 | `scripts/import_openclimbing_photo_topos_v1.py`, audit-only workflow |
| B. Identity and rights | Match only explicit OSM ID to manually approved existing curated route ID; verify Commons author, actual license and original URL; fail closed | `scripts/materialize_climbing_photo_topos_v1.py` |
| C. Photo-topo viewer | Overlay route polylines, dotted intervals, B/A/P/S/U markers on the exact original image; selectable routes, deep links, mobile layout | `src/components/ClimbingPhotoTopos.tsx` + `src/lib/climbingPhotoTopos.ts` |
| D. Authoring preparation | Encode/decode OSM point notation; internal-only draft drawing (not mounted publicly); link directly to upstream editor for full editing | `src/lib/climbingTopoPath.ts` + `src/components/ClimbingTopoDraftEditor.tsx` |
| E. Review/backfill | Check real Italian coverage, manually link confirmed G1 routes, publish approved manifests incrementally, centralize media attribution | **Pending actual approved crosswalk and verified photographs** |
| F. Photo acquisition | Additional correctly oriented licensed images from Commons, Panoramax and Mapillary for crags with no source topo; independent of route annotations | Not implemented yet |

## Acquire and audit without publishing

Run on a runner with Internet access, or use GitHub Actions `climbing-photo-topos-g0-v1.yml` (manual dispatch; also PR validation). Source is downloaded into `build/`, not `public/`.

```bash
python - <<'PY'
from pathlib import Path
from scripts.import_openclimbing_sqlite_routes_v1 import fetch_sqlite
print(fetch_sqlite(Path("build/climbing-topos/openclimbing.sqlite")))
PY
python scripts/import_openclimbing_photo_topos_v1.py \
  --sqlite build/climbing-topos/openclimbing.sqlite --minimum 1000 \
  --output build/climbing-topos/openclimbing-candidates.json \
  --audit-output build/climbing-topos/audit.json
python -m unittest discover -s tests -p test_openclimbing_photo_topos_v1.py -v
npm run typecheck && npm run test && npm run build
```

The workflow additionally generates a stand-alone **`review.html`** with photo-by-photo overlays and the exact OSM IDs. Open it locally from the `climbing-photo-topo-italy-review-candidates` Actions artifact to review visual alignment before manually approving any crosswalk. Images load remotely from Commons in the reviewer's browser, and are not archived in GitHub. **This is a public repository:** Actions artifacts can be accessible to people with appropriate GitHub access; they contain only public OSM source data, never private moderator notes, tokens or unpublished user submissions.

The G0 manifest records `photos[].commonsFile` and `routes[].sourceRouteId`, exact per-photo `points`, original `gradeReported` and `sourcePathTag`; source-only `approvedForPublic=false` and `seoIndexable=false`. Candidate artifacts are retained for **14 days**, with no automatic Git commit or Pages deploy. They are NOT included in `dist`.

For a full quantitative report, count source photos, distinct routes with topo, sector/area identity evidence, duplicate references, invalid paths, Commons rights coverage and how many original OSM route IDs can be mapped to a vetted Cima Becco G1 ID. Do not state coverage until the audit runs. A photo-topo *exists* only when the same Commons file and path coexist on one OSM climbing route.

## Approval contract

After inspecting an actual candidate, create **privately reviewed** `build/climbing-topos/approved-crosswalk.json` with:

```json
{
  "schema": "cimabecco.climbing-photo-topos-crosswalk.v1",
  "approvals": [
    {
      "curatedRouteId": "cragguide:EXAMPLE_VERIFIED_ROUTE",
      "osmRouteId": "osm:node:123456789",
      "commonsFile": "EXAMPLE_VERIFIED_PHOTO.jpg",
      "matchedBy": "manual-review",
      "evidenceUrl": "https://www.openstreetmap.org/node/123456789",
      "reviewedAt": "2026-11-30",
      "media": {
        "author": "Verified author",
        "license": "CC-BY-SA-4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        "sourcePageUrl": "https://commons.wikimedia.org/wiki/File:EXAMPLE_VERIFIED_PHOTO.jpg",
        "reviewedAt": "2026-11-30"
      }
    }
  ]
}
```

**Example placeholders are not approvals.** For production, the exact OSM photo/route must exist in candidates, the approved Cima Becco ID must already exist among published G1 `kind=route` entries, and an editor must confirm the physical route association using evidence beyond similarity. Check that image is the correct rock and that it has compatible rights. A duplicate, contradictory parent, or uncertain image remains in review.

Then:

```bash
python scripts/materialize_climbing_photo_topos_v1.py \
 --candidates build/climbing-topos/openclimbing-candidates.json \
 --crosswalk build/climbing-topos/approved-crosswalk.json \
 --curated public/data/atlas/climbing-curated-public-v1.json \
 --output public/data/atlas/climbing-photo-topos-approved-v1.json
```

The **only public input** consumed by the G1 gallery is `climbing-photo-topos-approved-v1.json`. If absent, photo-topo UI is absent, not substituted with arbitrary imagery or G0 items. The original photo/author/license, individual route and path source remain in the manifest. `scripts/build_source_credits.mjs` adds shown media to the existing central `/fonti-e-crediti/` index. Existing vetted routes, parents, technical facts, URLs and quality gates must not change.

## Format and authoring

- Tag `wikimedia_commons` / `wikimedia_commons:2` etc supplies the **specific** Commons photograph; `wikimedia_commons:path` / `wikimedia_commons:2:path` supplies that photo's **specific route polyline**.
- Coordinates are **normalized x,y image fractions** (0..1); `|` delimits points.
- Suffix `B` bolt, `A` anchor, `P` piton, `S` sling, `U` unfinished; `:` after a point makes the following segment dotted.
- Do not convert `B` counts to recommended quickdraws, or `A` into a promise of safe anchors.
- The code includes a local-only click-to-add-points draft and encoder. It is **not mounted in the production navigation**, and neither stores an admin draft nor writes back to OSM. Build a private moderated CRUD process separately. The feature-complete editor already exists at `https://openclimbing.org/it/<osmType>/<osmId>`; link to it in the draft UI until an internal editor can meet the same standards.

## Reuse and intellectual-property boundary

OpenClimbing is GPL-3.0 software (see its `LICENSE.txt`). Cima Becco's own code is MIT. This integration **studies and consumes the public OSM data representation and uses the upstream editor by link**; it does not copy the GPL React implementation into the MIT tree. Directly incorporating that GPL editor would require a separate compatible licensing/distribution decision, including the copyleft implications. OSM data is ODbL; each Wikimedia file has **its own** Commons license and individual attribution and share-alike requirements. Source of data: https://github.com/jvaclavik/openclimbing ; tag specification: https://wiki.openstreetmap.org/wiki/Key:wikimedia_commons:path.

## Release gates

1. Python tests, TS typecheck, Vitest, Vite build, and existing climbing G1 UI regressions are green.
2. G0 audit records confirmed actual Italian counts (without guessing them).
3. Every G1 route/photo pair has an approved exact-identity crosswalk; no `cragguide`/OSM equivalence by name or distance.
4. Each displayed Commons image has validated author/license/URL; central credits generated.
5. Manual desktop/mobile image aspect and overlay alignment checks, route selection, full screen (later), photo loading fallback and route deep links are correct.
6. No route-facts, parentage, source importer, sitemap/SEO or other vertical is changed implicitly.
