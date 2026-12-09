#!/usr/bin/env python3
"""Read-only CAI/OSM endpoint pilot. Requires PyOsmium (tested 4.3.2).
Run in a separate directory with region.pbf, verified distributor md5.txt,
live.json (public routes manifest), and input.json (skip/prior/skipPrior).
Set CAI_STAGE_DIR to the local cai-ingest folder and CAI_AUDIT_REGIONS to the
comma-separated regional source IDs for this extract. Optional CAI_AUDIT_MAX
(default 24 per region); CAI_AUDIT_SOURCE=full screens the full local regional
source, retaining the same geometric and catalog checks. Writes pilot-audit.json.
No catalogue, GPX, availability claim, or publication is produced.
"""
from collections import Counter, defaultdict
from pathlib import Path
import gzip, hashlib, json, math, os, re, sys, time
sys.path.insert(0,str(Path.cwd()/'pylib'))
import osmium as osm
base=Path(os.environ['CAI_STAGE_DIR'])
expected_md5=Path('md5.txt').read_text().split()[0].lower()
with open('region.pbf','rb') as binary:
 if hashlib.file_digest(binary,'md5').hexdigest()!=expected_md5:
  raise SystemExit('PBF checksum mismatch; do not use this extract')
job=json.loads(Path('input.json').read_text())
live=json.loads(Path('live.json').read_text())['lookup']
skip=set(job['skip']); prior={x['osm']:x['ends'] for x in job['prior'] if x['osm'] not in set(job.get('skipPrior',[]))}
regions=os.environ.get('CAI_AUDIT_REGIONS','26').split(',')
if os.environ.get('CAI_AUDIT_SOURCE')=='full':
 raw=[{'osmId':json.loads(l)['osmId']} for area in regions for l in gzip.open(base/'network-staging'/f'{int(area)}.network.jsonl.gz','rt')]
else:
 raw=json.loads((base/'review-remaining/cai-access-review-747.json').read_text())['rows']
eligible={x['osmId']:x for x in raw if x['osmId'] not in skip and all(f'osm-{kind}-{x["osmId"]}' not in live for kind in ('hiking','ferrata'))}
scope={int(x) for x in regions}
def metric(x,y):return 111195*math.hypot((x[0]-y[0])*math.cos(math.radians(x[1])),x[1]-y[1])
def road_tag(t):return t.get('highway') in {'residential','tertiary','secondary','unclassified','living_street','primary','pedestrian'} and t.get('access') not in ('no','private') and t.get('foot') not in ('no','private')
def is_numeric_or_fragment(s):
 return not s or bool(re.match(r'^(?:bivio|intersezione|incrocio|sentiero|innesto|quota)\b|^[0-9\W]+$',s,re.I))
rows={}
for area in scope:
 for line in gzip.open(base/'network-staging'/f'{area}.network.jsonl.gz','rt'):
  r=json.loads(line); i=r['osmId']; d=r['reported'].get('distanceKm')
  if i not in eligible or r['sda'] not in (3,4) or not d or not 1<=d<=55 or r['technicalCAI'] not in ('E','EE','T'):continue
  if str(r.get('availabilitySourceStatus') or '').lower() in {'non percorribile','percorribile parzialmente','parzialmente percorribile'}:continue
  if re.search(r'\b(?:ferrata|attrezzat[oa]|klettersteig)\b',' '.join(r.get(k) or '' for k in ('name','startLabel','endLabel')),re.I):continue
  r['sourceRegion']=area; r['rank']=(is_numeric_or_fragment(r['startLabel'])+is_numeric_or_fragment(r['endLabel']),-r['sda'],abs(d-7),i)
  rows.setdefault(area,[]).append(r)
sources={r['osmId']:r for a in rows for r in sorted(rows[a],key=lambda q:q['rank'])[:int(os.environ.get('CAI_AUDIT_MAX','24'))]}
t=time.monotonic();print('selected',len(sources),'prior for endpoint rescan',len(prior),flush=True)
rels={}; allways=set()
def run(typ,ids):
 return osm.FileProcessor('region.pbf',typ).with_filter(osm.filter.IdFilter(ids))
for r in run(osm.osm.RELATION,set(sources)):
 tags=dict(r.tags)
 if tags.get('route') not in ('hiking','foot','walking'):continue
 mem=[m.ref for m in r.members if m.type=='w']
 if not mem or any(m.type=='r' or m.type=='w' and m.role not in ('','forward','backward') for m in r.members):continue
 rels[r.id]=(r.version,mem)
 allways.update(mem)
knownways={}
for w in run(osm.osm.WAY,allways):
 knownways[w.id]=[n.ref for n in w.nodes]
ends=set(x for v in prior.values() for x in v); good={}; statuses={}
for i,(vers,mem) in rels.items():
 graph=defaultdict(set); bad=False
 for way in mem:
  seq=knownways.get(way,[])
  if len(seq)<2:bad=True;break
  for a,b in zip(seq,seq[1:]):
   if a==b or b in graph[a]:bad=True;break
   graph[a].add(b);graph[b].add(a)
  if bad: break
 ee=[n for n,ng in graph.items() if len(ng)==1]
 if bad or len(ee)!=2 or max(map(len,graph.values()),default=0)>2:
  statuses[i]='missing_or_branched_or_loop';continue
 chain=[ee[0]]
 while chain[-1]!=ee[1]:
  nxt=list(graph[chain[-1]]-set(chain[-2:-1]))
  if len(nxt)!=1 or len(chain)>len(graph):break
  chain.append(nxt[0])
 if chain[-1]!=ee[1] or len(chain)!=len(graph):statuses[i]='disconnected';continue
 good[i]=(vers,chain)
 ends.update(ee)
