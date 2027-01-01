import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {approvedSource,isIntakeIdentity,mediaWorkflow,commonsBytesUrl,intakeKey,jpegMagic,scheduledBatchLimit,mediaAudience,markerAudience,validIntakeBatch,decodeMarker,intakeAttemptId} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
const hash='a'.repeat(64),id='00000000-0000-4000-8000-000000000001',photo='https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.jpg/1280px-Foo.jpg',source='https://commons.wikimedia.org/wiki/File:Foo.jpg',license='https://creativecommons.org/licenses/by/4.0';
const fixture=()=>({source_id:id,provider:'wikimedia_commons',document_kind:'editorial_photo_intake',rights_status:'permitted',reconciliation_status:'matched',source_url:source,content_sha256:hash,rights:{schema:'cimabecco.commons-photo-intake.v1',batch:'batch-test',entity_id:id,atlas_id:'osm:node:1',kind:'settlement',path:'/borghi/osm-n-1/',wikidata:'Q1',content_md5:'a'.repeat(32),base_content_md5:'b'.repeat(32),sha256:hash,image_url:photo,mime:'image/jpeg',bytes:100,license:'CC-BY-4.0',license_url:license,role:'cover',filename:'Foo.jpg',author:'Example author',caption:'Example author. '+source+' '+license,subject_checked:true,live_photo_missing:true,subject_evidence:'Exact verified identity',checked_at:'2027-01-01T00:00:00Z'}});
test('only exact main scheduled/manual or dedicated marker identity',()=>{
 const p={repository:'MatteoCurro/cima-becco',repository_id:'1474210281',ref:'refs/heads/main',event_name:'workflow_dispatch',aud:mediaAudience,workflow_ref:mediaWorkflow,sha:'a'.repeat(40),workflow_sha:'a'.repeat(40),run_id:'12345',sub:'repo:MatteoCurro/cima-becco:ref:refs/heads/main'};
 assert.ok(isIntakeIdentity(p));
 assert.ok(isIntakeIdentity({...p,event_name:'schedule'}));
 assert.ok(isIntakeIdentity({...p,event_name:'push',aud:markerAudience}));
 assert.ok(!isIntakeIdentity({...p,aud:markerAudience}));
 assert.equal(scheduledBatchLimit,50);
 assert.ok(!isIntakeIdentity({...p,run_id:'invalid'}));
 for(const patch of [{event_name:'push'},{repository_id:'1'},{workflow_sha:'b'.repeat(40)},{workflow_ref:mediaWorkflow.replace('commons-photo-intake','private-queue-worker')},{ref:'refs/heads/test'},{sub:'repo:MatteoCurro/cima-becco:environment:github-pages'}]) assert.ok(!isIntakeIdentity({...p,...patch}));
});
test('only exact Wikimedia download location',()=>{
 assert.ok(commonsBytesUrl(photo));
 for(const url of ['https://upload.wikimedia.org.evil.test/wikipedia/commons/x','https://user@upload.wikimedia.org/wikipedia/commons/x','http://thumb.wikimedia.org/wikipedia/commons/x','https://upload.wikimedia.org:8443/wikipedia/commons/x','https://commons.wikimedia.org/wiki/File:Foo.jpg','https://thumb.wikimedia.org/wikipedia/commons/x?redirect=evil'])assert.ok(!commonsBytesUrl(url));
});
test('private approval requires identity, license, proof and exact bytes',()=>{
 assert.ok(approvedSource(fixture()));
 for(const patch of [{base_content_md5:null},{subject_checked:false},{live_photo_missing:false},{license:'CC-BY-SA-3.0'},{license:'own-authorized'},{sha256:'b'.repeat(64)},{bytes:99e9},{role:'topo'},{mime:'image/svg+xml'},{path:'/rifugi/foo/'},{caption:'no source'},{image_url:'https://evil.test/image.jpg'}]){
 const s=fixture();Object.assign(s.rights,patch);assert.equal(approvedSource(s),null);
 }
 const s=fixture();s.rights_status='unknown';assert.equal(approvedSource(s),null);
 assert.equal(intakeKey(hash),'photos/sha256/'+hash+'.jpg');assert.throws(()=>intakeKey('../bad'));
 assert.ok(jpegMagic(Uint8Array.from([255,216,255,255,217])));assert.ok(!jpegMagic(Uint8Array.from([255,216,255,0,0])));
});

