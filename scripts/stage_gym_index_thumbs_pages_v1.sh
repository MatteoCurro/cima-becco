#!/usr/bin/env bash
# Stage only derivatives and the compact client manifest, never the audit or originals.
set -euo pipefail

dist="${1:?built Pages output required}"
[[ -f "$dist/index.html" && -d "$dist/data/atlas" && -d "$dist/media" ]]
[[ ! -e "$dist/data/atlas/gym-index-thumbs-v1.json" && ! -e "$dist/media/gyms-thumbs" ]]

tmp="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/cima-gym-thumbs.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
node scripts/plan_gym_index_thumbs_v1.mjs >"$tmp/plan.json"
python scripts/stage_gym_index_thumbs_v1.py --plan "$tmp/plan.json" --public public --out "$tmp/out"
if [[ -d "$tmp/out/media/gyms-thumbs" ]]; then
  mv -- "$tmp/out/media/gyms-thumbs" "$dist/media/"
fi
mv -- "$tmp/out/data/atlas/gym-index-thumbs-v1.json" "$dist/data/atlas/"
