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
test('worker separates archive and proof from the authoritative atomic finalizer',()=>{
 const source=readFileSync(new URL('../supabase/functions/atlas-v2-private-queue-worker/index.ts',import.meta.url),'utf8');
 const start=x=>source.indexOf("if(action==='store-"+x+"'&&mode==='main')");
 assert.ok(start('archive')>=0&&start('proof')>start('archive')&&start('finalize')>start('proof'));
 const archive=source.slice(start('archive'),start('proof')),proof=source.slice(start('proof'),start('finalize')),block=source.slice(start('finalize'));
 const order=(text,needles)=>{let prev=-1;for(const needle of needles){const i=text.indexOf(needle,prev+1);assert.ok(i>prev,needle);prev=i;}};
 order(archive,['await digest(raw)','archiveKey(sha)','archiveStagePack(key,raw,sha)','archived:true']);
 order(proof,['readPrivateStageObject(archiveKey(sha),sha,MAX_STAGE_GZIP_BYTES)','deriveStageProof(await decodeStagePack(raw),sha,raw.length,baseline)','CompressionStream','await digest(bytes)','writePrivateStageProof(proofKey(sha),bytes,proofSha)']);
 for(const section of [archive,proof])assert.doesNotMatch(section,/sql\.begin|tx\.unsafe|insert into cima_atlas|update cima_atlas|fingerprint\(/);
 assert.equal((block.match(/await fingerprint\(/g)||[]).length,1);
 order(block,['readPrivateStageObject(proofKey(sha),proofSha','validStoredStageProof(proof,sha,baseline)','verifyPrivateStageArchive(key,sha,proof.stored_bytes)','pg_advisory_xact_lock(45320261211)','select stage_id,staged_sha,stage_kind','selectRawIdentities','exactStageIdentityMap(requests,rawRows)','pg_advisory_xact_lock(hashtextextended','fingerprint(tx,true)','matchesStageFingerprint','exactStageIdentityMap(requests,effective)','matchesLockedIdentityKeys','insert into cima_atlas_v2_private.publication_exports','await verifyExport()','buildStageMembersFromProof(tx,requests,byId,proof.route_projection)','insert into cima_atlas_v2_private.release_members','update cima_atlas_v2_private.publication_queue','update cima_atlas_v2_private.release_head']);
 assert.match(block,/head.staged_sha!==sha\|\|head.stage_kind!=='publish'/);
 assert.match(block,/Staged membership differs/);assert.match(block,/Staged queue differs/);
 assert.match(source,/case when q.kind='person' and exists\(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=q.entity_id and m.public_path is not null\) then 'draft' else q.publication_state end/);
});
