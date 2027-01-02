/** Server-derived compact proof for the immutable raw archive. No caller
 * supplies this object. Version the path and schema together on contract changes. */
import {validStageSnapshot,MAX_STAGE_GZIP_BYTES} from './stage_store_contract.mjs';
import {routeDataset,publicRouteRows} from './route_catalog.mjs';
export const STAGE_PROOF_SCHEMA='cimabecco.atlas-stage-proof.v1';
export const MAX_STAGE_PROOF_BYTES=32*1024*1024;
export const MAX_STAGE_PROOF_GZIP_BYTES=24*1024*1024;
const hash=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const archiveKey=sha=>'atlas/publisher/sha256/'+sha.slice(0,2)+'/'+sha+'.json.gz';
export const proofKey=sha=>'atlas/publisher/proofs/v1/'+sha.slice(0,2)+'/'+sha+'.json.gz';
export function compactRouteProjection(files){
 const routeFiles=files.filter(f=>f.path===routeDataset);
 if(routeFiles.length>1)throw Error('Invalid route dataset membership');
 const rows=routeFiles.length?publicRouteRows(routeFiles[0].data):[];
 // Full validation above checks every coordinate, schema, uniqueness, metrics,
 // source attribution and quality. Only these values are used in DB membership.
 return {fileCount:routeFiles.length,rows:rows.map(r=>({id:r.id,kind:r.kind,name:r.name,source:{sourceSha256:r.source.sourceSha256},geometryFacts:{pointCount:r.geometryFacts.pointCount,segmentCount:r.geometryFacts.segmentCount}}))};
}
export function deriveStageProof(pack,sha,storedBytes,baseline){
 const plan=pack?.plan,files=pack?.files;
 if(!hash.test(sha)||!Number.isInteger(storedBytes)||storedBytes<1||storedBytes>MAX_STAGE_GZIP_BYTES||
   pack?.schema!=='cimabecco.atlas-private-shadow-delta.v1'||pack.baseline!==baseline||!plan||plan.complete!==true||plan.published!==false||
   !Array.isArray(plan.requests)||!plan.requests.length||plan.requests.length>50000||!Array.isArray(files)||
   files.some(f=>typeof f?.path!=='string'||f.path.includes('..')||f.path.startsWith('/')||!f.path.endsWith('.json')||!f.data)||
   !validStageSnapshot(pack.snapshot,plan.requests)||plan.requests.some(q=>!q||!uuid.test(q.request_id??'')))throw Error('Invalid candidate');
 const requests=plan.requests.map(q=>({request_id:q.request_id,entity_id:q.entity_id,revision_id:q.revision_id,base_content_md5:q.base_content_md5,queue_state:q.queue_state,new_identity:Boolean(q.new_identity),public_path:q.public_path??null,...(Boolean(q.new_identity)?{legacy_content:q.legacy_content,editorial_snapshot:q.editorial_snapshot}:{})}));
 if(new Set(requests.map(q=>q.request_id)).size!==requests.length)throw Error('Duplicate request');
 const {count,digest,queued,effective,invalid,queueDigest}=pack.snapshot;
 return {schema:STAGE_PROOF_SCHEMA,baseline,raw_sha256:sha,stored_bytes:storedBytes,snapshot:{count,digest,queued,effective,invalid,queueDigest},request_count:requests.length,changed_file_count:files.length,requests,route_projection:compactRouteProjection(files)};
}
/** Readback is additionally verified against the immutable proof object's SHA.
 * Structural checks are defense-in-depth; raw-to-projection equivalence was
 * established by deriveStageProof in the trusted server, never by the client. */
export function validStoredStageProof(p,sha,baseline){
 const route=p?.route_projection;
 return Boolean(p?.schema===STAGE_PROOF_SCHEMA&&p.baseline===baseline&&p.raw_sha256===sha&&hash.test(sha)&&
 Number.isInteger(p.stored_bytes)&&p.stored_bytes>=1&&p.stored_bytes<=MAX_STAGE_GZIP_BYTES&&
 Array.isArray(p.requests)&&p.requests.length>=1&&p.requests.length<=50000&&p.request_count===p.requests.length&&
 Number.isInteger(p.changed_file_count)&&p.changed_file_count>=0&&validStageSnapshot(p.snapshot,p.requests)&&
 p.requests.every(q=>object(q)&&uuid.test(q.request_id??''))&&new Set(p.requests.map(q=>q.request_id)).size===p.requests.length&&
 route&&[0,1].includes(route.fileCount)&&route.fileCount<=p.changed_file_count&&Array.isArray(route.rows)&&route.rows.length<=10000&&
 (route.fileCount===1||route.rows.length===0)&&new Set(route.rows.map(r=>r.id)).size===route.rows.length&&
 route.rows.every(r=>object(r)&&typeof r.id==='string'&&typeof r.kind==='string'&&typeof r.name==='string'&&hash.test(r.source?.sourceSha256??'')&&Number.isInteger(r.geometryFacts?.pointCount)&&Number.isInteger(r.geometryFacts?.segmentCount)));
}
