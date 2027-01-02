#!/usr/bin/env bash
# No network, actual GitHub auth, DB, or repository writes.
set -euo pipefail
script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/wait_atlas_v2_commons_photo_intake.sh"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cd "$temp"
mkdir -p bin .github
touch .github/atlas-v2-commons-photo-intake-trigger.json
cat > bin/git <<'MOCK'
#!/bin/bash
echo "$GITHUB_SHA"
MOCK
cat > bin/sleep <<'MOCK'
#!/bin/bash
exit 0
MOCK
cat > bin/gh <<'MOCK'
#!/bin/bash
set -euo pipefail
case "$*" in
  *"/commits"*)
    if [[ "$CASE" = not-marker ]]; then printf '[{"sha":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}]'; else printf '[{"sha":"%s"}]' "$GITHUB_SHA"; fi;;
  *"/runs"*)
    case "$CASE" in
      api-error) exit 2 ;;
      failure) printf '{"total_count":1,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":2,"run_attempt":1,"status":"completed","conclusion":"failure"}]}' "$GITHUB_SHA";;
      wrong-latest|pending)
        if [[ ! -f "$TEST_COUNT" ]]; then
           touch "$TEST_COUNT"
           if [[ "$CASE" = wrong-latest ]]; then printf '{"total_count":1,"workflow_runs":[{"head_sha":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","head_branch":"main","event":"push","id":8,"run_number":1,"run_attempt":1,"status":"completed","conclusion":"success"}]}'; else printf '{"total_count":1,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":2,"run_attempt":1,"status":"in_progress","conclusion":null}]}' "$GITHUB_SHA"; fi
        else printf '{"total_count":1,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":2,"run_attempt":1,"status":"completed","conclusion":"success"}]}' "$GITHUB_SHA";fi;;
      missing)
        if [[ ! -f "$TEST_COUNT" ]]; then touch "$TEST_COUNT"; printf '{"total_count":0,"workflow_runs":[]}'; else printf '{"total_count":1,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":2,"run_attempt":1,"status":"completed","conclusion":"success"}]}' "$GITHUB_SHA";fi;;
      duplicate)
        printf '{"total_count":2,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":10,"run_number":2,"run_attempt":1,"status":"completed","conclusion":"failure"},{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":1,"run_attempt":1,"status":"completed","conclusion":"success"}]}' "$GITHUB_SHA" "$GITHUB_SHA";;
      malformed) printf '{"message":"bad"}';;
      *) printf '{"total_count":1,"workflow_runs":[{"head_sha":"%s","head_branch":"main","event":"push","id":9,"run_number":2,"run_attempt":1,"status":"completed","conclusion":"success"}]}' "$GITHUB_SHA";;
    esac;;
    *) exit 99 ;;
esac
MOCK
chmod +x bin/*
export PATH="$PWD/bin:$PATH" GITHUB_SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa GITHUB_REPOSITORY=test/repo TEST_COUNT="$PWD/count"
for CASE in not-marker success failure api-error pending missing wrong-latest duplicate malformed; do
  export CASE
  rm -f "$TEST_COUNT"
  result=0
  out="$(bash "$script" 2>&1)" || result=$?
  case "$CASE" in failure|api-error|duplicate|malformed) test $result -ne 0;; *) test $result -eq 0;; esac || exit 1
  case "$CASE" in pending|missing|wrong-latest) grep -q 'Waiting' <<< "$out" || exit 1;; esac
  printf '%-14s exit=%s %s\n' "$CASE" "$result" "$out"
done
