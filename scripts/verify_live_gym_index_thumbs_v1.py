#!/usr/bin/env python3
"""Read-only public post-release check. Does not verify lazy loading/moderation UI."""
import json,re,sys
from urllib.error import HTTPError,URLError
from urllib.request import urlopen,Request

BASE="https://www.cimabecco.it"
MANIFEST="/data/atlas/gym-index-thumbs-v1.json"
SLUG="king-rock-verona"
ORIG=re.compile(r"^/media/gyms/"+SLUG+r"/([a-z0-9]+(?:-[a-z0-9]+)*)\.(?:webp|jpe?g|png)$")
def fetch(path,method="GET"):
    with urlopen(Request(BASE+path,method=method),timeout=10) as r:
        if r.status!=200 or r.geturl()!=BASE+path:
            raise ValueError(f"{path}: unexpected status or redirect")
        return (r.read(250_001) if method=="GET" else b""),r.headers

def check(expect_off=False):
    fetch("/palestre/"+SLUG+"/",method="HEAD")
    try:
        body,_=fetch(MANIFEST)
    except HTTPError as e:
        if e.code==404 and e.geturl()==BASE+MANIFEST:
            print("OFF: manifest 404; King Rock 200")
            return 0 if expect_off else 1
        raise
    if expect_off: raise ValueError("manifest is online; OFF expected")
    if len(body)>250_000: raise ValueError("manifest exceeds limit")
    m=json.loads(body)
    if m.get("version")!=1 or not isinstance(m.get("entries"),dict):raise ValueError("wrong manifest schema")
    entries=[]
    for src,dst in sorted(m["entries"].items()):
        z=ORIG.fullmatch(src)
        if z and z[1]!="logo":
            if not isinstance(dst,str) or not re.fullmatch(r"/media/gyms-thumbs/"+SLUG+"/"+re.escape(z[1])+r"-[a-f0-9]{12}-560\.webp",dst):
                raise ValueError("manifest derivative does not match original photo identity")
            entries.append((src,dst))
    if not entries: raise ValueError("no derivatives for sample gym")
    for src,dst in entries:
        _,headers=fetch(src,method="HEAD")
        sample,dh=fetch(dst)
        if dh.get_content_type()!="image/webp" or len(sample)<12 or sample[:4]!=b"RIFF" or sample[8:12]!=b"WEBP":
            raise ValueError("wrong derivative MIME or signature")
        size=headers.get("Content-Length")
        if size and int(size)>0 and len(sample)>=int(size):raise ValueError("sample derivative is not lighter")
    print(f"ON: manifest 200, {len(entries)} King Rock derivatives and corresponding originals; UI not checked")
    return 0

def main():
    if sys.argv[1:] not in ([],["--expect-off"]):
        print(f"Usage: {sys.argv[0]} [--expect-off]",file=sys.stderr)
        return 2
    try:
        return check(bool(sys.argv[1:]))
    except (ValueError,TypeError,AttributeError,HTTPError,URLError,TimeoutError) as e:
        print(f"FAILED: {e}",file=sys.stderr)
        return 1

if __name__=="__main__":
    sys.exit(main())
