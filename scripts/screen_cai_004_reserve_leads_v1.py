#!/usr/bin/env python3
"""Read-only CAI reserve screen. Emits leads, not release data or open status."""
import argparse, concurrent.futures, gzip, hashlib, json, math, re, unicodedata
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

def read(p): return json.loads(p.read_bytes())
def edge_key(parts):
    edges = [tuple(sorted((tuple(a[:2]), tuple(b[:2]))))
             for part in parts for a,b in zip(part,part[1:]) if a[:2]!=b[:2]]
    return hashlib.sha256(json.dumps(sorted(edges),separators=(',',':')).encode()).digest()
def distance(a,b):
    x,y=map(math.radians,a[:2]); u,v=map(math.radians,b[:2])
    t=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((x-u)*.5)**2
    return 12742017*math.asin(math.sqrt(min(1,t)))
def endpoints(parts):
    g=defaultdict(set)
    for part in parts:
        for a,b in zip(part,part[1:]):
            a,b=tuple(a[:2]),tuple(b[:2])
            if a==b:continue
            if b in g[a]:return None
            g[a].add(b);g[b].add(a)
    out=sorted(x for x,n in g.items() if len(n)==1)
    if len(out)!=2 or max(map(len,g.values()))!=2 or len(g)<10:return None
    seen={out[0]}; pending=[out[0]]
    while pending:
        for q in g[pending.pop()]-seen:seen.add(q);pending.append(q)
    return out if len(seen)==len(g) else None
def named(label):
    l=unicodedata.normalize("NFKC",label or "").strip().casefold()
    return len(l)>=4 and not re.fullmatch(r'(?:(?:sentiero|percorso|bivio|innesto|incrocio)\s*)?\d+[a-z]?',l)
def overlaps(candidate, existing, tolerance=110):
    a,b=candidate; x,y=existing
    return min(max(distance(a,x),distance(b,y)),max(distance(a,y),distance(b,x)))<=tolerance
def pickable(r, leads, blocked, signed, lookup, sdas=(4,)):
    i=r.get('osmId')
    return i in leads and i in signed and i not in blocked and not any(
        f'osm-{kind}-{i}' in lookup for kind in ('hiking','ferrata')
    ) and r.get('sda') in sdas and r.get('technicalCAI') in {'T','E','EE'} and (
        r.get('availabilitySourceStatus') or ''
    ).lower() in {'','sconosciuto','percorribile'} and bool(r.get('ref')) and all(
        named(r.get(k)) for k in ('startLabel','endLabel')
    )
def archive_tile(live, p):
    lon,lat=p
    return {f for t in live['tiles'] if (
        t['bbox'][1]-.008<=lon<=t['bbox'][3]+.008 and t['bbox'][0]-.008<=lat<=t['bbox'][2]+.008)
        for f in t['files']}
def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('stage',type=Path); a.add_argument('ids', type=Path)
    a.add_argument('work',type=Path)
    a.add_argument('--sda',type=int,choices=(3,4),action='append',help='Filter SDA; defaults to 4. SDA is validation status, not opening/difficulty.')
    p=a.parse_args(); w=p.work; sdas=tuple(p.sda or [4])
    live=read(w/'live.json'); raw=read(w/'raw.json')
    signed_bytes=(w/'confirmed.json').read_bytes()
    if hashlib.sha256(signed_bytes).hexdigest()!=read(w/'release.json')['idsSha256']:
        raise ValueError('CAI IDs do not match signed manifest')
    signed=set(json.loads(signed_bytes)); leads=set(read(p.ids))
    blocked=set(read(w/'blocked.json'))
    pm=next(x for x in read(w/'preview.json')['batches'] if x['id']=='004')
    draft={}
    for i,part in enumerate(pm['parts'],1):
        content=(w/'parts'/f'{i:02}.gz').read_bytes()
        if hashlib.sha256(content).hexdigest()!=part['sha256']:raise ValueError('digest mismatch')
        for q in json.loads(gzip.decompress(content)):
            if q['slug'] in draft:raise ValueError('non-unique draft slug')
            draft[q['slug']]=q
    if len(draft)!=400:raise ValueError('unexpected held batch size')
    for slug in draft:blocked.add(int(slug.rsplit('-',1)[-1]))
    lookup=live['lookup'].keys()|raw['lookup'].keys()
    rows={}
    for f in sorted(p.stage.glob('*.network.jsonl.gz')):
        with gzip.open(f,'rt') as s:
            for r in map(json.loads,s):
                if not pickable(r,leads,blocked,signed,lookup,sdas):continue
                q=r['parts']; ends=endpoints(q)
                if ends is None:continue
                legs=[distance(a,b) for z in q for a,b in zip(z,z[1:])]
                km=(r.get('reported') or {}).get('distanceKm')
                d=sum(legs)
                if d<1000 or max(legs)>180 or not km or abs(d-km*1000)>max(350,120*km):continue
                i=r['osmId']
                v=(r,ends,round(d),edge_key(q))
                if i in rows and rows[i]!=v:raise ValueError(f'conflicting identities {i}')
                rows[i]=v
    files={i:set().union(*(archive_tile(live,x) for x in ends)) for i,(_,ends,_,_) in rows.items()}
    def fetch(path):
        if not re.fullmatch(r'routes-tiles/[a-z0-9_]+\.json',path):raise ValueError('unexpected shard path')
        with urlopen('https://www.cimabecco.it/data/'+path,timeout=12) as res:
            return path,json.load(res)['routes']
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        shards=dict(pool.map(fetch,sorted(set().union(*files.values()))))
    result=[]; stage_keys=defaultdict(list)
    for i,(_,ends,length,digest) in rows.items():stage_keys[digest].append(i)
    for i,(r,ends,length,digest) in sorted(rows.items()):
        public={q['slug']:q for f in files[i] for q in shards[f] if q['slug'] in live['lookup']}
        matches=[]
        for scope,entries in [('live',public),('held-draft',draft)]:
            for slug,q in entries.items():
                c=q.get('coordinates'); d=q.get('distanceM')
                if not c or len(c)<2 or not d or not .87*length<=d<=1.15*length or not overlaps(ends,(c[0],c[-1])):continue
                matches.append({'scope':scope,'slug':slug,'sameEdges':edge_key([c])==digest})
        peers=sorted(set(stage_keys[digest])-{i})
        result.append({'osmId':i,'caiId':r['caiId'],'sda':r['sda'],'ref':r['ref'],'from':r['startLabel'],'to':r['endLabel'],
          'lengthM':length,'publicRowsCompared':len(public),'draftRowsCompared':len(draft),
          'matches':matches,'exactPeerIds':peers,'needsManualIdentityReview':bool(matches or peers)})
    print(json.dumps({'scope':'lead screen only: no route payload, availability inference or publication',
          'sdaFilter':sdas,'signedInputIds':len(leads&signed),'publicTotal':live['routeCount'],'shardsFetched':len(shards),
          'counts':{'passingMetadataGeometry':len(rows),'possibleDuplicates':sum(x['needsManualIdentityReview'] for x in result),
          'publicExactDuplicates':sum(any(y['sameEdges'] and y['scope']=='live' for y in x['matches']) for x in result)},
          'rows':result},ensure_ascii=False,indent=2))
if __name__=='__main__':main()

