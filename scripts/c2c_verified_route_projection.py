#!/usr/bin/env python3
"""Verified C2C geometry projection shared by all route families.

Never synthesise a connection or elevation; original bytes remain private.
This module returns a public-data candidate and GPX bytes, not a publication.
The caller must validate canonical request, rights and public-path membership.
"""
import argparse, collections, hashlib, json, math, pathlib, sqlite3, sys
import xml.etree.ElementTree as ET
from geometry_gate_c2c import geometry_check, WGS, GEOD

LICENCE_ID="CC-BY-SA-3.0"
LICENCE_URL="https://creativecommons.org/licenses/by-sa/3.0/"
ITALY={"italy_geometry","italy_reference_point"}
ALPINE={"mountain_climbing","snow_ice_mixed","ice_climbing"}
MIXED={"mountain_biking","via_ferrata","rock_climbing"}|ALPINE
NS="http://www.topografix.com/GPX/1/1"
ET.register_namespace("",NS)

def sha(raw): return hashlib.sha256(raw).hexdigest()
def fail(msg): raise ValueError(msg)
def italian_title(doc):
    l=next((x for x in doc.get("locales",[]) if x.get("lang")=="it" and isinstance(x.get("title"),str) and x["title"].strip()),None)
    if not l: fail("Italian title required")
    name=" — ".join(x.strip() for x in (l.get("title_prefix"),l["title"]) if isinstance(x,str) and x.strip())
    if not name or len(name)>280: fail("invalid title")
    return name

def localized_title(doc,entry):
    """Only an already approved canonical translation, tied to the exact raw locale.
    The trusted worker supplies the proof from a sealed private import item.
    Do not substitute or mutate the source Italian locale.
    """
    proof=entry.get("localization")
    if proof is None:
        return italian_title(doc)
    required={"locale_index","language","prefix_sha256","original_sha256","localized_sha256"}
    if not isinstance(proof,dict) or set(proof)!=required: fail("invalid localization proof")
    index=proof["locale_index"];locales=doc.get("locales",[])
    if type(index) is not int or index<0 or index>=len(locales) or proof["language"] not in {"fr","en","sl"}:
        fail("invalid localization locale")
    if any(x.get("lang")=="it" and isinstance(x.get("title"),str) and x["title"].strip() for x in locales):
        fail("original Italian title must take precedence")
    loc=locales[index];prefix=loc.get("title_prefix") or "";original=loc.get("title")
    if loc.get("lang")!=proof["language"] or not isinstance(prefix,str) or not isinstance(original,str) or not original.strip():
        fail("localization source mismatch")
    # The sealed intake records locale titles with surrounding whitespace stripped.
    # The complete immutable raw document is still checked byte-for-byte above.
    if sha(prefix.strip().encode())!=proof["prefix_sha256"] or sha(original.strip().encode())!=proof["original_sha256"]:
        fail("localization source title mismatch")
    name=entry.get("localized_title")
    if not isinstance(name,str) or not name.strip() or name!=name.strip() or len(name)>280 or sha(name.encode())!=proof["localized_sha256"]:
        fail("localization canonical title mismatch")
    return name

def activity_ok(kind,activities):
    a=set(activities)
    if "mountain_biking" in a: return False
    if kind=="itinerary": return a=={"hiking"}
    if kind=="ski_tour": return "skitouring" in a and not (a&MIXED)
    if kind=="alpine_route": return bool(a&ALPINE) and not a&{"skitouring","via_ferrata"}
    if kind=="ferrata": return "via_ferrata" in a and not a&(ALPINE|{"skitouring"})
    return False

