#!/usr/bin/env python3
"""Veneto regional ferrata legal-registry historic source audit, G0 only.

DGR 952/2016 Annex C: 54 historically registered source rows (NOT a 2026
present-day publication). Decreto 188/2022: 3 documented reclassifications
and 5 additions. DGR 2026: 55 current *aggregate* official ferrata entries,
which must NOT be derived as 54 - 3 + 5 or blindly matched to tour pages.
No geodata, technical grades, live access, CAI ownership or route edges.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
INPUT=ROOT/"data/snapshots/ferrata-veneto-registry-2016-2022-history-g0-v1.json"
CORTINA=ROOT/"data/snapshots/ferrata-cortina-official-article-identities-2026-11-29-g0.json"
OUT=ROOT/"build/via-ferrata-g0/veneto-official-register"
CHANNEL="VENETO_FERRATA_LEGAL_REGISTER_RECONCILIATION_G0_V1"
MAX_BYTES=2_500_000
REVIEW_SOURCE_PAIRS={
    "veneto:2022:amendment:03":["via-ferrata-ra-gusela"],
    "veneto:2022:amendment:04":["via-ferrata-ra-bujela","via-ferrata-ra-pegna"],
    "veneto:2022:amendment:08":["via-ferrata-sottotenente-fusetti"],
}


class Visible(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden=0
        self.parts=[]
    def handle_starttag(self, tag, attrs):
        if tag in ("script","style","noscript","svg"):
            self.hidden+=1
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript","svg") and self.hidden:
            self.hidden-=1
    def handle_data(self,data):
        if not self.hidden and data.strip():
            self.parts.append(data.strip())


def norm(s):
    d=unicodedata.normalize("NFKD",s.casefold())
    return " ".join(re.findall("[a-z0-9]+","".join(x for x in d if not unicodedata.combining(x))))


def validate_history(doc):
    if doc.get("releaseChannel")!="VENETO_OFFICIAL_MOUNTAIN_FERRATA_LEGAL_REGISTRY_HISTORY_G0_V1" or doc.get("qualityGate")!="G0" or doc.get("isPublished") is not False:
        raise ValueError("Unexpected official register source release")
    historic=doc["historical2016"]["rows"]
    amendments=doc["amendments2022"]["rows"]
    if len(historic)!=54 or len(amendments)!=8:
        raise ValueError("Historical complete 54 source rows + 8 amendments required")
    ids=set()
    for idx,row in enumerate(historic,1):
        if row["ordinal"]!=idx or row["sourceRegistryId"]!=f"veneto:2016:via_ferrata:{idx:02d}" or row["sourceRegistryId"] in ids:
            raise ValueError("Original registry ordinal/ID collision")
        ids.add(row["sourceRegistryId"])
        for col in ("nameOriginal","provinceOriginal","mountainGroupOriginal",
                    "municipalityOriginal","startAsText","endAsText","accessTrailsAsText"):
            if not isinstance(row.get(col),str) or not row[col].strip():
                raise ValueError("Missing original source field: "+col)
        if row.get("currentStatusNotEstablished") is not True or row.get("sourceTrailCodesNotVerifiedRouting") is not True:
            raise ValueError("Historical source cannot imply current status or route links")
    amend_ids=set()
    for idx,row in enumerate(amendments,1):
        if row["sourceEventId"]!=f"veneto:2022:amendment:{idx:02d}" or row["sourceEventId"] in amend_ids:
            raise ValueError("Amendment identity collision")
        amend_ids.add(row["sourceEventId"])
        if row["operation"] not in ("reclassified_to_equipped_trail","new_regional_via_ferrata_record"):
            raise ValueError("Unknown legal register mutation")
        if row.get("currentStatusNotEstablished") is not True or row.get("routingAllowed") is not False:
            raise ValueError("G0 legal source false routing/operational status")
    counts=Counter(x["operation"] for x in amendments)
    if counts!={"reclassified_to_equipped_trail":3,"new_regional_via_ferrata_record":5}:
        raise ValueError("2022 legal delta not complete")
    if doc["current2026"].get("declaredOfficialFerrataCount")!=55 or doc["current2026"].get("fullNamedCurrentRegisterFetched") is not False:
        raise ValueError("55 total is a 2026 aggregate, NOT reconstructed named census")
    if amendments[2]["nameOriginal"]!="Ra Gusela" or amendments[2]["explicitHistoricalRegistryTarget"]!="veneto:2016:via_ferrata:36":
        raise ValueError("Ra Gusela source reclassification not frozen")
    if "Bujela" not in amendments[3]["nameOriginal"] or "Ra Pegna" not in amendments[3]["nameOriginal"]:
        raise ValueError("Two tour documents correspond to one regional named record")
    if amendments[-1]["municipalityOriginal"]!="Livinallongo del Col di Lana":
        raise ValueError("Fusetti 2022 municipality corrected by primary source")
    return doc


def build(doc, cortina):
    validate_history(doc)
    if cortina.get("releaseChannel")!="FERRATA_CORTINA_OFFICIAL_ARTICLE_IDENTITY_SNAPSHOT_G0_V1" or len(cortina.get("sourceArticles",[]))!=26:
        raise ValueError("Need independent 26-item Cortina source article census")
    by_slug={x["sourceId"].removeprefix("cortina:article:"):x for x in cortina["sourceArticles"]}
    if len(by_slug)!=26:
        raise ValueError("Duplicate Cortina article source identity")
    pairs=[]
    for source_id, slugs in REVIEW_SOURCE_PAIRS.items():
        official=next(x for x in doc["amendments2022"]["rows"] if x["sourceEventId"]==source_id)
        for slug in slugs:
            row=by_slug.get(slug)
            if not row or row["sourceUrl"]!="https://cortina.dolomiti.org/it/vie-ferrate/"+slug+"/":
                raise ValueError("Nonexistent or changed official tour document source ID")
            pairs.append({
                "regional2022SourceId":source_id,
                "regionOfficialName":official["nameOriginal"],
                "regionOfficialClassificationAsOf2022": (
                    "equipped_trail" if official["operation"]=="reclassified_to_equipped_trail"
                    else "new_via_ferrata_record"),
                "officialRegionMunicipalityAsOf2022":official["municipalityOriginal"],
                "tourDocumentSourceId":row["sourceId"],
                "tourDocumentOriginalName":row["sourceName"],
                "tourDocumentSourceUrl":row["sourceUrl"],
                "evidence":"two independent original official documents - review only",
                "samePhysicalFerrataVerified":False,
                "sameAsAtlasVerified":False,
                "routeConnectivityVerified":False,
                "accessibleFromVerified":False,
                "officialRegionSourceUrl":official["sourceUrl"],
                "publishSemanticAtlasEdge":False,
            })
    if len(pairs)!=4:
        raise ValueError("Source document crosswalk invariant")
    return {
        "schemaVersion":"1.0","releaseChannel":CHANNEL,"qualityGate":"G0",
        "generatedAt":datetime.now(timezone.utc).isoformat(),
        "isPublished":False,"seoIndexable":False,"routingAllowed":False,
        "sources":{
            "2016":doc["historical2016"]["sourceUrl"],
            "2022":doc["amendments2022"]["sourceUrl"],
            "2026":doc["current2026"]["sourceUrl"],
        },
        "counts":{
            "historical2016OriginalFerrataRows":54,
            "explicit2022ReclassifiedAsEquippedTrail":3,
            "explicit2022NewRegionalFerrataEntries":5,
            "declaredCurrent2026OfficialFerratas":55,
            "presentDayNamedFerrataRegistryComplete":False,
            "cortinaTourToRegionalEntryReviewPairs":len(pairs),
            "uniqueRegionalLegalRowsInReviewPairs":len({x["regional2022SourceId"] for x in pairs}),
            "promotedG1Ferratas":0,"publishedG2Ferratas":0,
            "verifiedRoutingOrAccessEdges":0,
        },
        "documentReviewPairs":pairs,
        "historicalOfficialRegisterRows":[{
            "historicalSourceId":r["sourceRegistryId"],
            "nameOriginal":r["nameOriginal"],
            "sourceMunicipality":r["municipalityOriginal"],
            "mountainGroupOriginal":r["mountainGroupOriginal"],
            "sourceStartAsText":r["startAsText"],
            "sourceEndAsText":r["endAsText"],
            "accessTrailsAsText":r["accessTrailsAsText"],
            "originalDocumentDate":"2016-06-22",
            "current2026StatusVerified":False,
            "physicalCoordinatesVerified":False,
            "routingAllowed":False,
        } for r in doc["historical2016"]["rows"]],
        "noAutopromotionOfRaGuselaToFerrata":True,
        "noAutomaticTwoFerratasFromBujelaRaPegna":True,
        "current2026NamesNotExtrapolatedFromHistoricalCounts":True,
    }


def fetch(url):
    if url not in {
        "https://bur.regione.veneto.it/BurvServices/pubblica/DettaglioDecreto.aspx?id=481994",
        "https://bur.regione.veneto.it/BurvServices/Pubblica/DettaglioDgr.aspx?id=597025",
    }:
        raise ValueError("Unapproved legal source URL")
    req=Request(url,headers={
        "User-Agent":"CimaBecco-FerrataLegalRegisterSourceG0/1.0 (https://www.cimabecco.it)",
        "Accept":"text/html",
    })
    with urlopen(req,timeout=35) as response:
        if response.status!=200 or response.geturl().casefold()!=url.casefold():
            raise ValueError("Legal source HTTP 200/URL identity required")
        html=response.read(MAX_BYTES+1)
        if len(html)>MAX_BYTES:
            raise ValueError("Source oversized")
        return html


def validate_live_source(html,source_type):
    if not isinstance(html,bytes) or not 3000<=len(html)<=MAX_BYTES:
        raise ValueError("Incomplete official HTML")
    parsed=Visible()
    parsed.feed(html.decode("utf-8","replace"))
    content=norm(" ".join(parsed.parts))
    if source_type=="2022":
        for row in ("ra gusela","cengia veronesi","sentiero cascate e canyons",
                    "ferrari alla bujela","ra pegna","della memoria",
                    "forcella ambata","bepi martini","sottotenente mario fusetti"):
            if norm(row) not in content:
                raise ValueError("2022 legal source lost original amendment "+row)
    elif source_type=="2026":
        if "55 vie ferrate" not in content or "883 sentieri alpini" not in content:
            raise ValueError("2026 regional count statement missing")
    else:
        raise ValueError("Unapproved original legal source")
    return sha256(html).hexdigest()


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path,default=OUT)
    p.add_argument("--offline",action="store_true")
    p.add_argument("--record-network-blockers",action="store_true",
                   help="Keep G0 QA report of unavailable official HTML; never assert success")
    args=p.parse_args()
    if not str(args.out.resolve()).startswith(str((ROOT/"build").resolve())+"/"):
        raise SystemExit("G0 audit only under build/")
    doc=json.loads(INPUT.read_text(encoding="utf-8"))
    cortina=json.loads(CORTINA.read_text(encoding="utf-8"))
    output=build(doc,cortina)
    if not args.offline:
        hashes={}
        blockers=[]
        for period in ("2022","2026"):
            try:
                hashes[period]=validate_live_source(fetch(output["sources"][period]),period)
            except (URLError,HTTPError,TimeoutError,OSError) as exc:
                if not args.record_network_blockers:
                    raise
                blockers.append({
                    "period":period,"sourceUrl":output["sources"][period],
                    "errorType":type(exc).__name__,
                    "sourceValidatedLive":False,"promotable":False,
                })
            # Source content/schema mismatch is NOT a tolerated network blocker.
        output["liveOfficialHtmlSha256"]=hashes
        output["liveOfficialSourcesChecked"]=sorted(hashes)
        output["networkBlockers"]=blockers
        output["liveBothActsValidated"]=len(hashes)==2 and not blockers
    args.out.mkdir(parents=True,exist_ok=True)
    (args.out/"review.json").write_text(
        json.dumps(output,ensure_ascii=False,indent=2,sort_keys=True)+"\n",encoding="utf-8")
    print(json.dumps(output["counts"],ensure_ascii=False,sort_keys=True))
    if not args.offline and not output["liveBothActsValidated"]:
        print("OFFICIAL SOURCE LIVE INCOMPLETE: source-only G0; unverified pages:",
              [x["period"] for x in output["networkBlockers"]])


if __name__=="__main__":
    main()
