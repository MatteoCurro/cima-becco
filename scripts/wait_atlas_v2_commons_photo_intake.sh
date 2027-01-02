#!/usr/bin/env bash
set -euo pipefail

# The checkout SHA is the source of truth for push, schedule and dispatch.
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
marker=.github/atlas-v2-commons-photo-intake-trigger.json
if [[ ! -f "$marker" ]]; then
  echo "No Commons intake marker in this checkout."
  exit 0
fi
# Path-scoped commit lookup avoids deep checkout or GitHub commit-file limits.
# API failures and malformed responses deliberately stop the publisher.
marker_sha="$(
  timeout 30s gh api --method GET "repos/$GITHUB_REPOSITORY/commits" \
    -f sha="$GITHUB_SHA" -f path="$marker" -f per_page=1 |
  jq -er 'if type == "array" and length == 1 then .[0].sha | select(type=="string" and test("^[0-9a-f]{40}$")) else error("invalid marker history") end'
)"
if [[ "$marker_sha" != "$GITHUB_SHA" ]]; then
  echo "Checkout is not the Commons intake marker commit."
  exit 0
fi
deadline=$((SECONDS+1400))
while (( SECONDS < deadline )); do
  response="$(
    timeout 30s gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/atlas-v2-commons-photo-intake.yml/runs" \
      -f head_sha="$GITHUB_SHA" -f branch=main -f event=push -f per_page=100
  )"
  # Recheck exact event/SHA/branch independently of REST filter. The newest run
  # must succeed; an older success cannot unblock a newer failed/re-running run.
  result="$(
    jq -er --arg sha "$GITHUB_SHA" '
      if (.workflow_runs|type)!="array" or (.total_count|type)!="number" or .total_count>100 then error("invalid/ambiguous workflow result") else
        [.workflow_runs[] | select(.head_sha==$sha and .head_branch=="main" and .event=="push")]
        | sort_by(.run_number,.run_attempt) | last
        | if .==null then "missing"
          elif (.id|type)!="number" or (.status|type)!="string" then error("invalid run")
          elif .status=="completed" and .conclusion=="success" then "success:"+(.id|tostring)
          elif .status=="completed" then "failure:"+(.id|tostring)
          else "pending:"+(.id|tostring) end
      end' <<<"$response"
  )"
  case "$result" in
    success:*) echo "Commons intake completed successfully (run ${result#*:})."; exit 0 ;;
    failure:*) echo "::error::Commons intake did not succeed (run ${result#*:}); stopping before plan."; exit 1 ;;
    pending:*|missing) echo "Waiting for same-commit Commons intake." ;;
    *) echo "::error::Invalid Commons intake result."; exit 1 ;;
  esac
  sleep 20
done
echo "::error::Timed out waiting for exact Commons intake; publisher did not start."
exit 1
