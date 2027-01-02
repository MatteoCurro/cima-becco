import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {decodeStagePack,matchesStageFingerprint,exactStageIdentityMap} from './stage_store_contract.mjs';
import {deriveStageProof,validStoredStageProof,archiveKey,proofKey,compactRouteProjection} from './stage_proof_contract.mjs';
import {routeDataset,routeSlug} from './route_catalog.mjs';
const sha='a'.repeat(64),base='b'.repeat(40),md5='c'.repeat(32);
const uid=n=>'00000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const request=n=>({request_id:uid(n+1),entity_id:uid(n+100000),revision_id:n%2?uid(n+200000):null,base_content_md5:md5,queue_state:n<500?'ready_for_shadow':'exported',new_identity:n%2===0,public_path:'/cime/line-'+n+'/',legacy_content:{description:'Specific original text '+n},editorial_snapshot:{photos:[],relations:[],track:null},ignored:'must not survive'});
const route=(n,points=8)=>{let id='c2c:route:'+n,name='Route '+n,kind='itinerary';return {id,name,kind,slug:routeSlug(kind,id,name),activities:['hiking'],segments:[Array.from({length:points},(_,i)=>[11+(i%3000)/100000,46+(i%2000)/100000,1000+i%200])],geometryFacts:{pointCount:points,segmentCount:1,elevationAvailable:true,distanceM:200,maxGapM:1,maxStepM:5,gainM:5,lossM:5},source:{provider:'camptocamp',url:'https://www.camptocamp.org/routes/'+n+'/it',historyUrl:'https://www.camptocamp.org/routes/history/'+n+'/it',license:'CC-BY-SA-3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/',sourceSha256:sha,geometryPointer:'/geometry/geom_detail'},reported:{},quality:{gate:'G1',seoIndexable:false,trackSourceVerified:true}}};
const pack=(n=500,routes=[route(1)])=>({schema:'cimabecco.atlas-private-shadow-delta.v1',baseline:base,snapshot:{count:70000,digest:md5,queueDigest:'d'.repeat(32),queued:500,effective:n,invalid:0},plan:{complete:true,published:false,requests:Array.from({length:n},(_,i)=>request(i))},files:[{path:routeDataset,data:{schema:'cimabecco.c2c-verified-routes.v1',rows:routes}},{path:'atlas/refuges-v1.json',data:{rows:[{description:'discard me'}]}}],identity_records:[{private:'discard me too'}]});
const hash=b=>createHash('sha256').update(b).digest('hex');
const gz=async b=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
test('compact proof exact counts, original SHA and six fingerprints, no huge datasets or geometry',()=>{
 const p=pack(),q=deriveStageProof(p,sha,123,base);
 assert.equal(q.raw_sha256,sha);assert.equal(q.stored_bytes,123);assert.equal(q.changed_file_count,2);assert.equal(q.request_count,500);
 assert.deepEqual(q.snapshot,p.snapshot);assert.equal(q.requests[0].legacy_content.description,p.plan.requests[0].legacy_content.description);assert.deepEqual(q.requests[0].editorial_snapshot,p.plan.requests[0].editorial_snapshot);
 assert.equal(q.requests[1].legacy_content,undefined);assert.equal(q.requests[1].editorial_snapshot,undefined);assert.equal(q.requests[0].ignored,undefined);assert.equal(q.files,undefined);assert.equal(q.identity_records,undefined);
 assert.deepEqual(q.route_projection,{fileCount:1,rows:[{id:'c2c:route:1',kind:'itinerary',name:'Route 1',source:{sourceSha256:sha},geometryFacts:{pointCount:8,segmentCount:1}}]});
 assert(validStoredStageProof(q,sha,base));assert(!validStoredStageProof(q,'f'.repeat(64),base));assert(!validStoredStageProof(q,sha,'f'.repeat(40)));
 assert(matchesStageFingerprint(p.snapshot,q.snapshot,q.requests));assert(!matchesStageFingerprint({...p.snapshot,queueDigest:'e'.repeat(32)},q.snapshot,q.requests));
 const rawRows=q.requests.map((v,i)=>({...v,kind:'summit',atlas_id:'test:'+i,path:'/cime/line-'+i+'/'}));assert(exactStageIdentityMap(q.requests,rawRows));assert(!exactStageIdentityMap(q.requests,rawRows.slice(1)));
});
test('same raw archive -> deterministic compact proof and gzip readback',async()=>{
 const raw=Buffer.from(JSON.stringify(pack())),archive=gzipSync(raw),rawHash=hash(archive);
 const q=deriveStageProof(await decodeStagePack(new Uint8Array(archive)),rawHash,archive.length,base);
 const proof1=await gz(new TextEncoder().encode(JSON.stringify(q))),proof2=await gz(new TextEncoder().encode(JSON.stringify(deriveStageProof(await decodeStagePack(new Uint8Array(archive)),rawHash,archive.length,base))));
 assert.equal(hash(proof1),hash(proof2));assert(validStoredStageProof(await decodeStagePack(proof1),rawHash,base));
 assert.equal(archiveKey(rawHash),'atlas/publisher/sha256/'+rawHash.slice(0,2)+'/'+rawHash+'.json.gz');
 assert.equal(proofKey(rawHash),'atlas/publisher/proofs/v1/'+rawHash.slice(0,2)+'/'+rawHash+'.json.gz');
});
test('duplicate route files/ids and any invalid geometry, source, quality fail closed',()=>{
 const p=pack();p.files.push(p.files[0]);assert.throws(()=>deriveStageProof(p,sha,123,base));
 for(const mutate of [r=>r.push(r[0]),r=>r[0].segments[0][3][0]=200,r=>r[0].source.license='unknown',r=>r[0].quality.seoIndexable=true,r=>r[0].geometryFacts.pointCount=999]){
  const p=pack();mutate(p.files[0].data.rows);assert.throws(()=>deriveStageProof(p,sha,123,base));
 }
 assert.deepEqual(compactRouteProjection([]),{fileCount:0,rows:[]});
});
test('malformed, incomplete, duplicate, stale and oversize inputs fail',()=>{
 for(const mutate of [p=>p.plan.complete=false,p=>p.snapshot.invalid=1,p=>p.plan.requests[1]=p.plan.requests[0],p=>p.files[0].path='../bad.json',p=>p.snapshot.effective++,p=>p.baseline='wrong']){
  const p=pack();mutate(p);assert.throws(()=>deriveStageProof(p,sha,123,base));
 }
 assert.throws(()=>deriveStageProof(pack(),sha,25*1024*1024,base));
 const p=deriveStageProof(pack(),sha,123,base);assert(!validStoredStageProof({...p,request_count:499},sha,base));assert(!validStoredStageProof({...p,changed_file_count:0},sha,base));
});
if(process.env.STAGE_BENCH==='1'){
 // Synthetic approximate size: 6144 requests, 955 full route point arrays,
 // several changed datasets; random payload approximates last 7.93MB gzip.
 const c=pack(6144,Array.from({length:955},(_,i)=>route(i+1,850)));
 c.files.push({path:'atlas/summits-v1.json',data:{opaque:randomBytes(Math.floor(7.5*1024*1024)).toString('base64')}});
 const raw=Buffer.from(JSON.stringify(c)),archive=gzipSync(raw),shaRaw=hash(archive);
 const measure=async(label,fn)=>{const a=process.cpuUsage(),start=performance.now();const result=await fn();const cpu=process.cpuUsage(a);console.log(JSON.stringify({phase:label,cpuMs:Math.round((cpu.user+cpu.system)/1000),wallMs:Math.round(performance.now()-start)}));return result;};
 console.log(JSON.stringify({rawBytes:raw.length,gzipBytes:archive.length,requests:6144,routes:955,points:955*850}));
 await measure('archive-native-hashes',async()=>{assert.equal(hash(archive),shaRaw);assert.equal(hash(archive),shaRaw)});
 const compact=await measure('proof-decode-full-validate',async()=>deriveStageProof(await decodeStagePack(new Uint8Array(archive)),shaRaw,archive.length,base));
 const proofZip=await measure('proof-gzip-hashes',async()=>{const z=await gz(new TextEncoder().encode(JSON.stringify(compact)));hash(z);hash(z);return z});
 console.log(JSON.stringify({proofGzipBytes:proofZip.length,proofDecodedBytes:Buffer.byteLength(JSON.stringify(compact))}));
 await measure('finalize-readback-decode-local-preconditions',async()=>{const q=await decodeStagePack(proofZip);assert(validStoredStageProof(q,shaRaw,base));assert.equal(hash(archive),shaRaw);assert(matchesStageFingerprint(c.snapshot,q.snapshot,q.requests));});
}