def project(raw,entry):
    """entry is trusted canonical source evidence: exact hash, identity, type and scope."""
    if not isinstance(raw,bytes) or not 1<=len(raw)<=16*1024*1024: fail("invalid source bytes")
    if sha(raw)!=entry["content_sha256"]: fail("source SHA mismatch")
    d=json.loads(raw)
    if str(d.get("document_id"))!=entry["external_id"] or entry["scope"] not in ITALY: fail("identity/scope mismatch")
    if d.get("type")!="r" or not activity_ok(entry["kind"],d.get("activities",[])): fail("activity mismatch")
    lic=d.get("license") or {}
    if lic.get("id")!=LICENCE_ID or lic.get("url")!=LICENCE_URL: fail("rights not verified")
    title=localized_title(d,entry)
    if sha(title.encode())!=entry["title_sha256"]: fail("canonical title mismatch")
    audit=geometry_check(d)
    if audit.get("gate")!="line_candidate" or audit.get("points",0)<8 or audit.get("points")!=entry["points"] or audit.get("parts")!=entry["parts"]: fail("geometry evidence mismatch")
    g=d["geometry"]["geom_detail"];g=json.loads(g) if isinstance(g,str) else g
    raw_parts=[g["coordinates"]] if g["type"]=="LineString" else g["coordinates"]
    segments=[]
    for part in raw_parts:
        lon,lat=WGS.transform([p[0] for p in part],[p[1] for p in part])
        seg=[]
        for x,y,p in zip(lon,lat,part):
            if not math.isfinite(x) or not math.isfinite(y) or not (5<=x<=19 and 35<=y<=49): fail("coordinate out of scope")
            # Zero and near-zero placeholders are not verified altitude; no DEM or interpolation.
            z=p[2] if len(p)>=3 and isinstance(p[2],(int,float)) and not isinstance(p[2],bool) and math.isfinite(p[2]) and 1<=p[2]<=9000 else None
            seg.append([x,y,z])
        segments.append(seg)
    if sum(map(len,segments))!=entry["points"]: fail("lost source points")
    z_complete=all(p[2] is not None for seg in segments for p in seg)
    # Derive only within original segments; never bridge breaks.
    gain=sum(max(0,b[2]-a[2]) for seg in segments for a,b in zip(seg,seg[1:])) if z_complete else None
    loss=sum(max(0,a[2]-b[2]) for seg in segments for a,b in zip(seg,seg[1:])) if z_complete else None
    source_url="https://www.camptocamp.org/routes/"+entry["external_id"]+"/it"
    history_url="https://www.camptocamp.org/routes/history/"+entry["external_id"]+"/it"
    facts={"distanceM":audit["length_m"],"gainM":round(gain,1) if gain is not None else None,"lossM":round(loss,1) if loss is not None else None,"elevationAvailable":z_complete,"pointCount":audit["points"],"segmentCount":len(segments),"maxGapM":audit["max_gap_m"],"maxStepM":audit["max_step_m"]}
    candidate={"schema":"cimabecco.c2c-route-projection.v1","id":"c2c:route:"+entry["external_id"],"kind":entry["kind"],"name":title,"activities":d["activities"],"segments":segments,"geometryFacts":facts,
               "source":{"provider":"camptocamp","url":source_url,"historyUrl":history_url,"license":LICENCE_ID,"licenseUrl":LICENCE_URL,"sourceSha256":entry["content_sha256"],"geometryPointer":"/geometry/geom_detail","geometryConversion":"EPSG:3857 to EPSG:4326; original segment order; omitted unknown elevation and timestamps",**({"titleAdaptation":"Titolo adattato in italiano"} if entry.get("localization") is not None else {})},
               "quality":{"gate":"G1","seoIndexable":False,"publicationAllowed":False}}
    return candidate

def to_gpx(candidate):
    tag=lambda k:"{"+NS+"}"+k
    root=ET.Element(tag("gpx"),{"version":"1.1","creator":"Cima Becco — geometry conversion from Camptocamp"})
    metadata=ET.SubElement(root,tag("metadata"))
    ET.SubElement(metadata,tag("name")).text=candidate["name"]
    ET.SubElement(metadata,tag("desc")).text="Tracciato convertito dalla geometria originale Camptocamp. Segmenti originali conservati; quote assenti non ricostruite." + (" Titolo adattato in italiano." if candidate["source"].get("titleAdaptation") else "")
    copyright=ET.SubElement(metadata,tag("copyright"),{"author":"Contributori Camptocamp"})
    ET.SubElement(copyright,tag("license")).text=LICENCE_URL
    for url,label in [(candidate["source"]["url"],"Relazione originale"),(candidate["source"]["historyUrl"],"Contributori e cronologia"),(LICENCE_URL,"CC BY-SA 3.0")]:
        link=ET.SubElement(metadata,tag("link"),{"href":url});ET.SubElement(link,tag("text")).text=label
    trk=ET.SubElement(root,tag("trk"));ET.SubElement(trk,tag("name")).text=candidate["name"]
    for part in candidate["segments"]:
        seg=ET.SubElement(trk,tag("trkseg"))
        for lon,lat,z in part:
            pt=ET.SubElement(seg,tag("trkpt"),{"lat":format(lat,".9f"),"lon":format(lon,".9f")})
            if z is not None:ET.SubElement(pt,tag("ele")).text=format(z,".3f")
    return ET.tostring(root,encoding="utf-8",xml_declaration=True)

