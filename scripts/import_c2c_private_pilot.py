#!/usr/bin/env python3
"""Fixed 100-document private pilot. No API acquisition, public writes or automatic reconciliation."""
import argparse, hashlib, json, os, pathlib, sqlite3, urllib.parse, urllib.request
from geometry_gate_c2c import geometry_check
ROOT=pathlib.Path('.')
def load(p):return json.loads(p.read_text())
def main():
 p=argparse.ArgumentParser();p.add_argument('--db',type=pathlib.Path,required=True);p.add_argument('--crosswalk',type=pathlib.Path,required=True);p.add_argument('--out',type=pathlib.Path,required=True);p.add_argument('--send',action='store_true');a=p.parse_args()
 manifest=load(ROOT/'data/snapshots/c2c-itinerary-pilot-v1.json')
 assert manifest['publicationAllowed'] is False and len(set(manifest['ids']))==100
 cross={r['source_id']:r for r in load(a.crosswalk/'crosswalk.json')}
 geom={r['source_id']:r for r in load(a.crosswalk/'geometry-review.json')}
 con=sqlite3.connect(a.db.resolve().as_uri()+'?mode=ro',uri=True)
 assert con.execute('PRAGMA quick_check').fetchone()[0]=='ok'
 rows=[]
 for i in manifest['ids']:
  r=cross[i];g=geom[i];raw,sha,scope,retrieved=con.execute("SELECT payload_json,sha256,scope,retrieved_at FROM detail WHERE kind='routes' AND id=?",(i,)).fetchone()
  assert sha==r['sha256']==g['sha256']==hashlib.sha256(raw.encode()).hexdigest()
  assert r['publicationAllowed'] is False and r['status'] in ('no_strong_overlap_review','shared_segment_review')
  d=json.loads(raw);v=geometry_check(d)
  assert d['document_id']==i and d['activities']==['hiking'] and scope in ('italy_geometry','italy_reference_point') and g['review_group']=='geometry_candidate' and v['gate']=='line_candidate' and v['points']>=8
  assert d['license']['id']=='CC-BY-SA-3.0'
  rows.append({'id':i,'raw':raw,'sha256':sha,'scope':scope,'retrieved_at':retrieved,'matches':r['matches'],'crosswalk_status':r['status']})
 print('Validated fixed pilot:',len(rows),flush=True)
 if not a.send:return
 oidc=os.environ['ACTIONS_ID_TOKEN_REQUEST_URL']+'&audience='+urllib.parse.quote('cimabecco-itinerary-pilot-20261209')
 def token():
  req=urllib.request.Request(oidc,headers={'Authorization':'Bearer '+os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
  return json.load(urllib.request.urlopen(req,timeout=30))['value']
 endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-itinerary-pilot'
 results=[];a.out.parent.mkdir(parents=True,exist_ok=True)
 for r in rows:
  req=urllib.request.Request(endpoint,data=json.dumps(r,ensure_ascii=False).encode(),headers={'Authorization':'Bearer '+token(),'Content-Type':'application/json'},method='POST')
  with urllib.request.urlopen(req,timeout=90) as response:result=json.load(response)
  assert result['id']==r['id'] and result['held'] is True and result['verified'] is True
  results.append(result);a.out.write_text(json.dumps({'publicationAllowed':False,'verified':len(results),'results':results},indent=2)+'\n')
  print('Verified',len(results),'of',len(rows),flush=True)
if __name__=='__main__':main()
