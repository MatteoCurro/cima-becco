#!/usr/bin/env python3
"""Reconcile G2 official feed metadata without changing identity, SEO or history."""
from __future__ import annotations
import argparse
from copy import deepcopy
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
from urllib.parse import urlparse

try:
    from scripts.enrich_cai_history_board_g2_v1 import site_scope
except ModuleNotFoundError:
    from enrich_cai_history_board_g2_v1 import site_scope

SHARD="CAI_G2_OFFICIAL_FEED_SHARD_V1"
AGGREGATE="CAI_G2_OFFICIAL_FEED_REVIEW_V1"


def reconcile(release, shards):
    if (release.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2"
            or release.get("isPublished") is not True
            or not isinstance(release.get("entities"),list)):
        raise ValueError("Only already published verified CAI G2 can be augmented")
    g2={x["organizationId"]:x for x in release["entities"]
        if x.get("quality",{}).get("gate")=="G2"}
    if len(g2)<3:
        raise ValueError("G2 baseline missing")
    observed={}
    for shard in shards:
        if (shard.get("schemaVersion")!=SHARD
                or shard.get("sourceOnly") is not True
                or shard.get("publicationAuthorized") is not False
                or shard.get("calendarEventsAuthorized") is not False
                or shard.get("sourceCount") != len(shard.get("records",[]))):
            raise ValueError("Invalid CAI G2 feed shard")
        for rec in shard["records"]:
            oid=rec.get("organizationId")
            if oid not in g2 or oid in observed:
                raise ValueError("G2 official feed identity duplicate or unverified")
            observed[oid]=rec
    if set(observed)!=set(g2):
        raise ValueError("Incomplete official feed audit coverage")
    accepted, stats=[], {"g2Covered":len(g2),"feedsVerified":0,"postsAccepted":0,"unavailable":0}
    for oid in sorted(g2):
        row=observed[oid]
        if row.get("record") is None:
            stats["unavailable"]+=1
            continue
        data=row["record"]
        home=g2[oid].get("verifiedHomepage",{}).get("url")
        if (row.get("status")!="official_feed_verified"
                or data.get("organizationId")!=oid
                or not site_scope(home,data.get("sourceSite"))
                or not site_scope(home,data.get("feedUrl"))
                or not isinstance(data.get("posts"),list)
                or len(data["posts"])>20):
            raise ValueError("Verified G2 feed provenance or item count missing")
        for post in data["posts"]:
            at=post.get("publishedAt")
            try:
                day=datetime.fromisoformat(at.replace("Z","+00:00"))
            except (AttributeError,ValueError):
                raise ValueError("Feed item requires dated official publication")
            if (not day.tzinfo or day > datetime.now(timezone.utc)
                    or not site_scope(home,post.get("sourceUrl"))
                    or post.get("organizerOrganizationId")!=oid
                    or post.get("sourceMethod")!="official_feed_metadata"
                    or post.get("feedSourceUrl")!=data.get("feedUrl")
                    or post.get("category") not in {"news","course_announcement","activity_announcement"}
                    or not isinstance(post.get("title"),str)
                    or not 5<=len(post["title"].strip())<=180
                    or post.get("startsAt") or post.get("endsAt")):
                raise ValueError("Feed item does not prove date, source or organizer")
        accepted.append(deepcopy(data))
        stats["feedsVerified"]+=1
        stats["postsAccepted"]+=len(data["posts"])
    return {
        "snapshot":{"schemaVersion":AGGREGATE,
                    "sourceReleaseGeneratedAt":release.get("generatedAt"),
                    "g2Identities":sorted(g2),
                    "records":accepted,
                    "calendarEventCreationAllowed":False,
                    "mediaCopyAllowed":False,
                    "publicationAuthorized":False},
        "report":{"schemaVersion":AGGREGATE,
                  "checkedAt":datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  **stats,
                  "unverifiedOrUnavailable":len(g2)-stats["feedsVerified"],
                  "postCountDoesNotMeanCourseDates":True,
                  "publishAllowed":False},
    }


