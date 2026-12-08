#!/usr/bin/env python3
"""Audit a bounded set of downloaded OSM full relations against CAI snapshots. No writes or publication."""
from pathlib import Path
from collections import Counter,defaultdict,deque
from math import radians,sin,cos,asin,sqrt
import argparse,gzip,hashlib,json
ap=argparse.ArgumentParser(description=__doc__)
ap.add_argument('stage',type=Path)
ap.add_argument('osm',type=Path)
ap.add_argument('manifest',type=Path)
a=ap.parse_args(); raws=a.osm
def dist(a,b):
 x,y=map(radians,a[:2]); u,v=map(radians,b[:2])
 t=sin((y-v)*.5)**2+cos(y)*cos(v)*sin((u-x)*.5)**2
 return 12742017*asin(sqrt(min(1,t)))
def bounds(paths):
 c=Counter(); xy={}
 for path in paths:
  for a,b in zip(path,path[1:]):
   if a!=b: c.update((a,b))
 return [k for k,v in c.items() if v==1]
ids={int(p.stem) for p in raws.glob('[0-9]*.json')}
prior={}
for p in sorted(a.stage.glob('*.network.jsonl.gz')):
 with gzip.open(p,'rt') as f:
  for row in map(json.loads,f):
   if row['osmId'] in ids:
    existing=prior.setdefault(row['osmId'],row)
    if any(existing.get(k)!=row.get(k) for k in ('sda','caiId','ref','startLabel','endLabel','technicalCAI','parts')):
     raise ValueError(f"Conflicting snapshots for {row['osmId']}")
live=json.loads(a.manifest.read_text())['lookup']
result=[]
for i in sorted(ids):
 p=prior[i]
 raw=(raws/f'{i}.json').read_bytes()
 obj=json.loads(raw)['elements']
 n={x['id']:(x['lon'],x['lat']) for x in obj if x['type']=='node'}
 w={x['id']:x for x in obj if x['type']=='way'}
 r=next(x for x in obj if x['type']=='relation' and x['id']==i)
 members=[q for q in r['members'] if q['type']=='way']
 ids0=[q['ref'] for q in members]
 paths=[w[k]['nodes'] for k in ids0]
 ends=bounds(paths)
 deg=Counter(y for pth in paths for a,b in zip(pth,pth[1:]) for y in (a,b) if a!=b)
 g=defaultdict(set)
 for x in paths:
  for a,b in zip(x,x[1:]):
   if a!=b: g[a].add(b); g[b].add(a)
 todo=deque(ends[:1]); seen=set(todo)
 while todo:
  for b in g[todo.popleft()]-seen: seen.add(b); todo.append(b)
 pathxy=[[n[x] for x in path] for path in paths]
 hist=[[tuple(x[:2]) for x in path] for path in p['parts']]
 he=bounds(hist)
 f=lambda paths:Counter(tuple(sorted((a,b))) for path in paths for a,b in zip(path,path[1:]) if a!=b)
 aa=f(hist);bb=f(pathxy)
 leg=[dist(a,b) for path in pathxy for a,b in zip(path,path[1:])]
 out=dict(osmId=i,caiId=p['caiId'],osmSha256=hashlib.sha256(raw).hexdigest(),sda=p['sda'],ref=p['ref'],start=p['startLabel'],end=p['endLabel'],grade=p['technicalCAI'],availability=p.get('availabilitySourceStatus'),
      distinctMembers=len(set(ids0))==len(ids0),otherMembers=[q['type'] for q in r['members'] if q['type']!='way'],roles=sorted(set(q['role'] for q in members)),
      simpleConnectedChain=len(ends)==2 and len(seen)==len(g) and max(deg.values(),default=0)<=2,
      sameEnds=sorted(he)==sorted(n[k] for k in ends),osmEndNodes=ends,firstPartStartMatchesEnd=hist[0][0] in [n[k] for k in ends],
      sharedEdges=sum((aa&bb).values()),caiEdges=sum(aa.values()),osmEdges=sum(bb.values()),distanceM=round(sum(leg)),maxGapM=round(max(leg),1),
      explicitFootOrAccessRestriction=[k for k in ids0 if any(w[k].get('tags',{}).get(t) in ('no','private','closed') for t in ('foot','access')) or any('conditional' in t and t.split(':')[0] in ('foot','access') for t in w[k].get('tags',{}))],
      manifestIdCollision=any(k+str(i) in live for k in ('osm-hiking-','osm-ferrata-')))
 result.append(out)
print(json.dumps(dict(scope='isolated source comparison, not approval/opening',liveTotal=len(live),rows=result),ensure_ascii=False,indent=2))
