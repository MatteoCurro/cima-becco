#!/usr/bin/env python3
"""Build a local trial payload after identity, name, geometry, and source checks.
Outputs no approval, opening claim, routing/geosearch indication, or elevation.
"""
import argparse, collections, gzip, hashlib, json, math, re
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('stage',type=Path);p.add_argument('main',type=Path)
p.add_argument('source_notes',type=Path);p.add_argument('out',type=Path)
args=p.parse_args()
base,main,notes,out=args.stage,args.main,args.source_notes,args.out
rev=base/'review-remaining'
def read(p):return json.loads(p.read_bytes())
def rows(p):
    with gzip.open(p,'rt') as f: yield from map(json.loads,f)
def distance(a,b):
    x,y=map(math.radians,a[:2]);u,v=map(math.radians,b[:2])
    t=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((u-x)*.5)**2
    return 12742017*math.asin(math.sqrt(min(1,t)))
def chain(parts, start):
    aa=collections.defaultdict(set);edges=set()
    for part in parts:
        for a,b in zip(part,part[1:]):
            a,b=tuple(a[:2]),tuple(b[:2])
            if a==b:continue
            k=tuple(sorted((a,b)))
            assert k not in edges
            edges.add(k);aa[a].add(b);aa[b].add(a)
    ends=[a for a,n in aa.items() if len(n)==1]
    assert len(ends)==2 and max(map(len,aa.values()))==2 and start in ends
    x=[start];last=None
    while (opts:=aa[x[-1]]-{last}):
        assert len(opts)==1
        last=x[-1];x.append(next(iter(opts)))
        assert len(x)<=len(aa)
    assert len(x)==len(aa) and len(x)-1==len(edges)
    return [[*a,0] for a in x]
proof=read(rev/'cai-geometry-review.json')
source=read(notes)
titles={x['osmId']:x for x in read(rev/'cai-titles-review-v2.json')['candidateRows']}
road={x['osmId']:x for x in read(rev/'cai-orientation-gpx-proof.json')}
assert not (titles.keys()&road.keys())
local={x['osmId']:x for x in source['rows'] if x.get('editorialDisposition','').startswith('metadataReady')}
assert not (local.keys()&(titles.keys()|road.keys()))
proven={x['osmId']:x for x in proof['rows']}
if source['finalCandidateCount']!=len(titles)+len(road)+len(local):raise ValueError('Preflight count mismatch')
ids=set(titles)|set(road)|set(local)
raw=read(main/'public/data/routes-manifest.json')['lookup']
conf=main/'data/osm2cai/confirmed-ids-v1.json'
release=read(main/'data/osm2cai/public-release-v1.json')
assert hashlib.sha256(conf.read_bytes()).hexdigest()==release['idsSha256']
confirmed=set(read(conf))
assert ids<=confirmed
data={}
for f in sorted((base/'network-staging').glob('*.network.jsonl.gz')):
    region=int(f.name.split('.')[0])
    for a in rows(f):
        i=a['osmId'];m=proven.get(i);z=local.get(i)
        if i not in ids or (m and (region,m['caiId'],m['sda'])!=(m['regionalSourceId'],a['caiId'],a['sda'])):continue
        if not m and (z['caiId'],z['sda'])!=(a['caiId'],a['sda']):continue
        prev=data.setdefault(i,(region,a))
        if prev[1]!=a: raise ValueError(f'Cannot reconcile two source records: {i}')
assert set(data)==ids
line={}
for name,meta in proof['bySource'].items():
    f=base/'bulk-500'/name
    assert hashlib.sha256(f.read_bytes()).hexdigest()==meta['sha256']
    for row in rows(f):
        i=row['id'];m=proven.get(i)
        if i in ids and m and m['sourceFile']==name and (m['caiId'],m['sda'])==(row['caiId'],row['sda']):
            line[i]=row['coordinates']
# Documented starting node is paired with exact current OSM endpoint XY by
# supplement. All three are local QA, not area-search starts.
assert set(local)=={9857015,11628667,14753221}
for i in local:
    node,=read(notes.parent/f'{i}-start.json')['elements']
    assert node['type']=='node' and node['id']==local[i]['proposedStartNode']
    line[i]=chain(data[i][1]['parts'],(node['lon'],node['lat']))
for i,r in road.items():
    c=line[i]
    assert c[0]==r['oldFirst'] and c[-1]==r['oldLast']
    if r['reverse']: c=list(reversed(c))
    assert c[0]==r['first'] and c[-1]==r['last']
    line[i]=c
assert set(line)==ids
route=[];held={};evid=[];adj=collections.Counter()
for i in sorted(ids):
    region,a=data[i]
    slug=f'osm-hiking-{i}'
    cairef=a.get('ref')
    grade=a.get('technicalCAI')
    title=(local[i]['proposedTitle'] if i in local else (road.get(i) or titles[i])['title'])
    path=line[i]
    assert all(len(q)==3 and 6.5<=q[0]<=18.6 and 35.4<=q[1]<=47.2 for q in path)
    edges=[distance(x,y) for x,y in zip(path,path[1:])]
    dist=round(sum(edges)); km=(a.get('reported') or {}).get('distanceKm')
    if slug in raw or f'osm-ferrata-{i}' in raw: reason='rawIdCollision'
    elif grade not in ['T','E','EE'] or a['sda'] not in [3,4]:reason='scope'
    elif re.search('[<>]',title) or not 1<=len(title)<=100:reason='title'
    elif a.get('availabilitySourceStatus','') in ('non percorribile','parzialmente percorribile','percorribile parzialmente','chiuso'):reason='closure'
    elif len(path)<10 or dist<1000 or max(edges)>180 or not km or abs(dist-km*1000)>max(350,120*km):reason='geometry'
    else:reason=None
    if reason:
        held[i]=reason
        continue
    cairef=cairef if cairef and re.fullmatch(r'[A-Za-z0-9 -]{1,14}',cairef) else None
    r=dict(slug=slug,name=title,venueSlugs=[],distanceM=dist,gainM=0,lossM=0,
        elevationAvailable=False,loop=False,surface='trail',coordinates=[[round(x,7),round(y,7),0] for x,y,_ in path],
        source='curated',description='Sentiero del catasto CAI/INFOMONT.',country='Italy',
        sourceUrl=f'https://www.openstreetmap.org/relation/{i}',
        officialDescriptionUrl=f'https://osm2cai.cai.it/api/v2/hiking-route-osm/{i}',
        licence='ODbL 1.0 · © Club Alpino Italiano / INFOMONT · © OpenStreetMap contributors',
        activity='hike',trailRef=cairef,caiTrailNumber=cairef,caiDifficulty=grade,sourceUpdatedAt=a.get('sourceUpdatedAt'))
    if path[0][:2]==path[-1][:2]:r['loop']=True
    route.append(r)
    adj[(region,a['sda'])]+=1
    if i in local or i in road: evid.append(dict(id=i,points=len(path)))
stat=dict(scope='isolated payload test, not permission to publish',proposed=len(ids),gatePass=len(route),
          held=held,byRegionSda={f'{r[0]}-{r[1]}':v for r,v in adj.items()},explicitStartFixtures=evid)
print(json.dumps(stat,ensure_ascii=False,indent=2))
if len(route)>=400:
    out.write_bytes(gzip.compress((json.dumps(route,ensure_ascii=False,separators=(',',':'))+'\n').encode(),mtime=0))
