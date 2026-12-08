#!/usr/bin/env python3
"""Public topoguide inventory, geographic coverage audit; archive only."""
import argparse, csv, json, hashlib, time, sqlite3
from pathlib import Path
from collections import Counter
from urllib.parse import urlencode
from urllib.request import Request,urlopen
from urllib.error import HTTPError,URLError
from datetime import datetime,timezone
from collect_specialist_sources import bbox,point,listdocs
from macro_import import UA,save,read
BASE='https://api.camptocamp.org'
ACT={'mountain_climbing','rock_climbing','snow_ice_mixed','ice_climbing','hiking','via_ferrata','snowshoeing','skitouring'}
WT={'summit','pass','lake','waterfall','locality','access','climbing_outdoor','climbing_indoor','hut','gite','shelter','bivouac','camp_site','base_camp','waterpoint','weather_station','webcam','misc'}
# Geographic envelopes, not legal country boundaries. Atlas match later.
AREAS=[('alps_west',5.0,43.5,8.0,47.8),('alps_central',8.0,45.0,12.0,48.5),('alps_east',12.0,45.0,16.9,48.5),('italy_northwest',6.5,43.5,12.0,45.0),('italy_northeast',12.0,43.5,14.0,45.0),('italy_central',9.4,41.5,14.9,43.5),('italy_south',12.8,37.8,18.7,41.5),('sicily',12.0,35.4,15.9,38.8),('sardinia',8.0,38.7,10.0,41.4)]
PAGE=500
class Stop(Exception):pass
class Client:
 def __init__(self,out):self.out=out;self.calls=0;self.errors=[];self.stopped=None
 def get(self,endpoint,params):
    url=BASE+'/'+endpoint+'?'+urlencode(params)
    path=self.out/'cache'/ (hashlib.sha256(url.encode()).hexdigest()+'.json')
    if path.exists():return read(path)
    if self.stopped:raise Stop(self.stopped)
    if self.calls>=400:self.stopped='request_budget';raise Stop(self.stopped)
    self.calls+=1
    try:
        with urlopen(Request(url,headers={'User-Agent':UA,'Accept':'application/json'}),timeout=45) as f:d=json.load(f)
        save(path,d);time.sleep(1.0);return d
    except HTTPError as e:
        self.errors.append({'endpoint':endpoint,'params':params,'status':e.code,'retryAfter':e.headers.get('Retry-After')})
        if e.code in (403,429,503):
            self.stopped='provider_http_'+str(e.code);raise Stop(self.stopped)
        raise
    except (OSError,ValueError) as e:
        self.errors.append({'endpoint':endpoint,'params':params,'error':str(e)});raise
def split(region):
 n,x1,y1,x2,y2=region
 if x2-x1>=y2-y1:
    x=(x1+x2)/2;return [(n+'a',x1,y1,x,y2),(n+'b',x,y1,x2,y2)]
 y=(y1+y2)/2;return [(n+'a',x1,y1,x2,y),(n+'b',x1,y,x2,y2)]
