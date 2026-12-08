#!/usr/bin/env python3
"""Read-only local reserve preflight; never produces a release payload."""
import argparse,collections,gzip,hashlib,json,math,re
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('stage',type=Path);p.add_argument('proof',type=Path);p.add_argument('root',type=Path)
ns=p.parse_args()
def read(path):return json.loads(path.read_bytes())
def distance(a,b):
 x,y=map(math.radians,a);u,v=map(math.radians,b)
 t=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((u-x)*.5)**2
 return 12742017*math.asin(math.sqrt(min(1,t)))
def chain(parts,start):
 g=collections.defaultdict(set)
 for part in parts:
  for a,b in zip(part,part[1:]):
   a,b=tuple(a[:2]),tuple(b[:2])
   if a==b:continue
   if b in g[a]:raise ValueError('duplicate edge')
   g[a].add(b);g[b].add(a)
 ends={n for n,s in g.items() if len(s)==1}
 if len(ends)!=2 or start not in ends or max(map(len,g.values()))!=2:raise ValueError('not a simple chain')
 path=[start];last=None
 while (q:=g[path[-1]]-{last}):
  if len(q)!=1 or len(path)>=len(g):raise ValueError('cycle')
  last=path[-1];path.append(next(iter(q)))
 if len(path)!=len(g):raise ValueError('disconnected component')
 return path
def geometry_sha(path):
 q=sorted(sorted((a,b)) for a,b in zip(path,path[1:]))
 return hashlib.sha256(json.dumps(q,separators=(',',':')).encode()).hexdigest()
claims=read(ns.proof);assumptions={q['osmId']:q for q in claims}
if len(assumptions)!=len(claims):raise ValueError('duplicate claim')
lookup=read(ns.root/'raw.json')['lookup']
live=read(ns.root/'live.json')['lookup']
staged=set(read(ns.root/'draftids.json'))
confirmed_raw=(ns.root/'confirmed.json').read_bytes()
if hashlib.sha256(confirmed_raw).hexdigest()!=read(ns.root/'release.json')['idsSha256']:raise ValueError('invalid signed CAI ID list')
confirmed=set(json.loads(confirmed_raw))
catalog={}
for f in ns.stage.glob('*.network.jsonl.gz'):
 with gzip.open(f,'rt') as s:
  for row in map(json.loads,s):
   i=row['osmId']
   if i in assumptions and catalog.setdefault(i,row)!=row:raise ValueError(f'conflicting snapshot {i}')
out=[]
for i,q in assumptions.items():
 item={**q,'disposition':'fail'}
 try:
  r=catalog[i]; slug=f'osm-hiking-{i}'
  item.update(caiId=r['caiId'],sda=r['sda'],grade=r['technicalCAI'],rawRef=r.get('ref'))
  if i not in confirmed or i in staged or slug in lookup or slug in live or f'osm-ferrata-{i}' in lookup:raise ValueError('missing CAI identity or duplicate')
  if r['sda'] not in (3,4) or r['technicalCAI'] not in ('T','E','EE'):raise ValueError('outside batch grade/scope')
  if r.get('availabilitySourceStatus') in ('non percorribile','parzialmente percorribile','percorribile parzialmente','chiuso'):raise ValueError('CAI source restriction')
  if not 1<=len(q['title'])<=100 or re.search('[<>]',q['title']):raise ValueError('invalid title')
  if 'coordinate' in q:
   start=tuple(q['coordinate'])
  else:
   n,=read(ns.root/'nodes'/f"{q['startNode']}.json")['elements']
   if n['type']!='node' or n['id']!=q['startNode']:raise ValueError('wrong start node')
   start=n['lon'],n['lat']
  path=chain(r['parts'],start)
  if not all(6.5<=x<=18.6 and 35.4<=y<=47.2 for x,y in path):raise ValueError('geo scope')
  edges=[distance(a,b) for a,b in zip(path,path[1:])]
  dist=round(sum(edges)); km=(r.get('reported') or {}).get('distanceKm')
  item.update(points=len(path),distanceM=dist,reportedKm=km,maxGapM=round(max(edges),1),first=path[0],last=path[-1],originalUndirectedEdgesSha256=geometry_sha(path))
  if len(path)<10 or dist<1000 or max(edges)>180 or not km or abs(dist-km*1000)>max(350,120*km):raise ValueError('geometry/distance gate')
  item.update(disposition='fixture_pass',elevationPublished=False)
 except (FileNotFoundError,KeyError,ValueError) as e:
  item['reason']=str(e)
 out.append(item)
print(json.dumps(dict(scope='proof-only, never output route data, deploy or approve',fixturePassed=sum(x['disposition']=='fixture_pass' for x in out),total=len(out),rows=out),ensure_ascii=False,indent=2))
