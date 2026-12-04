#!/usr/bin/env python3
"""Private editorial candidate collection; no automatic publication."""
import csv, hashlib, io, json, re, threading, time, zipfile
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import urljoin, urlsplit, unquote
from urllib.robotparser import RobotFileParser
from collections import defaultdict
import xml.etree.ElementTree as ET
import requests
from bs4 import BeautifulSoup
from PIL import Image, ImageOps

ROOT=Path("gym-photo-review")
AGENT="CimaBeccoPhotoReview/1.0"
SKIP=re.compile(r"(^|\.)(facebook\.com|instagram\.com|google\.[a-z.]+|googleusercontent\.com|gstatic\.com|maps\.app\.goo\.gl|youtube\.com|tiktok\.com|studiomaps\.app|julz\.it)$",re.I)
BAD=re.compile(r"logo|favicon|sprite|avatar|placeholder|banner|icon|badge|sponsor|pixel|tracking|cookie|payment|qr.code|social|newsletter|footer|\.svg(?:\?|$)",re.I)
LOGO=re.compile(r"logo|logotipo|marchio|wordmark|brand[-_ ]?mark",re.I)
LOGOBAD=re.compile(r"sponsor|partner|payment|favicon|social|footer|cookie|facebook|instagram|youtube|visa|mastercard",re.I)
GOOD=re.compile(r"climb|boulder|arrampic|palestr|paret|gym|vertical|lead|sala|gallery|galleria|foto|impiant|struttur|facility|training|ambienti",re.I)
PAGEBAD=re.compile(r"privacy|cookie|login|account|cart|checkout|shop|prezz|tariff|orari|contatt|event|news|blog|\.pdf(?:$|\?)",re.I)
lock=threading.Lock(); locks=defaultdict(threading.Lock); robots={}; last={}; tls=threading.local()
def host(u): return (urlsplit(u).hostname or "").removeprefix("www.")
def valid(u):
    p=urlsplit(u)
    return p.scheme in ("http","https") and p.hostname and not SKIP.search(p.hostname) and "." in p.hostname and not re.fullmatch(r"[\d.]+",p.hostname)
def sess():
    if not hasattr(tls,"s"):
        tls.s=requests.Session(); tls.s.headers["User-Agent"]=AGENT
    return tls.s
def get(u,cap,referer=None):
    for _ in range(5):
        if not valid(u): return
        p=urlsplit(u); base=p.scheme+"://"+p.netloc
        with lock: mutex=locks[base]
        with mutex:
            if base not in robots:
                try:
                    rr=sess().get(base+"/robots.txt",timeout=(6,10),allow_redirects=False)
                    if rr.status_code==404: robots[base]=True
                    elif rr.status_code==200:
                        rp=RobotFileParser(); rp.parse(rr.text.splitlines()); robots[base]=rp
                    else: robots[base]=False
                except requests.RequestException: robots[base]=False
            rp=robots[base]
            if rp is False or (rp is not True and not rp.can_fetch(AGENT,u)): return
            delay=1.2-(time.monotonic()-last.get(base,0))
            if delay>0: time.sleep(delay)
            last[base]=time.monotonic()
            try:
                with sess().get(u,timeout=(6,14),stream=True,allow_redirects=False,headers={"Referer":referer} if referer else {}) as r:
                    if r.is_redirect:
                        u=urljoin(u,r.headers.get("Location","")); continue
                    if r.status_code!=200: return
                    data=bytearray()
                    for chunk in r.iter_content(65536):
                        data.extend(chunk)
                        if len(data)>cap: return
                    return bytes(data),r.headers.get("Content-Type",""),u
            except requests.RequestException: return
