#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/atlas-v2-shadow/baseline
pinned=76b6fd8f1d468e1c94fd63352e5fc26799666edd
git fetch --no-tags --depth=1 origin "$pinned"
# The canonical baseline is reproducible from an immutable Git revision, not an expiring Actions artifact.
tmp="$(mktemp -d)"
trap 'git worktree remove --force "$tmp" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
git worktree add --detach "$tmp" "$pinned" >/dev/null
(
 cd "$tmp"
 export SITE_URL=https://www.cimabecco.it VITE_SITE_URL=https://www.cimabecco.it VITE_BASE=/
 export VITE_EDITORIAL_ADMIN_ENABLED=true VITE_ATLAS_GENERIC_CMS_ENABLED=true
 npm ci --no-audit --no-fund >/dev/null
 bash scripts/stage_trail_area_pages_v1.sh
 npm run build >/tmp/atlas-v2-baseline-build.log 2>&1 || { tail -30 /tmp/atlas-v2-baseline-build.log; exit 1; }
)
cp -a "$tmp/dist/data/." build/atlas-v2-shadow/baseline/
test -f build/atlas-v2-shadow/baseline/atlas/editorial-catalog-v1.json

# Typed extension: deterministic empty source catalog; no change to the pinned legacy baseline.
printf '%s\n' '{"schema":"cimabecco.c2c-verified-routes.v1","rows":[]}' > build/atlas-v2-shadow/baseline/atlas/c2c-verified-routes-v1.json
