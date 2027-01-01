import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {decodeStagePack,StagePackSizeError,validStageSnapshot,matchesStageFingerprint,exactStageIdentityMap,matchesLockedIdentityKeys} from '../supabase/functions/atlas-v2-private-queue-worker/stage_store_contract.mjs';
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002',x='00000000-0000-4000-8000-000000000011',y='00000000-0000-4000-8000-000000000012';
const requests=[{request_id:a,entity_id:x,revision_id:null,base_content_md5:'a'.repeat(32),queue_state:'exported'},{request_id:b,entity_id:y,revision_id:a,base_content_md5:'b'.repeat(32),queue_state:'ready_for_shadow'}];
const rows=[{...requests[0],kind:'summit',atlas_id:'c2c:waypoint:1',path:'/cime/one/'},{...requests[1],kind:'person',atlas_id:'person:2',path:'/alpinisti/two/'}];
const snapshot={count:50000,digest:'c'.repeat(32),queued:1,effective:2,invalid:0,queueDigest:'d'.repeat(32)};
test('bounded streaming gzip decode keeps multibyte content and rejects decompressed overlimit or corrupt gzip',async()=>{
 const data={description:'Möß, 丹霞, 🏔️ '.repeat(4000)};
 const source=Buffer.from(JSON.stringify(data));const raw=gzipSync(source);
 assert.deepEqual(await decodeStagePack(raw,source.length),data);
 await assert.rejects(decodeStagePack(raw,source.length-1),StagePackSizeError);
 await assert.rejects(decodeStagePack(new Uint8Array(0)),StagePackSizeError);
 await assert.rejects(decodeStagePack(Buffer.from('not gzip')));
});
test('all six fingerprint fields must match under lock; count/queue/invalid mismatches fail',()=>{
 assert.ok(validStageSnapshot(snapshot,requests));assert.ok(matchesStageFingerprint(snapshot,snapshot,requests));
 for(const [k,v] of Object.entries({count:50001,digest:'e'.repeat(32),queued:2,effective:3,invalid:1,queueDigest:'f'.repeat(32)}))
  assert.equal(matchesStageFingerprint({...snapshot,[k]:v},snapshot,requests),false,k);
 assert.equal(validStageSnapshot({...snapshot,queued:0},requests),false);
 assert.equal(validStageSnapshot({...snapshot,queued:501},requests),false);
 assert.equal(validStageSnapshot({...snapshot,queueDigest:'not-hash'},requests),false);
});
test('raw preflight accepts exact exported and ready, no fallback on missing, duplicates, or altered state',()=>{
 assert.ok(exactStageIdentityMap(requests,rows));
 assert.equal(exactStageIdentityMap(requests,[rows[0]]),null);
 assert.equal(exactStageIdentityMap(requests,[rows[0],rows[0]]),null);
 assert.equal(exactStageIdentityMap([requests[0],requests[0]],rows),null);
 for(const [k,v] of Object.entries({request_id:x,entity_id:x,revision_id:null,base_content_md5:'f'.repeat(32),queue_state:'exported'})){
  assert.equal(exactStageIdentityMap(requests,[rows[0],{...rows[1],[k]:v}]),null,k);
 }
});
test('post-archive stale changes, identity/path changes, or changed effective winner fail locked proof',()=>{
 const preliminary=exactStageIdentityMap(requests,rows);
 const locked=[{...rows[0],publication_state:'published'},{...rows[1],publication_state:'draft'}];
 const current=exactStageIdentityMap(requests,locked);
 assert.ok(matchesLockedIdentityKeys(preliminary,current));
 for(const patch of [{kind:'summit'},{atlas_id:'person:99'},{path:'/alpinisti/changed/'}])
  assert.equal(matchesLockedIdentityKeys(preliminary,exactStageIdentityMap(requests,[locked[0],{...locked[1],...patch}])),false);
 assert.equal(matchesLockedIdentityKeys(preliminary,exactStageIdentityMap(requests,[locked[0],{...locked[1],queue_state:'exported'}])),false);
 assert.equal(matchesStageFingerprint({...snapshot,queueDigest:'f'.repeat(32)},snapshot,requests),false);
});
test('worker locks, authoritative fingerprint/identities and original membership proofs remain ahead of atomic writes',()=>{
 const source=readFileSync(new URL('../supabase/functions/atlas-v2-private-queue-worker/index.ts',import.meta.url),'utf8');
 const block=source.slice(source.indexOf("if(action==='store'&&mode==='main')"));
 assert.equal((block.match(/await fingerprint\(/g)||[]).length,1);
 const order=['selectRawIdentities','archiveStagePack','pack=null;raw=new Uint8Array(0)','pg_advisory_xact_lock(45320261211)','pg_advisory_xact_lock(hashtextextended','fingerprint(tx,true)','matchesStageFingerprint','exactStageIdentityMap(plan.requests,effective)','matchesLockedIdentityKeys','buildStageMembers(tx,plan.requests,byId,files)','insert into cima_atlas_v2_private.release_members','update cima_atlas_v2_private.publication_queue','update cima_atlas_v2_private.release_head'];
 let prev=-1;for(const needle of order){const i=block.indexOf(needle);assert.ok(i>prev,needle);prev=i;}
 assert.match(source,/case when q.kind='person' and exists\(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=q.entity_id and m.public_path is not null\) then 'draft' else q.publication_state end/);
});