def norm(x): return re.sub(r"[^a-z0-9]","",str(x).lower())
def scan(u,g):
    f=get(u,4_000_000)
    if not f: return [],[]
    raw,ct,u=f
    if "html" not in ct.lower() and b"<html" not in raw[:1000].lower(): return [],[]
    soup=BeautifulSoup(raw,"html.parser"); candidates={}; links=[]
    tokens=[norm(t) for t in re.findall(r"[\w-]{3,}",g["name"]) if norm(t) not in ("palestra","climbing","arrampicata","boulder","gym","centro","sport","indoor","asd","cai") and len(norm(t))>=3]
    identity=bool(tokens and all(t in norm(host(u).split(".")[0]) for t in tokens))
    def add(v,ctx="",score=0,explicit=False):
        if not isinstance(v,str) or not v.strip() or v.startswith(("data:","#","javascript:")): return
        v=urljoin(u,v.strip()).split("#")[0]
        if not valid(v): return
        label=unquote(v)+" "+ctx
        logo=explicit or bool(LOGO.search(label))
        if logo:
            if LOGOBAD.search(label) or not (identity or explicit or (tokens and all(t in norm(ctx) for t in tokens))): return
            score+=30+(15 if ".svg" in v.lower() else 0)
        elif BAD.search(label): return
        else: score+=12 if GOOD.search(label) else 0
        c={"url":v,"source":u,"kind":"logo" if logo else "photo","score":score,"license":"da verificare","author":"","reuse_allowed":False}
        if v not in candidates or candidates[v]["score"]<score: candidates[v]=c
    def srcset(s):
        vals=[]
        for item in (s or "").split(","):
            bits=item.strip().split()
            if bits:
                try: weight=float(bits[-1][:-1]) if len(bits)>1 else 0
                except ValueError: weight=0
                vals.append((weight,bits[0]))
        return max(vals)[1] if vals else ""
    for img in soup.find_all(["img","source"]):
        ctx=" ".join(str(img.get(k,"")) for k in ("alt","title","class","id"))
        parent=img.parent
        if parent: ctx+=" "+str(parent.get("class",""))+" "+str(parent.get("id",""))
        for k in ("data-src","data-lazy-src","data-original","data-full","src"):
            add(img.get(k),ctx,10)
        for k in ("srcset","data-srcset"): add(srcset(img.get(k)),ctx,20)
    for m in soup.find_all("meta"):
        if m.get("property") in ("og:image","og:image:url","og:image:secure_url") or m.get("name")=="twitter:image": add(m.get("content"),"",8)
    for a in soup.find_all("a",href=True):
        v=urljoin(u,a["href"]).split("#")[0]; label=a.get_text(" ",strip=True)
        if re.search(r"\.(jpe?g|png|webp|avif)(?:\?|$)",v,re.I): add(v,label,25)
        elif valid(v) and host(v)==host(u) and GOOD.search(urlsplit(v).path+" "+label) and not PAGEBAD.search(urlsplit(v).path) and v!=u: links.append(v)
    for tag in soup.find_all(style=True):
        for v in re.findall(r"url\(\s*['\"]?([^'\"\)]+)",tag["style"]): add(v,str(tag.get("class","")),4)
    for tag in soup.find_all("script",type="application/ld+json"):
        try: d=json.loads(tag.string or "")
        except (ValueError,TypeError): continue
        def walk(x):
            if isinstance(x,list):
                for i in x: walk(i)
            elif isinstance(x,dict):
                name=x.get("name","")
                if isinstance(name,str) and tokens and all(t in norm(name) for t in tokens):
                    v=x.get("logo")
                    if isinstance(v,dict): v=v.get("url") or v.get("contentUrl")
                    add(v,name,40,True)
                for k,v in x.items():
                    if isinstance(v,(dict,list)): walk(v)
        walk(d)
    return list(candidates.values()),list(dict.fromkeys(links))[:4]
def dhash(im):
    p=list(ImageOps.grayscale(im).resize((9,8)).getdata())
    return sum((p[y*9+x]>p[y*9+x+1])<<(y*8+x) for y in range(8) for x in range(8))
