import {test} from 'vitest';
import assert from 'node:assert/strict';
import {attachQueuedRequests,queueReleasePlan} from './atlas_v2_queue_projection.mjs';
import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
const entity='12345678-0000-4000-8000-000000000001',request='12345678-0000-4000-8000-000000000002',revision='12345678-0000-4000-8000-000000000003';
const row={entity_id:entity,kind:'trail',atlas_id:'osm-hiking-test',publication_state:'published',payload:{name:'source',operator:'original',unknown:{keep:true}},external_fields:{},source_path:null,source_pointer:null,source_blob_sha:null,content_md5:'a'.repeat(32)};
const bundle={...row,schema:'cimabecco.atlas-publication-request.v1',request_id:request,revision_id:revision,base_content_md5:'b'.repeat(32),queued_content:{description:'private editorial text'},queued_fields:{'fact:operator':'new'},specs:[{field_key:'fact:operator',path:['operator'],value_type:'text',max_length:100}]};
test('queue binds revision to unchanged source, keeps original and legacy overlay',()=>{
 const batch=attachQueuedRequests([row],bundle);
 assert.equal(batch.blocked.length,0);
 assert.equal(batch.accepted[0].revision_id,revision);
 const r=batch.rows[0];
 assert.deepEqual(applyRevisionFields(r.payload,r.specs,r.approved_fields),{name:'source',operator:'new',unknown:{keep:true}});
 assert.equal(row.payload.operator,'original');
 assert.equal(queueReleasePlan(batch,[]).requests[0].legacy_content.description,'private editorial text');
});
test('new identity and stale canonical data block instead of vanishing',()=>{
 assert.equal(attachQueuedRequests([row],{...bundle,publication_state:'draft'}).blocked[0].reason,'new_identity_adapter_required');
 assert.equal(attachQueuedRequests([row],{...bundle,payload:{...row.payload,operator:'stale'}}).blocked[0].reason,'stale_canonical_snapshot');
 const batch=attachQueuedRequests([row],bundle);
 assert.equal(queueReleasePlan(batch,[{kind:row.kind,atlas_id:row.atlas_id}]).complete,false);
 assert.equal(queueReleasePlan(batch,[{kind:row.kind,atlas_id:row.atlas_id}]).requests.length,0);
});
test('reject duplicate requests, invalid request shape and immutable projection fields',()=>{
 assert.throws(()=>attachQueuedRequests([row],[bundle,bundle]),/Duplicate/);
 assert.throws(()=>attachQueuedRequests([row],{...bundle,queued_fields:null}),/Invalid/);
 const b=attachQueuedRequests([row],{...bundle,queued_fields:{slug:'wrong'},specs:[{field_key:'slug',path:['slug'],value_type:'text'}]});
 assert.throws(()=>applyRevisionFields(b.rows[0].payload,b.rows[0].specs,b.rows[0].approved_fields),/Immutable/);
});

test('successive publications retain earlier exports on other records',()=>{
 const row2={...row,entity_id:'12345678-0000-4000-8000-000000000004',atlas_id:'osm-hiking-other'};
 const previous={...bundle,queue_state:'exported'};
 const next={...bundle,...row2,request_id:'12345678-0000-4000-8000-000000000005',revision_id:'12345678-0000-4000-8000-000000000006',queue_state:'ready_for_shadow',queued_fields:{'fact:operator':'other'}};
 const b=attachQueuedRequests([row,row2],[previous,next]);
 assert.equal(b.blocked.length,0);
 assert.equal(b.rows[0].approved_fields['fact:operator'],'new');
 assert.equal(b.rows[1].approved_fields['fact:operator'],'other');
 assert.deepEqual(queueReleasePlan(b,[]).requests.map(q=>q.queue_state),['exported','ready_for_shadow']);
});
