import {isDeepStrictEqual as equal} from 'node:util';
import {isC2cRouteRequest} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {isC2cSummitRequest} from './atlas_v2_new_summits.mjs';
import {isLegacyPersonRequest} from '../supabase/functions/atlas-v2-private-queue-worker/legacy_person_catalog.mjs';
import {isManualClimbingRequest} from './atlas_v2_new_climbing.mjs';
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const identity=r=>r.kind+':'+r.atlas_id;
/** Consume immutable server-issued requests against the exact published snapshot.
 * A draft is NOT an existing frontend record: it must go through a new-identity
 * adapter, never be silently inserted into an arbitrary source file.
 * Legacy content has a separate current frontend RPC contract and is retained in
 * the private release plan; it is not misrepresented as a baked JSON field. */
export function attachQueuedRequests(rows,input){
 const requests=Array.isArray(input)?input:[input];
 const byEntity=new Map(rows.map(r=>[r.entity_id,r]));
 const byIdentity=new Map(rows.map(r=>[identity(r),r]));
 const seen=new Set(),requestIds=new Set(),accepted=[],blocked=[],drafts=[];
 const next=rows.map(r=>({...r}));
 const nextByEntity=new Map(next.map(r=>[r.entity_id,r]));
 for(const q of requests){
  if(!object(q)||q.schema!=='cimabecco.atlas-publication-request.v1'||!uuid.test(q.request_id??'')||!uuid.test(q.entity_id??'')||!(q.revision_id===null||uuid.test(q.revision_id??''))||!(/^[a-f0-9]{32}$/.test(q.base_content_md5??''))||!object(q.payload)||!object(q.external_fields)||!object(q.queued_content)||!object(q.queued_fields)||!Array.isArray(q.specs))throw Error('Invalid private publication request');
  if(seen.has(q.entity_id)||requestIds.has(q.request_id))throw Error('Duplicate queued entity/request');
  seen.add(q.entity_id);requestIds.add(q.request_id);
  const fail=reason=>blocked.push({request_id:q.request_id,entity_id:q.entity_id,kind:q.kind,atlas_id:q.atlas_id,reason});
  if(q.editorial_snapshot?.track?.sha256&&(q.kind!=='trail'||q.publication_state!=='published'||!q.track_projection)){fail('verified_gpx_projection_required');continue;}
  if(q.publication_state!=='published'){
   if(!(isManualClimbingRequest(q)||isC2cSummitRequest(q)||isC2cRouteRequest(q)||isLegacyPersonRequest(q))||byEntity.has(q.entity_id)||byIdentity.has(identity(q))){fail('new_identity_adapter_required');continue;}
   drafts.push(q);
   accepted.push({request_id:q.request_id,entity_id:q.entity_id,kind:q.kind,atlas_id:q.atlas_id,revision_id:q.revision_id,base_content_md5:q.base_content_md5,queue_state:q.queue_state??'ready_for_shadow',legacy_content:q.queued_content,editorial_snapshot:q.editorial_snapshot??{relations:[],photos:[]},requested_at:q.requested_at??'',path:q.path??null,new_identity:true});
   continue;
  }
  const row=byEntity.get(q.entity_id);
  if(!row||byIdentity.get(identity(q))!==row||(q.revision_id===null&&!q.editorial_snapshot)){fail('identity_or_revision_missing');continue;}
  if(!equal(row.payload,q.payload)||!equal(row.external_fields??{},q.external_fields)||['source_path','source_pointer','source_blob_sha'].some(k=>(row[k]??null)!==(q[k]??null))||(row.content_md5!==undefined&&row.content_md5!==q.content_md5)){fail('stale_canonical_snapshot');continue;}
  const target=nextByEntity.get(q.entity_id);
  target.approved_fields=q.queued_fields;
  target.specs=q.specs;
  if(q.kind==='cai'){
   target.approved_cai_contact_content=q.queued_content;
   target.approved_cai_contact_evidence=q.editorial_snapshot?.cai_contacts??[];
  }
  if(q.editorial_snapshot?.track?.sha256){target.track_projection=q.track_projection;target.track_snapshot=q.editorial_snapshot.track;}
  accepted.push({request_id:q.request_id,entity_id:q.entity_id,kind:q.kind,atlas_id:q.atlas_id,revision_id:q.revision_id,base_content_md5:q.base_content_md5,queue_state:q.queue_state??'ready_for_shadow',legacy_content:q.queued_content,editorial_snapshot:q.editorial_snapshot??{relations:[],photos:[]},requested_at:q.requested_at??'',path:q.path??null});
 }
 // The worker emits global summit path reservations on the first summit request,
 // which can be a published GeoNames row rather than a C2C draft. Carry them
 // across the typed adapter boundary, including reservations for absent rows.
 const firstC2c=drafts.findIndex(isC2cSummitRequest);
 if(firstC2c>=0){
  const historical_summit_paths=requests.flatMap(q=>q.historical_summit_paths??[]);
  drafts[firstC2c]={...drafts[firstC2c],historical_summit_paths};
 }
 return {rows:next,accepted,blocked,drafts};
}
export function queueReleasePlan(batch,failures){
 const failed=new Set(failures.map(identity));
 const accepted=batch.accepted.filter(q=>!failed.has(identity(q)));
 const blocked=[...batch.blocked,...batch.accepted.filter(q=>failed.has(identity(q))).map(({legacy_content,...q})=>({...q,reason:'frontend_projection_failed'}))];
 return {schema:'cimabecco.atlas-shadow-release-plan.v1',published:false,complete:blocked.length===0,requests:accepted,blocked};
}
