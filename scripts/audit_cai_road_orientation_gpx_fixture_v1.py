#!/usr/bin/env python3
"""Read-only orientation/GPX fixture generator, never writes Atlante."""
import argparse, collections, gzip, hashlib, json, math
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('review_dir', type=Path)
p.add_argument('extracts',type=Path)
p.add_argument('output',type=Path)
a=p.parse_args()
r=a.review_dir
ledger=json.loads((r/'cai-metadata-preflight-summary.json').read_text())
geo=json.loads((r/'cai-geometry-review.json').read_text())
road={x['id']:x for x in json.loads((r/'cai-coded-road-review.json').read_text())}
idx={x['osmId']:x for x in geo['rows']}
sample={x['osmId']:x for x in ledger['rescues']}
assert len(sample)==6
files={x['sourceFile'] for i,x in idx.items() if i in sample}
found={}
for name in files:
 spec=geo['bySource'][name]
 path=a.extracts/name
 assert hashlib.sha256(path.read_bytes()).hexdigest()==spec['sha256']
 for row in map(json.loads,gzip.open(path,'rt')):
    i=row['id']
    if i in sample and idx[i]['sourceFile']==name:
        assert i not in found
        found[i]=row
assert set(found)==set(sample)
def edges(path):
 return collections.Counter(tuple(sorted((tuple(a),tuple(b)))) for a,b in zip(path,path[1:]))
out=[]
for i,pick in sorted(sample.items()):
 observation=road[i]
 row=found[i]
 assert pick["caiId"]==row["caiId"] and pick["sda"]==row["sda"]
 linked=[i for i,e in enumerate(observation['edges']) if e['matchedRoads']]
 assert len(linked)==1
 end=linked[0]
 assert observation['edges'][end]['nodeId']==pick['nodeId']
 assert (end==1)==pick['requiresReverseOfArchivedLine']
 before=row['coordinates']
 assert len(before)>=10 and all(6.5<=x[0]<=18.6 and 35.4<=x[1]<=47.2 for x in before)
 pts=before[::-1] if end else before
 assert edges(before)==edges(pts) and len(pts)==len(before)
 reported=row['reported']
 known_z=all(len(p)==3 and type(p[2]) in (int,float) and math.isfinite(p[2]) and -30<=p[2]<=4900 for p in pts)
 official_metrics=all(type(reported.get(k)) in (int,float) and math.isfinite(reported[k]) and 0<=reported[k]<6000 for k in ('gainM','lossM'))
 source_has_height=known_z and official_metrics and max(p[2] for p in pts)!=min(p[2] for p in pts)
 # Explicitly avoid putting the app's null-coordinate elevation placeholder in GPX.
 out.append(dict(osmId=i,title=pick["title"],caiId=row['caiId'],sourceSda=row['sda'],reverse=end==1,
   oldFirst=before[0],oldLast=before[-1],first=pts[0],last=pts[-1],startNodeId=pick['nodeId'],
   elevationAvailable=source_has_height,nVertices=len(pts),
   points=[[p[0],p[1],p[2] if source_has_height else 0] for p in pts]))
a.output.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
