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
ap.add_argument('--report-source-conflicts',action='store_true',help='Read-only triage: count conflicting or missing source IDs separately; do not score them.')
a=ap.parse_args(); raws=a.osm
def dist(a,b):
 x,y=map(radians,a[:2]); u,v=map(radians,b[:2])
 t=sin((y-v)*.5)**2+cos(y)*cos(v)*sin((u-x)*.5)**2
 return 12742017*asin(sqrt(min(1,t)))

def ordered_simple_path(paths, start):
 """Build one non-branching chain from exact coordinates; never add edges."""
 adj=defaultdict(set)
 edge_count=0
 for part in paths:
  for a,b in zip(part,part[1:]):
   if a==b: continue
   if b in adj[a]: return None
   adj[a].add(b); adj[b].add(a); edge_count+=1
 if start not in adj or len(adj[start])!=1 or any(len(v)>2 for v in adj.values()):
  return None
 out=[start]; prev=None
 while True:
  successors=adj[out[-1]]-{prev}
  if not successors: break
  prev=out[-1]; out.append(next(iter(successors)))
  if len(out)>len(adj): return None
 return out if len(out)==len(adj)==edge_count+1 else None

def collinear_additions(fine, a, b, tol_m=0.03):
 """Interior points in order, never endpoints shifted or replacement bends."""
 scale_x=111195*cos(radians((a[1]+b[1])/2))
 u=((b[0]-a[0])*scale_x,(b[1]-a[1])*111195)
 uu=u[0]**2+u[1]**2
 if not uu:return None
 prior=0; max_m=0
 for p in fine:
  v=((p[0]-a[0])*scale_x,(p[1]-a[1])*111195)
  t=(u[0]*v[0]+u[1]*v[1])/uu
  if not prior<t<1:return None
  offset=sqrt((v[0]-t*u[0])**2+(v[1]-t*u[1])**2)
  if offset>tol_m:return None
  max_m=max(max_m,offset);prior=t
 return max_m

def compare_subdivisions(cai, osm, starts):
 """Report densification only; access, distances and other gates are separate."""
 if len(starts)!=2:return None
 a=ordered_simple_path(cai,starts[0]); b=ordered_simple_path(osm,starts[0])
 if not a or not b or a[-1]!=b[-1] or a[-1]!=starts[1]:return None
 anchors=set(a)&set(b)
 ca=[p for p in a if p in anchors]; cb=[p for p in b if p in anchors]
 if ca!=cb:return None
 ai={p:i for i,p in enumerate(a)}; bi={p:i for i,p in enumerate(b)}
 n_a=n_b=blocks=0; worst=0
 for l,r in zip(ca,ca[1:]):
  mid_a=a[ai[l]+1:ai[r]];mid_b=b[bi[l]+1:bi[r]]
  if not mid_a and not mid_b:continue
  if mid_a and mid_b:return None
  offset=collinear_additions(mid_a or mid_b,l,r)
  if offset is None:return None
  blocks+=1; n_a+=len(mid_a);n_b+=len(mid_b);worst=max(worst,offset)
 return dict(onlySubdivision=bool(blocks),blocks=blocks,caiExtraVertices=n_a,osmExtraVertices=n_b,maxOffsetM=round(worst,4))

def bounds(paths):
 c=Counter(); xy={}
 for path in paths:
  for a,b in zip(path,path[1:]):
   if a!=b: c.update((a,b))
 return [k for k,v in c.items() if v==1]
ids={int(p.stem) for p in raws.glob('[0-9]*.json')}
prior={}; conflicts=set()
for p in sorted(a.stage.glob('*.network.jsonl.gz')):
 with gzip.open(p,'rt') as f:
  for row in map(json.loads,f):
   if row['osmId'] in ids:
    existing=prior.setdefault(row['osmId'],row)
    if any(existing.get(k)!=row.get(k) for k in ('sda','caiId','ref','startLabel','endLabel','technicalCAI','parts')):
     if not a.report_source_conflicts:raise ValueError(f"Conflicting snapshots for {row['osmId']}")
     conflicts.add(row['osmId'])
live=json.loads(a.manifest.read_text())['lookup']
result=[]
missing=ids-prior.keys()
if missing and not a.report_source_conflicts:raise ValueError(f'Missing snapshots: {sorted(missing)}')
for i in sorted(ids-conflicts-missing):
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
 same_ends=sorted(he)==sorted(n[k] for k in ends)
 simple_chain=len(ends)==2 and len(seen)==len(g) and max(deg.values(),default=0)<=2
 subdivision=compare_subdivisions(hist,pathxy,sorted(he)) if simple_chain and same_ends and aa!=bb else None
 leg=[dist(a,b) for path in pathxy for a,b in zip(path,path[1:])]
 out=dict(osmId=i,caiId=p['caiId'],osmSha256=hashlib.sha256(raw).hexdigest(),sda=p['sda'],ref=p['ref'],start=p['startLabel'],end=p['endLabel'],grade=p['technicalCAI'],availability=p.get('availabilitySourceStatus'),
      distinctMembers=len(set(ids0))==len(ids0),otherMembers=[q['type'] for q in r['members'] if q['type']!='way'],roles=sorted(set(q['role'] for q in members)),
      simpleConnectedChain=simple_chain,
      sameEnds=same_ends,subdivision=subdivision,osmEndNodes=ends,firstPartStartMatchesEnd=hist[0][0] in [n[k] for k in ends],
      sharedEdges=sum((aa&bb).values()),caiEdges=sum(aa.values()),osmEdges=sum(bb.values()),distanceM=round(sum(leg)),maxGapM=round(max(leg),1),
      explicitFootOrAccessRestriction=[k for k in ids0 if any(w[k].get('tags',{}).get(t) in ('no','private','closed') for t in ('foot','access')) or any('conditional' in t and t.split(':')[0] in ('foot','access') for t in w[k].get('tags',{}))],
      observedWayHazards=[{'id':k,'tags':{t:v for t,v in w[k].get('tags',{}).items() if t.startswith(('hazard','condition','trail_visibility','disused','abandoned','construction'))}} for k in ids0 if any(t.startswith(('hazard','condition','disused','abandoned','construction')) for t in w[k].get('tags',{}))],
      manifestIdCollision=any(k+str(i) in live for k in ('osm-hiking-','osm-ferrata-')))
 result.append(out)
print(json.dumps(dict(scope='isolated source comparison, not approval/opening',liveTotal=len(live),sourceConflicts=sorted(conflicts),missingSnapshots=sorted(missing),rows=result),ensure_ascii=False,indent=2))
