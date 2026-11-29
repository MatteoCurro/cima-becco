#!/usr/bin/env python3
"""Read-only CAI job monitor; dispatch only the next bounded evidence stage.

Runs on GitHub Actions schedule from main. No merges, deployment, API bypass,
writes to public/, or speculative G1/G2 promotion.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

REPO = "MatteoCurro/cima-becco"
CAI_BRANCH = "feat/cai-public-directory-map-pilot-20261129"
G0 = "Pilot - CAI all current section IDs keyed G0, 533-source census"
G2 = "Pilot - CAI 533 verified G0 to national G2 handoff"
SITE = "CAI G1 national verified-site evidence pilot"
SITE_WORKFLOW = "cai-national-g1-site-evidence-v1.yml"

def timestamp(run):
    return datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))

def latest(runs, name):
    return next((r for r in sorted(runs, key=timestamp, reverse=True)
                 if r.get("name") == name), None)

def decision(runs, now, g0_held=None):
    """Return an explicit safe next action; never infer success from a green shell."""
    scope = [r for r in runs if r.get("head_branch") in {CAI_BRANCH, "main"}]
    g0_candidates = [r for r in scope if r.get("head_branch") == CAI_BRANCH
                     and r.get("name") == G0]
    g2_candidates = [r for r in scope if r.get("head_branch") == CAI_BRANCH
                     and r.get("name") == G2]
    # A newer redundant G0 re-import may be queued for a long time.
    # Do not discard an independently completed, still auditable 533 G0 run.
    g0 = latest([r for r in g0_candidates if r.get("conclusion") == "success"
                 and r.get("status") == "completed"], G0) or latest(g0_candidates, G0)
    g2 = latest([r for r in g2_candidates if r.get("conclusion") == "success"
                 and r.get("status") == "completed"], G2) or latest(g2_candidates, G2)
    if not g0 or not g2:
        return {"action": "wait", "reason": "CAI G0/G2 runs not both found"}
    if g0.get("status") != "completed" or g2.get("status") != "completed":
        return {"action": "wait", "reason": "CAI prerequisite running", "g0": g0["id"], "g2": g2["id"]}
    if g0.get("conclusion") != "success" or g2.get("conclusion") != "success":
        return {"action": "blocked", "reason": "CAI G0 or G2 quality gate failed",
                "g0": g0["id"], "g2": g2["id"]}
    site = latest([r for r in scope if r.get("name") == SITE], SITE)
    if site:
        if site.get("status") in {"queued", "in_progress", "waiting", "pending", "requested"}:
            return {"action": "wait", "reason": "CAI G1 source verification already running",
                    "site": site["id"]}
        if site.get("conclusion") == "success" and timestamp(site) >= timestamp(g0):
            # A complete source audit is not a complete national catalogue.
            # Recheck held G0 daily; never probe all 533 on every 10-min tick.
            if (isinstance(g0_held, int) and g0_held > 0
                    and now - timestamp(site) >= timedelta(hours=24)):
                return {"action": "dispatch_g1", "g0RunId": str(g0["id"]),
                        "reason": "Daily evidence refresh for remaining G0 identities",
                        "previousSiteRun": site["id"], "g0Held": g0_held}
            return {"action": "complete",
                    "reason": "G1 evidence staged; daily retry if G0 still held",
                    "site": site["id"], "g0Held": g0_held}
        if site.get("conclusion") in {"failure", "cancelled", "timed_out"} \
                and now - timestamp(site) < timedelta(minutes=60):
            return {"action": "blocked", "reason": "Failed G1 evidence probe; hold 60 minutes before retry",
                    "site": site["id"]}
    return {"action": "dispatch_g1", "g0RunId": str(g0["id"]),
            "reason": "533 G0 and G2 handoff successful; independent-site crosscheck due"}

def api(method, path, token, payload=None):
    req = Request("https://api.github.com/repos/" + REPO + path,
                  data=json.dumps(payload).encode() if payload is not None else None,
                  method=method, headers={
                      "Authorization": "Bearer " + token,
                      "Accept": "application/vnd.github+json",
                      "X-GitHub-Api-Version": "2022-11-28",
                      "Content-Type": "application/json",
                      "User-Agent": "CimaBecco-CAI-Source-Progress/1.0"})
    with urlopen(req, timeout=18) as response:
        body = response.read(1_500_001)
        if len(body) > 1_500_000:
            raise ValueError("Excessive GitHub API response")
        return json.loads(body) if body.strip() else {}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    opts = parser.parse_args()
    token = os.environ.get("GITHUB_TOKEN", "")
    if not token:
        raise SystemExit("GITHUB_TOKEN required for GitHub Actions read")
    data = api("GET", "/actions/runs?per_page=100", token)
    runs = data.get("workflow_runs", [])
    if not isinstance(runs, list):
        raise RuntimeError("Malformed workflow runs response")
    # Preserve a pinned, fully audited national snapshot even after GitHub's
    # first 100 recent workflow runs no longer include it (14-day artifacts).
    for run_id, expected in ((46240238608, G0), (46243725850, G2)):
        if not any(r.get("name") == expected and r.get("status") == "completed"
                   and r.get("conclusion") == "success"
                   and r.get("head_branch") == CAI_BRANCH for r in runs):
            pinned = api("GET", "/actions/runs/" + str(run_id), token)
            if (pinned.get("name") == expected and pinned.get("status") == "completed"
                    and pinned.get("conclusion") == "success"):
                runs.append(pinned)
    release = json.loads(Path("public/data/atlas/cai-organizations-v1.json").read_text(encoding="utf-8"))
    audit = release.get("releaseAudit") or {}
    held = audit.get("g0HeldOutsidePublic")
    if (release.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
            or audit.get("sourceG0Count") != 533
            or not isinstance(held, int) or held < 0 or held > 533
            or held + audit.get("g1Noindex", -1) + audit.get("g2Indexable", -1) != 533):
        raise ValueError("Incomplete current CAI G0/G1/G2 accounting")
    # With concurrent importers, 100 general runs can be newer than the
    # last official-site audit. Query that workflow specifically.
    site_runs = api("GET", "/actions/workflows/" + SITE_WORKFLOW + "/runs?per_page=5", token)
    runs.extend(site_runs.get("workflow_runs", []))
    next_action = decision(runs, datetime.now(timezone.utc), g0_held=held)
    if next_action["action"] == "dispatch_g1":
        # A green run is insufficient: the actual 533-identity artifact must
        # still be downloadable. Validate before queuing 11 source checks.
        artifact_data = api("GET", "/actions/runs/" + next_action["g0RunId"] + "/artifacts", token)
        has_full_source = any(
            a.get("name") == "cai-current-533-g0-national-qa-and-g2-gaps"
            and a.get("expired") is False
            for a in artifact_data.get("artifacts", [])
        )
        if not has_full_source:
            next_action = {"action": "blocked",
                           "reason": "Verified G0 artifact missing/expired; do not dispatch",
                           "g0RunId": next_action["g0RunId"]}
    print(json.dumps(next_action, ensure_ascii=False))
    if next_action["action"] == "dispatch_g1" and not opts.dry_run:
        api("POST", "/actions/workflows/" + SITE_WORKFLOW + "/dispatches",
            token, {"ref": "main", "inputs": {"g0_run_id": next_action["g0RunId"]}})
        print("Dispatched G1 independent-site evidence pilot; no release or SEO.")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as output:
            output.write("### CAI nazionale — progress watch\n\n" +
                         "```json\n" + json.dumps(next_action, ensure_ascii=False, indent=2) +
                         "\n```\n")
    # Important: blocked prerequisites do not fail all nightly imports.

if __name__ == "__main__":
    main()