test('marker only contains a bounded explicit preapproved batch and nonce',()=>{
 const p={schema:'cimabecco.commons-photo-intake-trigger.v1',batch:'borghi-20270101-verified-23',nonce:'20270101-1700'};
 assert.equal(decodeMarker(JSON.stringify(p)),p.batch);
 for(const malformed of [{...p,batch:''},{...p,batch:'../secret'},{...p,nonce:'short'},{...p,url:'https://evil.test/image.jpg'},{...p,source_ids:['unapproved']},{...p,schema:'other'}]) assert.throws(()=>decodeMarker(JSON.stringify(malformed)));
 assert.throws(()=>decodeMarker('x'.repeat(257)));
 assert.equal(validIntakeBatch('schedule',''),true);
 assert.equal(validIntakeBatch('schedule',p.batch),false);
 assert.equal(validIntakeBatch('push',''),false);
 assert.equal(validIntakeBatch('push',p.batch),true);
 assert.equal(validIntakeBatch('workflow_dispatch',p.batch),true);
 assert.equal(validIntakeBatch('pull_request',p.batch),false);
 assert.equal(intakeAttemptId(id,'schedule','42'),id);
 assert.equal(intakeAttemptId(id,'push','42'),id+':push:42');
 assert.notEqual(intakeAttemptId(id,'push','43'),intakeAttemptId(id,'push','42'));
 assert.throws(()=>intakeAttemptId(id,'workflow_dispatch','42'));
 assert.throws(()=>intakeAttemptId(id,'push','../../'));
});

test('actual marker runner sends only approved manifest bytes; malformed input stops before fetch',()=>{
 const root=mkdtempSync(join(tmpdir(),'commons-marker-'));
 try{
  for(const path of ['scripts','supabase/functions/atlas-v2-private-queue-worker','.github'])mkdirSync(join(root,path),{recursive:true});
  copyFileSync(fileURLToPath(new URL('./atlas_v2_commons_photo_intake.mjs',import.meta.url)),join(root,'scripts/atlas_v2_commons_photo_intake.mjs'));
  copyFileSync(fileURLToPath(new URL('../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs',import.meta.url)),join(root,'supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs'));
  const shim=join(root,'mock-fetch.mjs');
  writeFileSync(shim,`import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const bytes=Buffer.from([255,216,255,255,217]),id='00000000-0000-4000-8000-000000000001',url='https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg';
globalThis.fetch=async (raw,opts)=>{
 const u=new URL(raw);
 if(u.hostname==='oidc.invalid'){
  assert.equal(u.searchParams.get('audience'),'cimabecco-atlas-commons-photo-marker-v1');
  return Response.json({value:'mock-only'});
 }
 if(u.hostname.endsWith('supabase.co')){
  assert.equal(opts.headers.authorization,'Bearer mock-only');
  if(u.searchParams.get('action')==='commons-photo-list'){
   assert.equal(u.searchParams.get('batch'),'batch-test');
   return Response.json({rows:[{id,url,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,mime:'image/jpeg'}]});
  }
  assert.equal(u.searchParams.get('action'),'commons-photo-ingest');assert.equal(u.searchParams.get('id'),id);
  assert.deepEqual(opts.body,bytes);return Response.json({state:'queued'});
 }
 assert.equal(u.href,url);
 assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,undefined);
 return new Response(bytes,{headers:{'content-type':'image/jpeg'}});
};`);
  const marker=join(root,'.github','atlas-v2-commons-photo-intake-trigger.json');
  const valid={schema:'cimabecco.commons-photo-intake-trigger.v1',batch:'batch-test',nonce:'20270101-1700'};
  const run=(env={})=>spawnSync(process.execPath,['--import',shim,join(root,'scripts/atlas_v2_commons_photo_intake.mjs')],{cwd:root,env:{...process.env,GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'push',PHOTO_INTAKE_BATCH:'',ACTIONS_ID_TOKEN_REQUEST_URL:'https://oidc.invalid/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'mock-only',...env},encoding:'utf8'});
  writeFileSync(marker,JSON.stringify(valid));
  const ok=run();assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/"queued":1/);
  const external=run({PHOTO_INTAKE_BATCH:'other-batch'});assert.notEqual(external.status,0);assert.doesNotMatch(external.stdout,/add-mask/);
  const branch=run({GITHUB_REF:'refs/heads/untrusted'});assert.notEqual(branch.status,0);assert.doesNotMatch(branch.stdout,/add-mask/);
  writeFileSync(marker,JSON.stringify({...valid,url:'https://evil.test/image.jpg'}));
  const forbidden=run();assert.notEqual(forbidden.status,0);assert.doesNotMatch(forbidden.stdout,/add-mask/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
