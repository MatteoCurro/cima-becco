import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {editorialPhotoCredit} from './atlas_v2_photo_credits.mjs';
import {approvedSource,isIntakeIdentity,mediaWorkflow,commonsBytesUrl,approvedBytesUrl,targetIdentityMatches,intakeKey,jpegMagic,scheduledBatchLimit,mediaAudience,markerAudience,validIntakeBatch,decodeMarker,intakeAttemptId} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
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
 for(const patch of [{base_content_md5:null},{subject_checked:false},{live_photo_missing:false},{license:'CC-BY-NC-4.0'},{license:'own-authorized'},{sha256:'b'.repeat(64)},{bytes:99e9},{role:'topo'},{mime:'image/svg+xml'},{path:'/rifugi/foo/'},{caption:'no source'},{image_url:'https://evil.test/image.jpg'}]){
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
const bytes=Buffer.from([255,216,255,255,217]),id='00000000-0000-4000-8000-000000000001',url=process.env.MOCK_INTAKE_MODE==='c2c'?'https://media.camptocamp.org/c2corg-active/123_456.jpg':'https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg';
let downloads=0,ingests=0;const mode=process.env.MOCK_INTAKE_MODE??'';
process.on('exit',()=>console.log(JSON.stringify({downloads,ingests})));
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
  assert.deepEqual(opts.body,bytes);ingests++;if(mode==='worker-transport')throw Error('test transport error');return Response.json({state:'queued'});
 }
 assert.equal(u.href,url);
 assert.equal(opts.redirect,'error');assert.equal(opts.headers.authorization,undefined);
 downloads++;
 if(mode==='transient'&&downloads===1)return new Response('temporary',{status:503});
 if(mode==='longwait')return new Response('later',{status:429,headers:{'retry-after':'120'}});
 if(mode==='integrity')return new Response(Buffer.from([255,216,255,0,217]),{headers:{'content-type':'image/jpeg'}});
 return new Response(bytes,{headers:{'content-type':'image/jpeg'}});
};`);
  const marker=join(root,'.github','atlas-v2-commons-photo-intake-trigger.json');
  const valid={schema:'cimabecco.commons-photo-intake-trigger.v1',batch:'batch-test',nonce:'20270101-1700'};
  const run=(env={})=>spawnSync(process.execPath,['--import',shim,join(root,'scripts/atlas_v2_commons_photo_intake.mjs')],{cwd:root,env:{...process.env,GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'push',PHOTO_INTAKE_BATCH:'',ACTIONS_ID_TOKEN_REQUEST_URL:'https://oidc.invalid/token',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'mock-only',MOCK_INTAKE_MODE:'',...env},encoding:'utf8'});
  writeFileSync(marker,JSON.stringify(valid));
  const ok=run();assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/"queued":1/);
  const c2c=run({MOCK_INTAKE_MODE:'c2c'});assert.equal(c2c.status,0,c2c.stderr);assert.match(c2c.stdout,/"downloads":1,"ingests":1/);
  const transient=run({MOCK_INTAKE_MODE:'transient'});assert.equal(transient.status,0,transient.stderr);assert.match(transient.stdout,/"outcome":"retry-download"/);assert.match(transient.stdout,/"downloads":2,"ingests":1/);
  const mismatch=run({MOCK_INTAKE_MODE:'integrity'});assert.notEqual(mismatch.status,0);assert.match(mismatch.stdout,/"code":"integrity"/);assert.match(mismatch.stdout,/"downloads":1,"ingests":0/);
  const uncertain=run({MOCK_INTAKE_MODE:'worker-transport'});assert.notEqual(uncertain.status,0);assert.match(uncertain.stdout,/"stage":"worker","code":"transport"/);assert.match(uncertain.stdout,/"downloads":1,"ingests":1/);
  const later=run({MOCK_INTAKE_MODE:'longwait'});assert.notEqual(later.status,0);assert.match(later.stdout,/"httpStatus":429/);assert.match(later.stdout,/"downloads":1,"ingests":0/);
  const external=run({PHOTO_INTAKE_BATCH:'other-batch'});assert.notEqual(external.status,0);assert.doesNotMatch(external.stdout,/add-mask/);
  const branch=run({GITHUB_REF:'refs/heads/untrusted'});assert.notEqual(branch.status,0);assert.doesNotMatch(branch.stdout,/add-mask/);
  writeFileSync(marker,JSON.stringify({...valid,url:'https://evil.test/image.jpg'}));
  const forbidden=run();assert.notEqual(forbidden.status,0);assert.doesNotMatch(forbidden.stdout,/add-mask/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('legacy exact CC and specified author dedications retain original structured rights',()=>{
 const entity={path:'/borghi/osm-n-1/',kind:'settlement',name:'Test'};
 for(const [name,url] of Object.entries({"CC-BY-2.5":"https://creativecommons.org/licenses/by/2.5/","CC-BY-3.0":"https://creativecommons.org/licenses/by/3.0/","CC-BY-SA-2.0":"https://creativecommons.org/licenses/by-sa/2.0/","CC-BY-SA-3.0":"https://creativecommons.org/licenses/by-sa/3.0/"})){
  const f=fixture();Object.assign(f.rights,{license:name,license_url:url,caption:'Source '+source+' license '+url});assert.ok(approvedSource(f));assert.equal(approvedSource({...f,rights:{...f.rights,license_url:license}}),null);
  const x={sha256:hash,author:f.rights.author,license:name,credit:{source_url:source,license_url:url,original_name:'Foo.jpg',changes:'Immagine ridimensionata'}};
  const media='/media/atlas-editorial/'+hash+'.jpg';
  assert.equal(editorialPhotoCredit(entity,x,media).licenceUrl,url);
  assert.throws(()=>editorialPhotoCredit(entity,{...x,credit:undefined},media));
  assert.throws(()=>editorialPhotoCredit(entity,{...x,credit:{...x.credit,license_url:license}},media));
 }
 for(const [file,exact] of Object.entries({"https://commons.wikimedia.org/wiki/File:Blick_%C3%BCber_Meran_nach_Nordwesten.jpg":{"author":"Noclador","sha256":"1a2204fcc84fc4d8c8ae2bbd4cbac0e6a31e53d17e310721d5fbf8b96b92f67c"},"https://commons.wikimedia.org/wiki/File:Ruffr%C3%A8-Mendola1.jpg":{"author":"Gio 2000","sha256":"2065b73e04758bad06cc02ac090489ce1c3e03c1cf4d953cd7644e685f7ab80a"}})){
  const f=fixture();f.source_url=file;f.content_sha256=exact.sha256;
  Object.assign(f.rights,{license:'PD-AUTHOR',author:exact.author,sha256:exact.sha256,license_url:file,caption:'Copyright holder declaration '+file});
  assert.ok(approvedSource(f));
  for(const patch of [{license_url:'https://creativecommons.org/publicdomain/zero/1.0/'},{author:'another author'},{sha256:hash}])assert.equal(approvedSource({...f,rights:{...f.rights,...patch}}),null);
  const x={sha256:exact.sha256,author:exact.author,license:'PD-AUTHOR',credit:{source_url:file,license_url:file,original_name:'Declared file.jpg',changes:null}};
  const media='/media/atlas-editorial/'+exact.sha256+'.jpg';
  assert.equal(editorialPhotoCredit(entity,x,media).licenceUrl,file);
  assert.throws(()=>editorialPhotoCredit(entity,{...x,author:'another author'},media));
 }
});

test('C2C summit cover accepts only exact first-party originals and matched identity',()=>{
 const f=fixture(),page='https://www.camptocamp.org/images/1001/fr/',history='https://www.camptocamp.org/images/history/1001/fr',image='https://media.camptocamp.org/c2corg-active/123_456.jpg',lic='https://creativecommons.org/licenses/by-sa/3.0/';
 const r={...f.rights,kind:'summit',atlas_id:'c2c:waypoint:99',waypoint_id:'99',path:'/cime/fixture/',image_id:'1001',history_url:history,photo_title:'Exact summit',image_url:image,filename:'123_456.jpg',license:'CC-BY-SA-3.0',license_url:lic,caption:page+' '+history+' '+lic};
 const source={...f,provider:'camptocamp',source_url:page,rights:r};
 assert.ok(approvedSource(source));assert.ok(approvedBytesUrl(image));assert.ok(!commonsBytesUrl(image));
 for(const patch of [{waypoint_id:'98'},{image_id:'1002'},{history_url:history+'/evil'},{role:'gallery'},{kind:'settlement'},{path:'/cime/../../'},{photo_title:''},{license:'CC-BY-4.0'},{image_url:image+'?x=1'},{image_url:image.replace('media.camptocamp.org','media.camptocamp.org.evil')},{image_url:image.replace('.jpg','BI.jpg')},{filename:'wrong.jpg'}])assert.equal(approvedSource({...source,rights:{...r,...patch}}),null);
 assert.equal(approvedSource({...source,provider:'wikimedia_commons'}),null);
 const payload={id:r.atlas_id,kind:'summit',source:'camptocamp',sourceUrl:'https://api.camptocamp.org/waypoints/99',media:[]};
 assert.ok(targetIdentityMatches(r,payload));
 for(const patch of [{id:'c2c:waypoint:98'},{source:'other'},{kind:'refuge'},{sourceUrl:'https://api.camptocamp.org/waypoints/98'},{media:[{}]},{photo:'existing'}])assert.ok(!targetIdentityMatches(r,{...payload,...patch}));
});

test('Commons shelter covers require exact native CAI or OSM source, original file and empty media',()=>{
 const original='https://upload.wikimedia.org/wikipedia/commons/a/ab/Foo.jpg';
 for(const [kind,path,atlasId,nativeId,nativeUrl] of [
  ['refuge','/rifugi/fixture-osm-w-1/','osm:way:1','cb-00000000-0000-4000-8000-000000000001','https://www.openstreetmap.org/way/1'],
  ['bivouac','/bivacchi/fixture-osm-n-2/','osm:node:2','osm:node:2','https://www.openstreetmap.org/node/2'],
  ['refuge','/rifugi/fixture-cai-3/','cai:3','cai:3','https://rifugi.cai.it/shelters/3']]){
  const f=fixture();f.rights={...f.rights,kind,path,atlas_id:atlasId,native_id:nativeId,native_source_url:nativeUrl,image_url:original};
  assert.ok(approvedSource(f));assert.ok(approvedSource({...f,rights:{...f.rights,image_url:original+'?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=original'}}));
  for(const patch of [{path:'/borghi/fixture/'},{path:path.replace(/-\d+\/$/,'-8/')},{role:'gallery'},{native_id:'arbitrary'},{native_source_url:'https://example.test/1'},{native_source_url:nativeUrl+'?id=2'},{image_url:photo},{image_url:original.replace('Foo.jpg','Bar.jpg')},{image_url:original+'?utm_source=evil'},{filename:'Bar.jpg'},{license:'CC-BY-NC-4.0'},{live_photo_missing:false}])assert.equal(approvedSource({...f,rights:{...f.rights,...patch}}),null);
  assert.equal(approvedSource({...f,source_url:'https://commons.wikimedia.org/wiki/File:Bar.jpg'}),null);
  const payload={id:nativeId,kind,geo:{sourceUrl:nativeUrl},media:[]};assert.ok(targetIdentityMatches(f.rights,payload));
  for(const patch of [{kind:'settlement'},{id:'different'},{geo:{sourceUrl:nativeUrl+'/wrong'}},{photo:{url:'https://native.test/cover.jpg'}},{media:[{url:'https://native.test/photo.jpg'}]}])assert.ok(!targetIdentityMatches(f.rights,{...payload,...patch}));
 }
});