def verify_gpx(candidate,data):
    r=ET.fromstring(data);ns={"g":NS}
    segments=r.findall("g:trk/g:trkseg",ns)
    if len(segments)!=len(candidate["segments"]):fail("GPX segment loss")
    for source,seg in zip(candidate["segments"],segments):
        pts=seg.findall("g:trkpt",ns)
        if len(pts)!=len(source):fail("GPX point loss")
        for (lon,lat,z),p in zip(source,pts):
            if abs(float(p.attrib["lon"])-lon)>1e-8 or abs(float(p.attrib["lat"])-lat)>1e-8:fail("GPX coordinate drift")
            el=p.find("g:ele",ns)
            if (el is None)!=(z is None) or (el is not None and abs(float(el.text)-z)>0.001):fail("GPX elevation drift")
    if r.findall(".//g:time",ns):fail("unexpected source timestamp")
    if r.find("g:metadata/g:copyright/g:license",ns).text!=LICENCE_URL:fail("GPX missing licence")

def audit_archive(db,manifest_path,report_path):
    m=json.loads(manifest_path.read_text())
    entries=m["entries"]
    if m["schema"]!="cimabecco.c2c-route-source-projection-manifest.v1" or len(entries)!=398 or len({e["external_id"] for e in entries})!=398:fail("unexpected canonical manifest")
    con=sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)
    if con.execute("PRAGMA quick_check").fetchone()[0]!="ok":fail("invalid archive")
    report={"schema":"cimabecco.c2c-route-projection-audit.v1","manifest_sha256":sha(manifest_path.read_bytes()),"verified":0,"by_family":{},"publicationAllowed":False,"source_documents_exposed":False}
    output_hashes=[]
    for e in entries:
        row=con.execute("SELECT payload_json,sha256,scope FROM detail WHERE kind='routes' AND id=?",(int(e["external_id"]),)).fetchone()
        if not row or row[1]!=e["content_sha256"] or row[2]!=e["scope"]:fail("archive mismatch "+e["external_id"])
        try:
            candidate=project(row[0].encode("utf-8"),e);gpx=to_gpx(candidate);verify_gpx(candidate,gpx)
        except Exception as exc:raise ValueError("projection rejected "+e["external_id"]+": "+str(exc)) from exc
        f=report["by_family"].setdefault(e["kind"],{"verified":0,"points":0,"segments":0,"multi_segment":0,"missing_or_partial_elevation":0,"gpx_bytes":0})
        f["verified"]+=1;f["points"]+=e["points"];f["segments"]+=e["parts"];f["multi_segment"]+=e["parts"]>1;f["missing_or_partial_elevation"]+=not candidate["geometryFacts"]["elevationAvailable"];f["gpx_bytes"]+=len(gpx)
        output_hashes.append(e["external_id"]+":"+sha(gpx))
        report["verified"]+=1
    report["gpx_manifest_sha256"]=sha("\n".join(output_hashes).encode())
    report_path.parent.mkdir(parents=True,exist_ok=True);report_path.write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
if __name__=="__main__":
    if len(sys.argv)==3 and sys.argv[1]=="--project-stdin":
        entry=json.loads(sys.argv[2])
        candidate=project(sys.stdin.buffer.read(16*1024*1024+1),entry)
        verify_gpx(candidate,to_gpx(candidate))
        print(json.dumps(candidate,separators=(",",":"),ensure_ascii=False,allow_nan=False))
    else:
        p=argparse.ArgumentParser();p.add_argument("--db",type=pathlib.Path,required=True);p.add_argument("--manifest",type=pathlib.Path,required=True);p.add_argument("--report",type=pathlib.Path,required=True);a=p.parse_args()
        audit_archive(a.db,a.manifest,a.report)