def apply_board_items(current, snapshot):
    if (current.get("releaseChannel")!="CAI_ORGANIZATIONS_G1_G2"
            or current.get("isPublished") is not True
            or snapshot.get("schemaVersion")!=AGGREGATE
            or snapshot.get("publicationAuthorized") is not False
            or snapshot.get("calendarEventCreationAllowed") is not False):
        raise ValueError("Invalid published CAI or nonpublic feed snapshot")
    if not isinstance(current.get("entities"),list):
        raise ValueError("CAI entities missing")
    old=current.get("releaseAudit") or {}
    if (old.get("sourceG0Count")!=533
            or old.get("g1Noindex",0)+old.get("g2Indexable",0)+old.get("g0HeldOutsidePublic",0)!=533):
        raise ValueError("CAI G0 identities did not survive complete accounting")
    all_records={r["organizationId"]:r for r in current["entities"]}
    if len(all_records)!=len(current["entities"]):
        raise ValueError("Duplicate current CAI identities")
    result=deepcopy(current)
    by_id={r["organizationId"]:r for r in result["entities"]}
    total_added=0
    feeds_used=0
    seen_ids=set()
    for feed in snapshot.get("records",[]):
        oid=feed.get("organizationId")
        org=by_id.get(oid)
        if oid in seen_ids or org is None:
            raise ValueError("Stale or duplicate G2 feed source")
        seen_ids.add(oid)
        home=(org.get("verifiedHomepage") or {}).get("url")
        if (org.get("quality",{}).get("gate")!="G2"
                or org.get("quality",{}).get("seoIndexable") is not True
                or not site_scope(home,feed.get("feedUrl"))):
            # A site from an earlier G2 snapshot may have changed; reject all.
            raise ValueError("Feed attached to unverified or downgraded G2 organization")
        current_items=org.get("boardItems") or []
        if not isinstance(current_items,list):
            raise ValueError("Malformed previously published CAI board")
        saved={p.get("sourceUrl"):p for p in current_items
               if isinstance(p,dict) and isinstance(p.get("sourceUrl"),str)}
        if len(saved)!=len(current_items):
            raise ValueError("Previously published board items duplicated or malformed")
        for post in feed.get("posts",[]):
            if (post.get("organizerOrganizationId")!=oid
                    or post.get("sourceMethod")!="official_feed_metadata"
                    or post.get("feedSourceUrl")!=feed.get("feedUrl")
                    or post.get("category") not in {"news","course_announcement","activity_announcement"}
                    or not site_scope(home,post.get("sourceUrl"))
                    or not post.get("publishedAt") or not post.get("checkedAt")
                    or not 5<=len(str(post.get("title","")).strip())<=180):
                raise ValueError("Feed source provenance lost during publication")
            if post["sourceUrl"] in saved:
                continue
            item={
                "id":"board:"+oid+":"+sha256(post["sourceUrl"].encode()).hexdigest()[:24],
                "organizerOrganizationId":oid,
                "category":post["category"],
                "title":post["title"].strip(),
                "sourceUrl":post["sourceUrl"],
                "publishedAt":post["publishedAt"],
                "publishedOn":None,"datePrecision":"datetime",
                "startsAt":None,"endsAt":None,
                "checkedAt":post["checkedAt"],
                "status":"source_reported_unverified_current",
                "shortSummary":None,"heroMedia":None,
                "sourceMethod":"official_feed_metadata"
            }
            saved[post["sourceUrl"]]=item
            total_added+=1
        org["boardItems"]=sorted(saved.values(),key=lambda x:x.get("publishedAt") or x.get("publishedOn") or "",reverse=True)
        feeds_used+=1
    # Repeated official-source checks must not generate a new release merely
    # because the wall-clock timestamp changed: one commit per content delta.
    if total_added == 0:
        return deepcopy(current)
    result["generatedAt"]=datetime.now(timezone.utc).isoformat(timespec="seconds")
    result["releaseAudit"]={**old,
                            "sourceVerifiedFeedsIncluded":feeds_used,
                            "newOfficialFeedArticlesAdded":total_added,
                            "officialFeedArticlesEverAdded":old.get("officialFeedArticlesEverAdded",0)+total_added,
                            "feedItemsRemainAnnouncementsNotCalendarEvents":True}
    if (result["releaseAudit"]["g1Noindex"] != sum(e["quality"]["gate"]=="G1" for e in result["entities"])
            or result["releaseAudit"]["g2Indexable"] != sum(e["quality"]["gate"]=="G2" for e in result["entities"])):
        raise ValueError("Feed enrichment changed CAI SEO identity gates")
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source-release")
    p.add_argument("--shards")
    p.add_argument("--review-out")
    p.add_argument("--snapshot")
    p.add_argument("--current")
    p.add_argument("--output")
    a=p.parse_args()
    read=lambda name:json.loads(Path(name).read_text(encoding="utf-8"))
    if a.source_release and a.shards and a.review_out:
        files=sorted(Path(a.shards).rglob("result.json"))
        if not files:
            p.error("Missing G2 official-feed shards")
        result=reconcile(read(a.source_release),[read(s) for s in files])
        out=Path(a.review_out)
        if "public" in out.parts or "dist" in out.parts:
            p.error("Feed review must remain unpublished")
        out.mkdir(parents=True,exist_ok=True)
        for key in ("snapshot","report"):
            (out/(key+".json")).write_text(json.dumps(result[key],ensure_ascii=False,indent=2)+"\n")
        print(json.dumps(result["report"],ensure_ascii=False))
    elif a.snapshot and a.current and a.output:
        path=Path(a.output)
        if path.as_posix()!="public/data/atlas/cai-organizations-v1.json":
            p.error("Published CAI feed updates may touch only canonical organization JSON")
        result=apply_board_items(read(a.current),read(a.snapshot))
        path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
        print(json.dumps(result["releaseAudit"],ensure_ascii=False))
    else:
        p.error("Choose either source-release/shards/review-out or snapshot/current/output")


if __name__=="__main__":
    main()
