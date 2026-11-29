#!/usr/bin/env python3
"""Rebuild evidence from already published CAI identities + newly sourced G2.

The 533 CAI G0 identities remain canonical and immutable. We rehydrate only
records that were already through verified G1/G2 release gates, not a guessed
URL, unverified G0 identity or stale source-only candidate. A G2 is recreated
only if its original published text/source approval is still intact.
"""
from __future__ import annotations
import argparse
from copy import deepcopy
import json
from pathlib import Path

try:
    from scripts.enrich_cai_history_board_g2_v1 import site_scope
except ModuleNotFoundError:
    from enrich_cai_history_board_g2_v1 import site_scope

RELEASE_CHANNEL="CAI_ORGANIZATIONS_G1_G2"

def published_to_evidence(entity):
    gate=(entity.get("quality") or {}).get("gate")
    quality=entity.get("quality") or {}
    oid=entity.get("organizationId")
    site=entity.get("verifiedHomepage") or {}
    homepage=site.get("url")
    at=site.get("checkedAt")
    if (gate not in {"G1","G2"} or not isinstance(oid,str)
            or entity.get("id")!=oid
            or quality.get("identityVerified") is not True
            or quality.get("headOfficeVerified") is not True
            or quality.get("publishable") is not True
            or (entity.get("source") or {}).get("provider")!="cai"
            or not isinstance(homepage,str) or not site_scope(homepage,homepage)
            or not isinstance(at,str) or not at
            or not entity.get("headOffice",{}).get("addressLines")
            or not entity.get("sourceIds",{}).get("cai")):
        raise ValueError("Only previously published identity- and office-verified CAI G1/G2 is eligible")
    proof={
        "organizationId":oid, "sourceUrl":homepage,"checkedAt":at,
        "identityName":entity.get("name"),"identityVerified":True,
        "headOfficeConfirmed":True,"officialSiteVerified":True,
        "historyFactsVerified":False,"boardLinks":[],"boardItems":[],
        "courseListings":[],"organizationEvents":[],"media":[],"relations":[],
        "editorial":None
    }
    if gate=="G2":
        text_sources=[t for t in entity.get("textSources",[]) if
                      t.get("textReuse")=="original_editorial_synthesis"
                      and t.get("licence")=="original_editorial"
                      and site_scope(homepage,t.get("sourceUrl"))]
        if (quality.get("sourceEditorialVerified") is not True
                or not text_sources
                or not isinstance(entity.get("description"),str)
                or len(entity["description"].strip())<250):
            raise ValueError("Published G2 source/editorial evidence missing")
        story=text_sources[0]
        links=[]
        for b in entity.get("boardLinks",[]):
            if not site_scope(homepage,b.get("url")):
                raise ValueError("Published G2 has a link belonging to a different CAI section")
            links.append({"kind":b.get("kind"),"name":b.get("name"),
                          "sourceUrl":b["url"],"checkedAt":b.get("checkedAt",at)})
        if not links:
            raise ValueError("Published G2 official board missing")
        proof["boardLinks"]=links
        proof["historyFactsVerified"]=True
        proof["editorial"]={
            "description":entity["description"],"history":entity.get("history"),
            "sourceUrl":story["sourceUrl"],"checkedAt":story["retrievedAt"],
            "authoredOriginal":True
        }
    return proof

def combine(release, g2_audit):
    if (release.get("releaseChannel") != RELEASE_CHANNEL
            or release.get("isPublished") is not True
            or not isinstance(release.get("entities"),list)
            or g2_audit.get("schemaVersion")!="CAI_G2_OFFICIAL_HISTORY_EDITORIAL_EVIDENCE_V1"):
        raise ValueError("Invalid G2 evidence/release contract")
    old={}
    existing_g2=0
    for entity in release["entities"]:
        oid=entity["organizationId"]
        if oid in old:
            raise ValueError("Duplicate previously published CAI identity")
        old[oid]=published_to_evidence(entity)
        if entity["quality"]["gate"]=="G2":
            existing_g2+=1
    if len(old)<104 or existing_g2<3:
        raise ValueError("National published CAI baseline incomplete")
    new_g2=set()
    for proof in g2_audit.get("organizations",[]):
        oid=proof.get("organizationId")
        oldproof=old.get(oid)
        if oldproof is None:
            raise ValueError("G2 candidate not in previously verified CAI G1 release")
        if oldproof["historyFactsVerified"] is True:
            # Original G2 dossier takes precedence; do not change approved text.
            continue
        if (proof.get("identityName") != oldproof["identityName"]
                or proof.get("identityVerified") is not True
                or proof.get("headOfficeConfirmed") is not True
                or proof.get("officialSiteVerified") is not True
                or proof.get("historyFactsVerified") is not True
                or not isinstance(proof.get("editorial"),dict)
                or proof["editorial"].get("authoredOriginal") is not True
                or not proof.get("boardLinks")
                or not site_scope(oldproof["sourceUrl"],proof.get("sourceUrl"))
                or not site_scope(oldproof["sourceUrl"],proof["editorial"].get("sourceUrl"))
                or any(not site_scope(oldproof["sourceUrl"],b.get("sourceUrl"))
                       for b in proof["boardLinks"])):
            raise ValueError("False G2 evidence cannot replace published G1")
        old[oid]=deepcopy(proof)
        new_g2.add(oid)
    report={
        "schemaVersion":"CAI_G2_PROVENANCE_RECONCILED_V1",
        "publishedOrganizationsPreserved":len(old),
        "existingG2Preserved":existing_g2,
        "newG2EvidenceAccepted":len(new_g2),
        "newG2Ids":sorted(new_g2),
        "publicationAuthorized":False,
    }
    return {"evidence":{
                "schemaVersion":"cai-organization-editorial-evidence-v1",
                "organizations":[old[k] for k in sorted(old)]
            },"report":report}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--published",required=True)
    p.add_argument("--new-g2-evidence",required=True)
    p.add_argument("--output",default="build/cai-g2-merged")
    a=p.parse_args()
    out=Path(a.output)
    if "public" in out.parts or "dist" in out.parts:
        p.error("Evidence reconciliation cannot modify public")
    read=lambda s:json.loads(Path(s).read_text(encoding="utf-8"))
    data=combine(read(a.published),read(a.new_g2_evidence))
    out.mkdir(parents=True,exist_ok=True)
    for name,val in data.items():
        (out/(name+".json")).write_text(json.dumps(val,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(data["report"],ensure_ascii=False))

if __name__=="__main__":
    main()
