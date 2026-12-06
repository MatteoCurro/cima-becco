#!/usr/bin/env bash
# Stage the versioned sample for the subsequent Pages build, never in public/.
set -euo pipefail

: "${RUNNER_TEMP:?temporary directory required}" "${GITHUB_ENV:?environment output required}"
enabled="$(node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const { enabled } = JSON.parse(readFileSync("config/trail-area-pilot.json", "utf8"));
  if (typeof enabled !== "boolean") throw new Error("trail-area-pilot.json must contain a boolean enabled");
  console.log(enabled);
')"

# Abruzzo stays out of Pages, irrespective of any repository/local variables.
if [[ "$enabled" == false ]]; then
  printf '%s\n' VITE_TRAIL_AREA_PILOT=false VITE_TRAIL_REGION_NETWORK_PILOT=false >> "$GITHUB_ENV"
  printf '%s\n' 'Ricerca per zona: build ordinario, nessun campione.'
  exit 0
fi

stage="$(mktemp -d "$RUNNER_TEMP/cima-trail-area.XXXXXX")"
node scripts/stage_trail_search_index_v1.mjs public/data "$stage/index"
node scripts/stage_trail_search_pilot_v1.mjs public/data "$stage/index" "$stage/pilot"
printf '%s\n' VITE_TRAIL_AREA_PILOT=true VITE_TRAIL_REGION_NETWORK_PILOT=false \
  "CB_TRAIL_PILOT_PACK=$stage/pilot" >> "$GITHUB_ENV"