print('graph',len(good),'endpoints',len(ends),'sec',round(time.monotonic()-t,1),flush=True)
wanted=set(ends)
for v in good.values():wanted.update(v[1])
coords={}
for n in run(osm.osm.NODE,wanted):
 if n.location.valid():coords[n.id]=(n.location.lon,n.location.lat)
road=defaultdict(list)
types=[('highway',x) for x in ('residential','tertiary','secondary','unclassified','living_street','primary','pedestrian')]
for w in osm.FileProcessor('region.pbf',osm.osm.WAY).with_filter(osm.filter.TagFilter(*types)):
 shared=[n.ref for n in w.nodes if n.ref in ends]
 if shared:
  tags=dict(w.tags)
  if road_tag(tags):
   row={'id':w.id,'version':w.version,**{k:tags[k] for k in ('highway','name','ref','access','foot','surface') if k in tags}}
   for e in set(shared):road[e].append(row)
def roadrec(e):
 return {'node':e,'present':e in coords,'roads':road[e]}
approved=[]; reviews=[]; all_graph=[]
for idr,(version,chain) in good.items():
 q=sources[idr]
 if any(n not in coords for n in chain):statuses[idr]='missing_coords';continue
 def edge(x,y):return tuple(sorted((x,y)))
 def pseg(p,a,b):
  k=math.cos(math.radians(p[1]))
  ax=(a[0]-p[0])*k;ay=a[1]-p[1];bx=(b[0]-p[0])*k;by=b[1]-p[1];dx,dy=bx-ax,by-ay
  norm=dx*dx+dy*dy; t=max(0,min(1,-(ax*dx+ay*dy)/norm)) if norm else 0
  return 111195*math.hypot(ax+t*dx,ay+t*dy)
 def max_unmatched(first,second):
  av={v for e in first for v in e};bv={v for e in second for v in e}
  if len(av-bv)*len(second)>250000:return None
  return round(max((min(pseg(v,a,b) for a,b in second) for v in av-bv),default=0),2)
 sp={edge(tuple(a[:2]),tuple(b[:2])) for p in q['parts'] for a,b in zip(p,p[1:]) if a[:2]!=b[:2]}
 p=[coords[n] for n in chain]
 sm={edge(a,b) for a,b in zip(p,p[1:]) if a!=b}
 d=[metric(a,b) for a,b in zip(p,p[1:])]
 distance=sum(d); declared=1000*q['reported']['distanceKm']
 if max(d)>180 or abs(distance-declared)>max(350,declared*.12):
  statuses[idr]=('gap_and_length' if max(d)>180 and abs(distance-declared)>max(350,declared*.12) else 'gap' if max(d)>180 else 'length');continue
 r=dict(relationVersion=version,osmId=idr,caiId=q['caiId'],sda=q['sda'],ref=q['ref'],sourceRegion=q['sourceRegion'],startLabel=q['startLabel'],endLabel=q['endLabel'],declaredDistanceM=declared,totalM=round(distance),maxLegM=round(max(d),2),sharedEdges=len(sp&sm),osmEdges=len(sm),officialEdges=len(sp),endpoints=[roadrec(chain[0]),roadrec(chain[-1])])
 if sp==sm:statuses[idr]='exact_source_edges';approved.append(r)
 elif len(sp&sm)/max(len(sp),len(sm),1)>=.95:
  r.update(maxOfficialVertexToOSMSegmentM=max_unmatched(sp,sm),maxOSMVertexToOfficialSegmentM=max_unmatched(sm,sp))
  statuses[idr]='high_overlap_hold';reviews.append(r)
 else: statuses[idr]='source_divergence'
 all_graph.append(r)
p_rows=[dict(osmId=i,endpoints=[roadrec(n) for n in ll]) for i,ll in prior.items()]
out={'scope':'preflight only: one mapped adjacent road does not prove a valid arrival, public pedestrian access or current opening','pbfMd5':Path('md5.txt').read_text().split()[0],'publicManifestSha256':hashlib.sha256(Path('live.json').read_bytes()).hexdigest(),'publicTotal':len(live),'regionSourceIds':sorted(scope),'selected':len(sources),'selectedIds':sorted(sources),'relFound':len(rels),'graphPass':len(good),'sourceEligibleByRegion':{k:len(v) for k,v in rows.items()},'results':dict(Counter(statuses.values())),'prior':p_rows,'exact':approved,'overlapHold':reviews,'elapsedSeconds':round(time.monotonic()-t,1)}
Path('pilot-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
print({**{k:v for k,v in out.items() if k not in ('prior','exact','overlapHold')},'priorEndpointPresent':sum(x['present'] for r in p_rows for x in r['endpoints']),'priorEitherRoad':sum(any(x['roads'] for x in r['endpoints']) for r in p_rows),'priorBothRoads':sum(all(x['roads'] for x in r['endpoints']) for r in p_rows),'newExactEitherRoad':sum(any(x['roads'] for x in r['endpoints']) for r in approved),'newExactBothRoads':sum(all(x['roads'] for x in r['endpoints']) for r in approved)},flush=True)
