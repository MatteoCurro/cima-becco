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
 const plan=releasePlan(s,lane);
 fs.appendFileSync(process.env.GITHUB_OUTPUT,'build='+plan.build+'\nmode='+plan.mode+'\nlane='+plan.lane+'\n');
 console.log(JSON.stringify({...plan,pending:s.pending,staged:Boolean(s.stage_id)}));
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
 const s=await (await call('store',data,true)).json();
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
