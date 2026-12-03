#!/usr/bin/env python3
"""One-shot national CAI source profiles; separate from enriched G1/G2 release."""
import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlparse, parse_qs

def build(source, census):
    rows = census["rows"]
    assert census["currentG0Verified"] == len(rows) == 533
    known = {r["organizationId"]: r for r in rows}
    assert len(known) == 533
    entities = []
    for r in source["organizations"]:
        oid = r["organizationId"]
        match = re.fullmatch(r"org:cai:sezione:([0-9]{4,15})", oid)
        assert match and oid in known and r["id"] == oid and r["subtype"] == "cai_section"
        assert r["sourceIds"]["cai"] == {"tipo": "sezione", "codice": match[1]}
        assert r["name"] == known[oid]["name"]
        src = r["source"]
        url = urlparse(src["url"])
        assert src["provider"] == "cai" and url.scheme == "https" and url.hostname == "www.cai.it"
        assert parse_qs(url.query) == {"codice": [match[1]], "tipo": ["sezione"]}
        office = r.get("headOffice")
        # Sede legale dichiarata dalla fonte, mai trasformata in coordinate.
        if office:
            office = {**office, "geo": None}
        # Only generic institutional CAI-domain mailboxes; no mobile numbers or named contacts.
        contacts = [c for c in r.get("contacts", []) if c.get("type") in ("email","pec")
                    and re.fullmatch(r"[a-zA-Z0-9._-]+@(?:pec\.)?cai\.it", c.get("value", ""))]
        sites = [s for s in r.get("websites", []) if urlparse(s.get("url","")).scheme == "https"
                 and urlparse(s["url"]).hostname and not urlparse(s["url"]).username]
        entities.append({"id":oid,"organizationId":oid,"kind":"organization","subtype":"cai_section",
                         "name":r["name"],"displayName":r["displayName"],"slug":"cai-sezione-"+match[1],
                         "sourceIds":r["sourceIds"],"source":src,"headOffice":office,"contacts":contacts,
                         "websites":sites,"facts":r.get("facts",{}),
                         "quality":{"gate":"G0","identityVerified":True,"publishable":True,
                                    "seoIndexable":False,"headOfficeVerified":False},
                         "description":None,"media":[],"relations":[],"boardLinks":[]})
    assert len(entities)==533 and {e["organizationId"] for e in entities}==set(known)
    return {"schemaVersion":"CAI_NATIONAL_SOURCE_PROFILES_V1","sourceNationalVerifiedAt":census["sourceNationalVerifiedAt"],
            "entities":sorted(entities,key=lambda e:e["organizationId"])}
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--g0",required=True)
    p.add_argument("--census",default="public/data/atlas/cai-organizations-g0-census-v1.json")
    p.add_argument("--output",default="public/data/atlas/cai-national-source-profiles-v1.json")
    a=p.parse_args()
    read=lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
    data=build(read(a.g0),read(a.census))
    out=Path(a.output);out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("Source profiles:",len(data["entities"]))
if __name__=="__main__":
    main()
