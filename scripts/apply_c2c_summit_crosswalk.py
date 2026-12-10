#!/usr/bin/env python3
"""Apply a pinned full-catalog crosswalk via scoped OIDC, no public writes."""
import hashlib,json,os,pathlib,urllib.parse,urllib.request,time
MANIFEST="f66e196c30f4b5e1f714d3cf798b77433255a132472eed160f07fc777a0dcd94"
URL="https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-c2c-summit-reconcile"
AUDIENCE="cimabecco-c2c-summit-reconcile-v1"
p=pathlib.Path("build/c2c-crosswalk/crosswalk.json")
manifest=p.read_text()
assert hashlib.sha256(manifest.encode()).hexdigest()==MANIFEST
doc=json.loads(manifest)
ids=[r["external_id"] for r in doc["rows"] if r["decision"] in ("new_candidate","canonical_match_candidate")]
assert len(ids)==len(set(ids))==825
out=pathlib.Path("build/c2c-summit-reconciliation/report.json");out.parent.mkdir(parents=True,exist_ok=True)
report={"manifest_sha256":MANIFEST,"expected":825,"processed":0,"decisions":{},"publication_allowed":False}
def save():out.write_text(json.dumps(report,sort_keys=True)+"\n")
def request(action,chunk=None):
    tokenurl=os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]+"&audience="+urllib.parse.quote(AUDIENCE)
    token=json.load(urllib.request.urlopen(urllib.request.Request(tokenurl,headers={"Authorization":"Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]}),timeout=30))["value"]
    body={"action":action,"manifest":manifest}
    if chunk is not None:body["ids"]=chunk
    req=urllib.request.Request(URL,data=json.dumps(body,ensure_ascii=False,separators=(",",":")).encode(),headers={"Content-Type":"application/json","Authorization":"Bearer "+token},method="POST")
    with urllib.request.urlopen(req,timeout=180) as r:return json.load(r)
save();report["batch_id"]=request("begin")["batch"];save()
for i in range(0,len(ids),20):
    chunk=ids[i:i+20]
    for attempt in range(3):
        try:
            result=request("apply",chunk)
            assert result["batch"]==report["batch_id"] and [r["external_id"] for r in result["results"]]==chunk
            break
        except (TimeoutError,urllib.error.URLError):
            if attempt==2:raise
            time.sleep(2**attempt)
    for r in result["results"]:
        d=r["decision"];report["decisions"][d]=report["decisions"].get(d,0)+1
    report["processed"]+=len(chunk);save()
r=request("seal")
assert r["state"]=="sealed" and r["count"]==825
report["sealed"]=True;save();print(json.dumps(report,sort_keys=True))
