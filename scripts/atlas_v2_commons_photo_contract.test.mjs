import test from 'node:test';
import assert from 'node:assert/strict';
import {approvedSource,isIntakeIdentity,mediaWorkflow,commonsBytesUrl,intakeKey,jpegMagic,scheduledBatchLimit} from '../supabase/functions/atlas-v2-private-queue-worker/commons_photo_contract.mjs';
const hash='a'.repeat(64),id='00000000-0000-4000-8000-000000000001',photo='https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Foo.jpg/1280px-Foo.jpg',source='https://commons.wikimedia.org/wiki/File:Foo.jpg',license='https://creativecommons.org/licenses/by/4.0';
const fixture=()=>({source_id:id,provider:'wikimedia_commons',document_kind:'editorial_photo_intake',rights_status:'permitted',reconciliation_status:'matched',source_url:source,content_sha256:hash,rights:{schema:'cimabecco.commons-photo-intake.v1',batch:'batch-test',entity_id:id,atlas_id:'osm:node:1',kind:'settlement',path:'/borghi/osm-n-1/',wikidata:'Q1',content_md5:'a'.repeat(32),base_content_md5:'b'.repeat(32),sha256:hash,image_url:photo,mime:'image/jpeg',bytes:100,license:'CC-BY-4.0',license_url:license,role:'cover',filename:'Foo.jpg',author:'Example author',caption:'Example author. '+source+' '+license,subject_checked:true,live_photo_missing:true,subject_evidence:'Exact verified identity',checked_at:'2027-01-01T00:00:00Z'}});
test('only exact main scheduled/manual identity',()=>{
 const p={repository:'MatteoCurro/cima-becco',repository_id:'1474210281',ref:'refs/heads/main',event_name:'workflow_dispatch',workflow_ref:mediaWorkflow,sha:'a'.repeat(40),workflow_sha:'a'.repeat(40),run_id:'12345',sub:'repo:MatteoCurro/cima-becco:ref:refs/heads/main'};
 assert.ok(isIntakeIdentity(p));
 assert.ok(isIntakeIdentity({...p,event_name:'schedule'}));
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