def gym(g):
    slug=g["slug"]
    if not re.fullmatch(r"[a-zA-Z0-9_-]+",slug): raise ValueError("invalid slug")
    folder=ROOT/slug; folder.mkdir(exist_ok=True,parents=True)
    candidates={}; pages=[]; extras=[]
    for m in g.get("media",[]):
        if m.get("url") and m.get("kind") in ("photo","logo"):
            candidates[m["url"]]={"url":m["url"],"source":m.get("source",""),"kind":m["kind"],"score":100,"license":m.get("license","da verificare"),"author":m.get("author",""),"reuse_allowed":bool(m.get("reuseAllowed"))}
    sources=[u for u in g.get("sources",[]) if isinstance(u,str) and valid(u) and not re.search(r"\.pdf(?:\?|#|$)",u,re.I)]
    sources.sort(key=lambda u:(bool(PAGEBAD.search(urlsplit(u).path)),not bool(GOOD.search(urlsplit(u).path))))
    def visit(u):
        cs,ls=scan(u,g); pages.append(u); extras.extend(ls)
        for c in cs:
            if c["url"] not in candidates or candidates[c["url"]]["score"]<c["score"]: candidates[c["url"]]=c
    for u in sources[:5]: visit(u)
    for u in [x for x in dict.fromkeys(extras) if x not in pages][:4]: visit(u)
    rows=[]; hashes=set(); percept=[]
    for kind,limit in (("photo",8),("logo",1)):
        accepted=0
        for c in sorted((x for x in candidates.values() if x["kind"]==kind),key=lambda x:-x["score"])[:(64 if kind=="photo" else 12)]:
            if accepted>=limit: break
            f=get(c["url"],22_000_000 if kind=="photo" else 8_000_000,c["source"])
            if not f: continue
            raw,ct,final=f; h=hashlib.sha256(raw).hexdigest()
            if h in hashes: continue
            w=hh=""; ext=None
            try:
                with Image.open(io.BytesIO(raw)) as im:
                    w,hh=im.size
                    if kind=="photo" and (min(w,hh)<400 or max(w,hh)<800 or max(w,hh)/min(w,hh)>4): continue
                    if kind=="logo" and (min(w,hh)<24 or max(w,hh)<80): continue
                    if w*hh>50_000_000: continue
                    im.load()
                    ext={"JPEG":"jpg","PNG":"png","WEBP":"webp","AVIF":"avif","GIF":"gif"}.get(im.format)
                    if kind=="photo":
                        if ext not in ("jpg","png","webp","avif"): continue
                        ph=dhash(im)
                        if any((ph^p).bit_count()<=5 for p in percept): continue
                        percept.append(ph)
            except Exception:
                if kind!="logo" or re.search(rb"<!DOCTYPE|<!ENTITY",raw,re.I): continue
                try:
                    root=ET.fromstring(raw)
                    if root.tag.split("}")[-1]!="svg": continue
                    if any(e.tag.split("}")[-1].lower() in ("script","foreignobject","iframe","object","embed","style") or any(k.split("}")[-1].lower().startswith("on") or (k.split("}")[-1].lower() in ("href","src") and not v.startswith("#")) or "url(" in v.lower() for k,v in e.attrib.items()) for e in root.iter()): continue
                    ext="svg"
                except (ET.ParseError,ValueError): continue
            if not ext: continue
            accepted+=1; name=("logo" if kind=="logo" else f"{slug}-{accepted:02d}")+"."+ext
            (folder/name).write_bytes(raw); hashes.add(h)
            rows.append(dict(gym_id=g["id"],slug=slug,name=g["name"],city=g.get("city",""),file=slug+"/"+name,kind=kind,source_page=c["source"],image_url=final,license=c["license"],author=c["author"],reuse_allowed=c["reuse_allowed"],review_status="verificare identita e diritti",width=w,height=hh,sha256=h))
    (folder/"fonti.json").write_text(json.dumps({"gym":g["name"],"sources":g.get("sources",[]),"pages_attempted":pages,"images":rows},ensure_ascii=False,indent=2),encoding="utf-8")
    return rows,dict(slug=slug,name=g["name"],city=g.get("city",""),images=sum(r["kind"]=="photo" for r in rows),logo_found=any(r["kind"]=="logo" for r in rows),status="da verificare")
def csvout(path,rows,keys):
    with path.open("w",encoding="utf-8-sig",newline="") as f:
        wr=csv.DictWriter(f,fieldnames=keys); wr.writeheader(); wr.writerows(rows)
def main():
    gyms=json.loads(Path("public/data/atlas/climbing-gyms-v1.json").read_text())["gyms"]
    ROOT.mkdir(exist_ok=True); rows=[]; stats=[]
    with ThreadPoolExecutor(max_workers=20) as pool:
        jobs={pool.submit(gym,g):g for g in gyms}
        for i,j in enumerate(as_completed(jobs),1):
            g=jobs[j]
            try: r,s=j.result()
            except Exception: r=[]; s=dict(slug=g["slug"],name=g["name"],city=g.get("city",""),images=0,logo_found=False,status="errore")
            rows.extend(r); stats.append(s)
            print(f"[{i}/{len(gyms)}] {s['slug']}: {s['images']} foto, logo={s['logo_found']}",flush=True)
    csvout(ROOT/"manifest.csv",rows,"gym_id slug name city file kind source_page image_url license author reuse_allowed review_status width height sha256".split())
    csvout(ROOT/"copertura.csv",stats,"slug name city images logo_found status".split())
    (ROOT/"LEGGIMI.txt").write_text("Materiale candidato per revisione privata. Non pubblicare senza verifica di soggetto, licenza e autorizzazione. Google Maps e social esclusi. Fonti nel manifest e in ogni cartella.\n")
    with zipfile.ZipFile("foto-palestre-cimabecco.zip","w",compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        for f in sorted(ROOT.rglob("*")):
            if f.is_file(): z.write(f,f.relative_to(ROOT))
    print("Totale foto:",sum(s["images"] for s in stats),"loghi:",sum(s["logo_found"] for s in stats),flush=True)
if __name__=="__main__": main()
