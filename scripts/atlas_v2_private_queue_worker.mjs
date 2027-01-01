import fs from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual as equal} from 'node:util';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {routeSourceKinds,assertRouteSourceResponse} from '../supabase/functions/atlas-v2-private-queue-worker/route_source_contract.mjs';
import {semanticSha256} from './atlas_v2_release_delta.mjs';
import {createAlpinePlacePatches} from './atlas_v2_alpine_places_reconcile.mjs';
const rootPathForFixture=()=> 'build/atlas-v2-shadow';
const root='build/atlas-v2-shadow',baseline=join(root,'baseline'),input=join(root,'published.ndjson'),output=join(root,'output');
const mode=process.env.GITHUB_REF==='refs/heads/feat/atlas-v2-coverage-history'?'acceptance':'main';
const endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-private-queue-worker';
let token='';
async function getToken(){
 const r=await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL+'&audience=cimabecco-atlas-private-queue-v1',{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
 if(!r.ok)throw Error('OIDC unavailable');token=(await r.json()).value;if(!token)throw Error('OIDC token missing');
 console.log('::add-mask::'+token);
}
async function call(action,body={},binary=false){
 for(let attempt=0;attempt<24;attempt++){
  if(!token)await getToken();
  const r=await fetch(endpoint+'?action='+action,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':binary?'application/gzip':'application/json'},body:binary?body:JSON.stringify(body)});
  if(r.ok)return r.json();
  if(![401,404,429,503].includes(r.status))throw Error('Private worker '+action+' failed: '+r.status);
  if(r.status===401)token='';
  await new Promise(resolve=>setTimeout(resolve,3000));
 }
 throw Error('Private worker unavailable');
}
const before=await call('fingerprint');
if(!Number.isInteger(before.count)||before.count<40000||!/^[a-f0-9]{32}$/.test(before.digest))throw Error('Unexpected published snapshot');
fs.writeFileSync(input,'',{flag:'wx',mode:0o600});
let cursor='00000000-0000-0000-0000-000000000000',count=0;
for(let page=0;page<200;page++){
 const {rows}=await call('page',{cursor});
 if(!Array.isArray(rows)||rows.length>500)throw Error('Invalid page');
 if(!rows.length)break;
 for(const r of rows)if(r.publication_state!=='published'||r.entity_id<=cursor)throw Error('Invalid published record');
 cursor=rows.at(-1).entity_id;
 fs.appendFileSync(input,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');count+=rows.length;
}
const requests=[];
if(mode==='acceptance'){
 requests.push((await call('acceptance')).request);
 const catalog=JSON.parse(fs.readFileSync(join(baseline,'atlas/climbing-curated-public-v1.json'),'utf8'));
 const site=catalog.records.find(r=>r.kind==='site');
 const mk=(n,kind,name,parent,point)=>{const entity_id='12345678-0000-4000-8000-00000000001'+n,atlas_id='cimabecco:'+entity_id;
 return {schema:'cimabecco.atlas-publication-request.v1',request_id:'12345678-0000-4000-8000-00000000002'+n,entity_id,revision_id:null,base_content_md5:'a'.repeat(32),kind,atlas_id,publication_state:'draft',payload:{id:atlas_id,name,kind:kind==='climbing_sector'?'sector':kind==='climbing_crag'?'site':'route',source:'manual',editorialEvidence:'Synthetic private acceptance fixture, never deploy',...(parent?{parentId:parent}:{}),...(point?{point}:{}),...(kind==='climbing_route'?{gradeReported:'6a'}:{})},external_fields:{},queued_content:{},queued_fields:{},specs:[]};};
 const root=mk(1,'climbing_crag',site.name,null,{lat:45.1,lon:11.2});
 const sector=mk(2,'climbing_sector','Settore collaudo',root.atlas_id,null);
 const route=mk(3,'climbing_route','Via collaudo',sector.atlas_id,null);
 requests.push(route,sector,root);
 const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yQAAAAASUVORK5CYII=','base64');
 const {createHash}=await import('node:crypto');
 const hash=createHash('sha256').update(fixture).digest('hex');
 const asset='12345678-0000-4000-8000-000000000099';
 root.editorial_snapshot={relations:[{from:root.entity_id,to:requests[0].entity_id,type:'related_to',active:true}],photos:[{asset_id:asset,sha256:hash,mime:'image/png',bytes:fixture.length,role:'topo',author:'Acceptance fixture',license:'CC0-1.0',caption:'Synthetic acceptance image',topos:[{route_entity_id:route.entity_id,revision:1,document:{schema:'cimabecco.climbing-photo-topo-draft.v2',routeId:route.atlas_id,commonsFile:'atlas-'+asset,assetVersion:hash,crop:{x:0,y:0,width:1,height:1},displayOrder:0,points:[{x:0.1,y:0.9,marker:null,dottedNext:false},{x:0.8,y:0.1,marker:'A',dottedNext:false}]}}]}]};
 root.queued_content={description:'Synthetic acceptance note'};
 fs.writeFileSync(join(rootPathForFixture(),'fixture-photo.json'),JSON.stringify({[hash]:fixture.toString('base64')}),{mode:0o600});
}
else {
 if(before.invalid)throw Error('Stale prepared/exported revision: revalidate before publishing');
 if(before.queued>500)throw Error('Pending batch exceeds 500');
 if(!before.queued){console.log('No prepared requests; no export.');process.exit(0);}
 let cursor='00000000-0000-0000-0000-000000000000';
 for(let i=0;i<501;i++){
  const page=(await call('requests',{cursor})).requests;
  if(!Array.isArray(page)||page.length>100)throw Error('Invalid queue page');
  if(!page.length)break;
  if(page.some(q=>q.request_id<=cursor))throw Error('Invalid queue cursor');
  requests.push(...page);cursor=page.at(-1).request_id;
 }
 if(requests.length!==before.effective||requests.filter(q=>q.queue_state==='ready_for_shadow').length!==before.queued)throw Error('Incomplete cumulative snapshot');
}
if(mode==='main'){
 // Only the two canonical disciplines with sealed, verified import batches.
 // Read original source bytes through the existing main-only OIDC worker.
 const routes=requests.filter(q=>routeSourceKinds.has(q.kind));let cursor=0;
 const sourceDigest=b=>createHash('sha256').update(b).digest('hex');
 async function hydrateRoute(){
  while(cursor<routes.length){
   const q=routes[cursor++];let response;
   for(let retry=0;retry<5;retry++){
    if(!token)await getToken();
    response=await fetch(endpoint+'?action=route-source',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({request_id:q.request_id})});
    if(response.ok)break;
    if(response.status===401){token='';continue;}
    if(![429,503].includes(response.status))throw Error('Approved route source unavailable: '+response.status);
    await new Promise(r=>setTimeout(r,2000));
   }
   if(!response?.ok)throw Error('Approved route source unavailable');
   const p=assertRouteSourceResponse(q,JSON.parse(response.headers.get('X-Atlas-Route-Source')??'null'));
   const compressed=Buffer.from(await response.arrayBuffer());
   if(compressed.length!==p.stored_bytes||sourceDigest(compressed)!==p.stored_sha256)throw Error('Route compressed checksum mismatch');
   const raw=gunzipSync(compressed,{maxOutputLength:16*1024*1024});
   if(raw.length!==p.bytes||sourceDigest(raw)!==p.sha256)throw Error('Route source checksum mismatch');
   const e={external_id:q.atlas_id.split(':').at(-1),kind:q.kind,content_sha256:p.sha256,title_sha256:sourceDigest(Buffer.from(q.payload.name)),scope:p.scope,points:p.points,parts:p.parts,...(p.localization?{localization:p.localization,localized_title:q.payload.name}:{})};
   q.source_route_projection=JSON.parse(execFileSync('python3',['scripts/c2c_verified_route_projection.py','--project-stdin',JSON.stringify(e)],{input:raw,maxBuffer:40*1024*1024,stdio:['pipe','pipe','pipe']}));
  }
 }
 if(routes.length){await Promise.all(Array.from({length:Math.min(4,routes.length)},hydrateRoute));console.log(JSON.stringify({verifiedRouteSources:routes.length}));}
 for(const q of requests){
  const t=q.editorial_snapshot?.track;
  if(!t?.sha256)continue;
  if(q.kind!=='trail'||q.publication_state!=='published')throw Error('GPX publication adapter unavailable for this entity type');
  if(!token)await getToken();
  let r=await fetch(endpoint+'?action=track',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({sha256:t.sha256})});
  if(r.status===401){await getToken();r=await fetch(endpoint+'?action=track',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({sha256:t.sha256})});}
  if(!r.ok)throw Error('GPX archive unavailable');
  const bytes=Buffer.from(await r.arrayBuffer());
  const {createHash}=await import('node:crypto');
  if(bytes.length!==t.bytes||createHash('sha256').update(bytes).digest('hex')!==t.sha256)throw Error('GPX checksum mismatch');
  q.track_projection=JSON.parse(execFileSync('python3',['scripts/atlas_v2_parse_gpx.py'],{input:bytes,maxBuffer:40*1024*1024,stdio:['pipe','pipe','pipe']}));
 }
}
const after=await call('fingerprint');
if(count!==before.count||!equal(after,before))throw Error('Concurrent snapshot changes');
if(!requests.length){console.log('No prepared requests; no export.');process.exit(0);}
const queue=join(root,'requests.json');fs.writeFileSync(queue,JSON.stringify(requests),{flag:'wx',mode:0o600});
execFileSync('node',['scripts/atlas_v2_shadow_publish.mjs',baseline,input,output,queue],{stdio:['ignore','pipe','pipe']});
const report=JSON.parse(fs.readFileSync(join(output,'report.json'),'utf8')),plan=JSON.parse(fs.readFileSync(join(output,'publication-plan.json'),'utf8'));
if(!report.complete||!plan.complete||plan.requests.length!==requests.length)throw Error('Candidate blocked: '+JSON.stringify({projection:report.blocked,queue:plan.blocked.length}));
const paths=[];function scan(dir,prefix=''){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const path=prefix+entry.name;if(entry.isDirectory())scan(join(dir,entry.name),path+'/');else if(entry.isFile()&&path.endsWith('.json'))paths.push(path);}}
scan(join(output,'data'));
const files=[];for(const path of paths){
 const a=fs.readFileSync(join(baseline,path),'utf8'),b=fs.readFileSync(join(output,'data',path),'utf8');
 if(a===b)continue;const base=JSON.parse(a),data=JSON.parse(b);if(!equal(base,data))files.push({path,data,base_sha256:semanticSha256(base),...(path==='alpine-places.json'?{legacy_place_field_patches:createAlpinePlacePatches(base,data,requests)}:{})});
}
if(files.length!==report.semanticChanges)throw Error('Delta mismatch');
const media=mode==='acceptance'?JSON.parse(fs.readFileSync(join(root,'fixture-photo.json'),'utf8')):undefined;
const relatedIds=new Set(plan.requests.flatMap(q=>[q.entity_id,...(q.editorial_snapshot?.relations??[]).flatMap(r=>[r.from,r.to]),...(q.editorial_snapshot?.photos??[]).flatMap(p=>p.topos.map(t=>t.route_entity_id))]));
const identity_records=fs.readFileSync(input,'utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(r=>relatedIds.has(r.entity_id)).map(({entity_id,kind,atlas_id})=>({entity_id,kind,atlas_id}));
const pack={...(media?{media}:{}),identity_records,schema:'cimabecco.atlas-private-shadow-delta.v1',baseline:'76b6fd8f1d468e1c94fd63352e5fc26799666edd',snapshot:before,plan,files};
if(mode==='acceptance'){
 if(plan.requests.length!==4||files.length!==2||!files.some(f=>f.path.startsWith('routes-tiles/'))||!files.some(f=>f.path==='atlas/climbing-curated-public-v1.json'))throw Error('Real route/new identity acceptance mismatch');
 for(const f of files){const old=JSON.parse(fs.readFileSync(join(baseline,f.path),'utf8'));
 if(f.path==='atlas/climbing-curated-public-v1.json'){
  if(f.data.records.length!==old.records.length+3||!equal(f.data.records.slice(0,old.records.length),old.records)||JSON.stringify(f.data).includes('Synthetic private acceptance fixture'))throw Error('Climbing append parity mismatch');
  continue;
 }
 const oldRows=Array.isArray(old)?old:old.routes,newRows=Array.isArray(f.data)?f.data:f.data.routes;const idx=oldRows.findIndex(r=>r.slug==='osm-hiking-10410325');if(idx<0)throw Error('Unexpected changed file');const expected=structuredClone(old);(Array.isArray(expected)?expected:expected.routes)[idx].operator='CMS shadow acceptance only';if(!equal(expected,f.data))throw Error('Unrelated data changed');}
 fs.writeFileSync(join(root,'approved-delta.json'),JSON.stringify(pack),{flag:'wx',mode:0o600});
 console.log(JSON.stringify({mode:'acceptance',records:count,changedFiles:files.length,unrelatedChanges:0,newClimbingRecords:3,privateWrites:0,published:false}));process.exit(0);
}
fs.writeFileSync(join(root,'approved-delta.json'),JSON.stringify(pack),{flag:'wx',mode:0o600});
console.log(JSON.stringify({prepared:before.queued,changedFiles:files.length,published:false}));
