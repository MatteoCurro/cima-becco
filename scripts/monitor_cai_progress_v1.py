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
G0_RENEW = "CAI 533 official G0 renewable snapshot"
G0_RENEW_WORKFLOW = "cai-national-g0-source-refresh-v1.yml"
G2_AUDIT = "CAI G2 official history and board national audit"
G2_AUDIT_WORKFLOW = "pilot-cai-g2-history-board-national-v1.yml"
G1_REFRESH_HOURS = 6
G2_REFRESH_HOURS = 4

def timestamp(run):
    return datetime.fromisoformat(run["created_at"].replace("Z", "+00:00"))

def latest(runs, name):
    return next((r for r in sorted(runs, key=timestamp, reverse=True)
                 if r.get("name") == name), None)

def decision(runs, now, g0_held=None, g1_noindex=None):
    """Choose one durable bounded stage per tick; G0/G1/G2 remain fail-closed."""
    scope = [r for r in runs if r.get("head_branch") in {CAI_BRANCH, "main"}]
    # A fresh renewable G0 snapshot replaces the soon-to-expire original
    # artifact. Never choose an unfinished refresh over a known good snapshot.
    successful_g0 = [r for r in scope if r.get("name") in {G0, G0_RENEW}
                     and r.get("status") == "completed"
                     and r.get("conclusion") == "success"
                     and (r.get("head_branch") == "main" or r.get("name") == G0)]
    g0_candidates = [r for r in scope if r.get("name") in {G0, G0_RENEW}]
    g0 = max(successful_g0, key=timestamp, default=None) or max(
        g0_candidates, key=timestamp, default=None)
    g2_candidates = [r for r in scope if r.get("head_branch") == CAI_BRANCH
                     and r.get("name") == G2]
    g2 = latest([r for r in g2_candidates if r.get("conclusion") == "success"
                 and r.get("status") == "completed"], G2) or latest(g2_candidates, G2)
    if not g0 or not g2:
        return {"action": "wait", "reason": "CAI G0/G2 source gates not both found"}
    if g0.get("status") != "completed" or g2.get("status") != "completed":
        return {"action": "wait", "reason": "CAI prerequisite running", "g0": g0["id"], "g2": g2["id"]}
    if g0.get("conclusion") != "success":
        return {"action": "blocked", "reason": "CAI G0 source quality gate failed",
                "g0": g0["id"], "g2": g2["id"]}
    if g2.get("conclusion") != "success":
        return {"action": "blocked", "reason": "CAI source G2 handoff quality gate failed",
                "g0": g0["id"], "g2": g2["id"]}
    site = latest([r for r in scope if r.get("name") == SITE], SITE)
    if site:
        if site.get("status") in {"queued", "in_progress", "waiting", "pending", "requested"}:
            return {"action": "wait", "reason": "CAI G1 site verification already running",
                    "site": site["id"]}
        if (site.get("conclusion") in {"failure", "cancelled", "timed_out"}
                and now - timestamp(site) < timedelta(minutes=90)):
            return {"action": "blocked", "reason": "G1 failed; back off 90 minutes",
                    "site": site["id"]}
    # Daily re-scan was too slow. With 11 bounded shards every six hours
    # can improve all unverified identities while retaining site-level limits.
    due = (not site or site.get("conclusion") != "success"
           or timestamp(site) < timestamp(g0)
           or (isinstance(g0_held, int) and g0_held > 0
               and now - timestamp(site) >= timedelta(hours=G1_REFRESH_HOURS)))
    if due and g0_held != 0:
        return {"action": "dispatch_g1", "g0RunId": str(g0["id"]),
                "reason": "Bounded six-hour G1 evidence refresh",
                "previousSiteRun": site["id"] if site else None, "g0Held": g0_held}
    # G2 cannot depend only on a new G1 commit. Many G1 sites acquire new
    # documented histories or boards without ever changing their G1 identity.
    if isinstance(g1_noindex, int) and g1_noindex > 0:
        audit = latest([r for r in scope if r.get("name") == G2_AUDIT], G2_AUDIT)
        if audit:
            if audit.get("status") in {"queued", "in_progress", "waiting", "pending", "requested"}:
                return {"action": "wait", "reason": "G2 historical evidence audit already running",
                        "g2Audit": audit["id"]}
            if (audit.get("conclusion") in {"failure", "cancelled", "timed_out"}
                    and now - timestamp(audit) < timedelta(minutes=90)):
                return {"action": "blocked", "reason": "G2 audit failed; back off 90 minutes",
                        "g2Audit": audit["id"]}
        if (not audit or audit.get("conclusion") != "success"
                or now - timestamp(audit) >= timedelta(hours=G2_REFRESH_HOURS)):
            return {"action": "dispatch_g2", "reason": "Four-hour G2 evidence refresh",
                    "previousG2Audit": audit["id"] if audit else None,
                    "g1Noindex": g1_noindex}
    return {"action": "complete", "reason": "All due bounded stages completed",
            "site": site["id"] if site else None, "g0Held": g0_held, "g1Noindex": g1_noindex}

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
    for workflow in (SITE_WORKFLOW, G2_AUDIT_WORKFLOW, G0_RENEW_WORKFLOW):
        recent = api("GET", "/actions/workflows/" + workflow + "/runs?per_page=5", token)
        runs.extend(recent.get("workflow_runs", []))
    now = datetime.now(timezone.utc)
    next_action = decision(runs, now, g0_held=held,
                           g1_noindex=audit["g1Noindex"])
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
            renewal = latest([r for r in runs if r.get("name") == G0_RENEW], G0_RENEW)
            if renewal and renewal.get("status") in {"queued", "in_progress", "waiting", "pending", "requested"}:
                next_action = {"action": "wait", "reason": "Renewable G0 snapshot is running",
                               "renewal": renewal["id"]}
            elif (renewal and renewal.get("conclusion") in {"failure", "cancelled", "timed_out"}
                  and now - timestamp(renewal) < timedelta(minutes=90)):
                next_action = {"action": "blocked", "reason": "G0 refresh failed; back off 90 minutes",
                               "renewal": renewal["id"]}
            else:
                next_action = {"action": "dispatch_g0",
                               "reason": "Current 533-source artifact expired; recheck official G0",
                               "expiredRun": next_action["g0RunId"]}
    print(json.dumps(next_action, ensure_ascii=False))
    if next_action["action"] == "dispatch_g1" and not opts.dry_run:
        api("POST", "/actions/workflows/" + SITE_WORKFLOW + "/dispatches",
            token, {"ref": "main", "inputs": {"g0_run_id": next_action["g0RunId"]}})
        print("Dispatched bounded G1 evidence; downstream stages must approve publication.")
    if next_action["action"] == "dispatch_g2" and not opts.dry_run:
        api("POST", "/actions/workflows/" + G2_AUDIT_WORKFLOW + "/dispatches",
            token, {"ref": "main"})
        print("Dispatched independently sourced G2 history/board audit.")
    if next_action["action"] == "dispatch_g0" and not opts.dry_run:
        api("POST", "/actions/workflows/" + G0_RENEW_WORKFLOW + "/dispatches",
            token, {"ref": "main"})
        print("Dispatched official G0 renewal with 533-source audit only.")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as output:
            output.write("### CAI nazionale — progress watch\n\n" +
                         "```json\n" + json.dumps(next_action, ensure_ascii=False, indent=2) +
                         "\n```\n")
    # Important: blocked prerequisites do not fail all nightly imports.

if __name__ == "__main__":
    main()