def main():
 a=argparse.ArgumentParser();a.add_argument('--out',type=Path,required=True);a.add_argument('--previous',type=Path,required=True);a.add_argument('--self-test',action='store_true');args=a.parse_args()
 if args.self_test:
    assert len(split(AREAS[0]))==2 and PAGE<=500
    assert 'mountain_biking' not in ACT
    print('inventory tests OK');return
 out=args.out;out.mkdir(parents=True,exist_ok=True)
 old=read(args.previous/'source_snapshots'/'metadata-routes'/'route_inventory.json')
 previous_ids={r['routeId'] for r in old};assert len(previous_ids)==3169
 api=Client(out);global_counts={};coverage=[];inventories={'routes':{},'waypoints':{}}
 for endpoint in ('routes','waypoints','books','articles'):
    try:
        d=api.get(endpoint,{'limit':1});global_counts[endpoint]=d.get('total')
    except Exception as e:global_counts[endpoint]={'unavailable':str(e)}
 def scan(endpoint,region,depth=0):
    fil={'act':','.join(sorted(ACT))} if endpoint=='routes' else {'wtyp':','.join(sorted(WT))}
    params={**fil,'bbox':bbox(region),'limit':PAGE,'offset':0}
    row={'endpoint':endpoint,'region':region[0],'bounds':list(region[1:]),'complete':False,'rows':0,'reportedTotal':None}
    try:
        d=api.get(endpoint,params);docs,total=listdocs(d);row['reportedTotal']=total
        if not isinstance(total,int):raise ValueError('missing total')
        if total>9000:
            row['split']=True;coverage.append(row)
            if depth>=6:row['error']='split_depth_limit';return
            for sub in split(region):scan(endpoint,sub,depth+1)
            return
        seen=set();offset=0
        while True:
            if offset:
                d=api.get(endpoint,{**params,'offset':offset});docs,new_total=listdocs(d)
                if new_total!=total:row['totalChanged']=True
            for doc in docs:
                i=doc.get('document_id')
                if not isinstance(i,int):continue
                seen.add(i)
                rec=inventories[endpoint].setdefault(i,{'sourceId':'c2c:'+endpoint[:-1]+':'+str(i),'documentId':i,'sourceUrl':'https://www.camptocamp.org/'+endpoint+'/'+str(i),'publicationAllowed':False,'regions':[],'document':doc})
                if region[0] not in rec['regions']:rec['regions'].append(region[0])
            offset+=len(docs)
            if offset>=total or not docs:break
            if len(docs)<PAGE:break
        row['rows']=len(seen);row['complete']=len(seen)==total and not row.get('totalChanged')
    except Exception as e:row['error']=str(e)
    coverage.append(row);print(endpoint,region[0],row['rows'],row['reportedTotal'],row['complete'],flush=True)
 for endpoint in inventories:
    for region in AREAS:
        if api.stopped:break
        scan(endpoint,region)
        if api.stopped:break
    save(out/(endpoint+'_inventory.json'),list(inventories[endpoint].values()))
 routes=inventories['routes'];wp=inventories['waypoints']
 for r in routes.values():r['detailAlreadyAcquired']=r['documentId'] in previous_ids
 save(out/'routes_inventory.json',list(routes.values()));save(out/'coverage.json',coverage)
 report={'generatedAt':datetime.now(timezone.utc).isoformat(),'globalSourceCounts':global_counts,'scope':'geographic envelopes Italy and Alps; country and type reconciliation pending','activities':sorted(ACT),'waypointTypes':sorted(WT),'uniqueRouteCandidates':len(routes),'uniqueWaypointCandidates':len(wp),'priorRouteDetails':len(previous_ids),'priorRouteIdsFound':len(set(routes)&previous_ids),'newRouteListingCandidates':len(set(routes)-previous_ids),'routeActivityCountsOverlapping':dict(Counter(a for r in routes.values() for a in r['document'].get('activities',[]) if a in ACT)),'waypointTypeCounts':dict(Counter(r['document'].get('waypoint_type') or 'unknown' for r in wp.values())),'coverageLeavesComplete':sum(x['complete'] for x in coverage),'coverageLeavesIncomplete':sum(not x['complete'] and not x.get('split') for x in coverage),'requests':api.calls,'stopReason':api.stopped,'errors':api.errors,'publicationAllowed':0,'note':'Public listing inventory only; previous consolidated archive unchanged. No outing, forum, user profile, or photo bulk collection. Global counts are not project scope.'}
 save(out/'report.json',report);print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
 con=sqlite3.connect(out/'inventory.sqlite')
 for endpoint,recs in inventories.items():
    con.execute('CREATE TABLE '+endpoint+' (document_id INTEGER PRIMARY KEY, source_id TEXT NOT NULL, payload_json TEXT NOT NULL)')
    con.executemany('INSERT INTO '+endpoint+' VALUES (?,?,?)',[(r['documentId'],r['sourceId'],json.dumps(r,ensure_ascii=False)) for r in recs.values()])
    with (out/(endpoint+'_inventory.csv')).open('w',encoding='utf-8',newline='') as f:
        w=csv.writer(f);w.writerow(['document_id','source_id','source_url','detail_already_acquired','document_json'])
        w.writerows((r['documentId'],r['sourceId'],r['sourceUrl'],r.get('detailAlreadyAcquired'),json.dumps(r,ensure_ascii=False)) for r in recs.values())
 assert con.execute('PRAGMA integrity_check').fetchone()[0]=='ok';con.commit();con.close()
 if not routes and not wp:raise SystemExit('No inventory obtained')
if __name__=='__main__':main()
