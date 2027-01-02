import fs from 'node:fs';
import {releasePlan} from './atlas_v2_release_lanes.mjs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync,gzipSync} from 'node:zlib';
const root='build/atlas-v2-shadow',file=join(root,'approved-delta.json');
const endpoint='https://xdzqxliaodmpwnbyjntd.supabase.co/functions/v1/atlas-v2-private-queue-worker';
let token='';
async function call(action,body={},binary=false){
 for(let attempt=0;attempt<5;attempt++){
  if(!token){
   const t=await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL+'&audience=cimabecco-atlas-private-queue-v1',{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
   if(!t.ok)throw Error('OIDC unavailable');token=(await t.json()).value;console.log('::add-mask::'+token);
  }
  const r=await fetch(endpoint+'?action='+action,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':binary?'application/gzip':'application/json'},body:binary?body:JSON.stringify(body)});
  if(r.ok)return r;
  if(r.status===401){token='';continue;}
  if([429,503].includes(r.status)){await new Promise(r=>setTimeout(r,2000));continue;}
  throw Error('Release worker '+action+' failed: '+r.status);
 }
 throw Error('Release worker unavailable');
}
const sha=b=>createHash('sha256').update(b).digest('hex');
const action=process.argv[2];
if(action==='plan'){
 const s=await (await call('release-state')).json();
 const lane=process.env.ATLAS_RELEASE_LANE??(process.env.GITHUB_EVENT_NAME==='push'?'data':'cms');
 let plan=releasePlan(s,lane);
 // A change to canonical relations must publish even when no CMS content
 // revision is queued. Compare the private graph fingerprint to the live
 // public read-model; never export the private graph to the browser.
 if(lane==='cms'&&!plan.build){
  const graph=await (await call('relations-fingerprint')).json();
  if(graph.schema!=='cimabecco.atlas-relations-fingerprint.v1'||!Number.isInteger(graph.count)||graph.count<0||!/^[a-f0-9]{32}$/.test(graph.digest))throw Error('Invalid relation fingerprint');
  const url='https://www.cimabecco.it/data/atlas/relations-v1/index.json?graph-check='+encodeURIComponent(process.env.GITHUB_RUN_ID??'0');
  const live=await fetch(url,{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)});
  if(live.status!==404&&!live.ok)throw Error('Live relation read model unavailable: '+live.status);
  const old=live.ok?await live.json():null;
  if(old&&old.schema!=='cimabecco.atlas-relations-public.v1')throw Error('Invalid live relation read model');
  if(old?.sourceFingerprint!==graph.digest){
   plan={...plan,build:true};console.log(JSON.stringify({canonicalRelationsChanged:true,graphCount:graph.count}));
  }
 }
 fs.appendFileSync(process.env.GITHUB_OUTPUT,'build='+plan.build+'\nmode='+plan.mode+'\nlane='+plan.lane+'\n');
 console.log(JSON.stringify({...plan,pending:s.pending,staged:Boolean(s.stage_id)}));
}else if(action==='relations'){
 // Keyset export under GitHub Actions OIDC. Only the publisher runner sees
 // the raw canonical UUIDs; the output stays outside public/ and dist/.
 const first=await (await call('relations-fingerprint')).json();
 if(first?.schema!=='cimabecco.atlas-relations-fingerprint.v1'||!Number.isInteger(first.count)||first.count<0||first.count>120000||!/^[a-f0-9]{32}$/.test(first.digest))throw Error('Invalid canonical graph fingerprint');
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
 let cursor={from:'00000000-0000-0000-0000-000000000000',to:'00000000-0000-0000-0000-000000000000',type:''};
 const key=x=>[x.source_entity_id,x.target_entity_id,x.relation_type].join('|');
 const rows=[];
 for(let page=0;page<=Math.ceil(first.count/500)+1;page++){
  const result=await (await call('relations-page',{cursor})).json();
  if(!Array.isArray(result.rows)||result.rows.length>500)throw Error('Invalid relation page');
  if(!result.rows.length)break;
  let previous=[cursor.from,cursor.to,cursor.type].join('|');
  for(const entry of result.rows){
   const current=key(entry);
   if(!uuid.test(entry.source_entity_id??'')||!uuid.test(entry.target_entity_id??'')||current<=previous||
      typeof entry.source_id!=='string'||typeof entry.target_id!=='string'||!entry.relation_type||
      !['published','draft'].includes(entry.source_publication_state)||
      !['published','draft'].includes(entry.target_publication_state))throw Error('Out-of-order or invalid relation evidence');
   previous=current;rows.push(entry);
  }
  const last=result.rows.at(-1);
  cursor={from:last.source_entity_id,to:last.target_entity_id,type:last.relation_type};
  if(rows.length>first.count)throw Error('Graph page grew during export');
 }
 const final=await (await call('relations-fingerprint')).json();
 if(rows.length!==first.count||final.count!==first.count||final.digest!==first.digest)throw Error('Concurrent relation modification: no publication');
 fs.mkdirSync(root,{recursive:true});
 fs.writeFileSync(join(root,'relations-private.json'),JSON.stringify({
  schema:'cimabecco.atlas-relations-private.v1',sourceFingerprint:first.digest,
  expectedEdges:first.count,rows
 })+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({canonicalRelationSnapshot:true,count:rows.length,sourceFingerprint:first.digest}));
}else if(action==='reuse'){
 fs.mkdirSync(root,{recursive:true});
 const s=await (await call('release-state')).json(),target=s.stage_id?s.staged_sha:s.active_sha;
 if(target){
  const r=await call('release-pack'),packed=Buffer.from(await r.arrayBuffer());
  if(sha(packed)!==target||r.headers.get('X-Atlas-Release-Sha256')!==target)throw Error('Invalid release archive');
  fs.writeFileSync(file,gunzipSync(packed),{flag:'wx',mode:0o600});
 }
 const actualLane=s.stage_id?(s.stage_kind==='rollback'?'rollback':'recovery'):'data';
 if(process.env.EXPECTED_RELEASE_LANE&&actualLane!==process.env.EXPECTED_RELEASE_LANE)throw Error('Release stage changed; replan before deployment');
 if(actualLane==='rollback'&&!Array.isArray(s.rollback_removed))throw Error('Missing attested rollback membership');
 fs.writeFileSync(join(root,'stage.json'),JSON.stringify({stage_id:s.stage_id,sha256:target,stage_kind:s.stage_kind,rollback_removed:actualLane==='rollback'?s.rollback_removed:[]}),{flag:'wx',mode:0o600});
}else if(action==='photos'){
 if(fs.existsSync(file)){
  const pack=JSON.parse(fs.readFileSync(file,'utf8')),stage=fs.existsSync(join(root,'stage.json'))?JSON.parse(fs.readFileSync(join(root,'stage.json'),'utf8')):null;
  const dir=join(root,'media');fs.mkdirSync(dir,{recursive:true});
  for(const q of pack.plan.requests)for(const p of q.editorial_snapshot?.photos??[]){
   if(!/^[a-f0-9]{64}$/.test(p.sha256))throw Error('Invalid media hash');
   const dest=join(dir,p.sha256);if(fs.existsSync(dest))continue;
   const r=await call('photo',{sha256:p.sha256,...(stage?.sha256?{export_sha256:stage.sha256}:{})}),bytes=Buffer.from(await r.arrayBuffer());
   if(sha(bytes)!==p.sha256||bytes.length!==p.bytes)throw Error('Photo integrity');
   fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600});
  }
 }
}else if(action==='stage'){
 const pack=JSON.parse(fs.readFileSync(file,'utf8')),data=gzipSync(JSON.stringify(pack));
 if(pack.media)throw Error('Private export cannot duplicate photo bytes');
 const rawSha=sha(data);
 const archived=await (await call('store-archive',data,true)).json();
 if(archived.sha256!==rawSha||archived.stored_bytes!==data.length||archived.archived!==true||archived.published!==false)throw Error('Archive not confirmed');
 const proved=await (await call('store-proof',{sha256:rawSha})).json();
 if(proved.sha256!==rawSha||!/^[a-f0-9]{64}$/.test(proved.proof_sha256??'')||proved.proved!==true||proved.published!==false)throw Error('Proof not confirmed');
 const s=await (await call('store-finalize',{sha256:rawSha,proof_sha256:proved.proof_sha256})).json();
 if(s.sha256!==sha(data)||s.exported!==pack.snapshot.queued||s.published!==false||!s.stage_id)throw Error('Stage not confirmed');
 fs.writeFileSync(join(root,'stage.json'),JSON.stringify({stage_id:s.stage_id,sha256:s.sha256}),{flag:'wx',mode:0o600});
 console.log(JSON.stringify({staged:true,requests:s.exported}));
}else if(action==='output'){
 const s=fs.existsSync(join(root,'stage.json'))?JSON.parse(fs.readFileSync(join(root,'stage.json'),'utf8')):{};
 fs.appendFileSync(process.env.GITHUB_OUTPUT,'stage_id='+(s.stage_id??'')+'\nsha256='+(s.sha256??'')+'\n');
}else if(action==='activate'){
 const stage_id=process.env.ATLAS_STAGE_ID,sha256=process.env.ATLAS_RELEASE_SHA||null;
 if(!stage_id)throw Error('No stage');
 const s=await (await call('activate',{stage_id,sha256})).json();
 if(s.active!==sha256||s.stage_id!==stage_id)throw Error('Activation not confirmed');
 console.log(JSON.stringify({activated:true}));
}else throw Error('Unknown release action');
