import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCaiContacts,isApprovedCaiContact} from '../src/lib/caiContactProjection.mjs';
import {caiSearchEligible} from './seo_index_policy.mjs';
const org='org:cai:sezione:9216049',sourceId='cai:sezione:9216049';
const url='https://www.cai.it/wp-content/themes/yecthemes/customFunctions/responseWebServiceCAI.php?codice=9216049&tipo=sezione';
const source={provider:'cai',sourceId,url};
const base=()=>({id:org,organizationId:org,kind:'organization',name:'Abbiategrasso',slug:'cai-abbiategrasso',
 sourceIds:{cai:{tipo:'sezione',codice:'9216049'}},quality:{identityVerified:true,publishable:true,reviewRequired:false},
 source,headOffice:{sourceId,sourceUrl:url,addressLines:['Via Legnano 9','Abbiategrasso']},
 contacts:[{type:'email',value:'abbiategrasso@cai.it',sourceId,sourceUrl:url},{type:'pec',value:'abbiategrasso@pec.cai.it',sourceId,sourceUrl:url}],websites:[],description:'Original'});
const evidence=(values,extra={})=>[{provider:'cai',document_kind:'section_contact_registry',external_id:org,
 source_url:url,content_sha256:'a'.repeat(64),retrieved_at:'2027-01-01T10:00:00+00:00',
 method:'cai_registry_contact_refresh_v1',values,...extra}];
test('official proof fills missing contacts without mutating source and unlocks actual SEO gate',()=>{
 const original=base(),before=structuredClone(original);
 const out=projectCaiContacts(original,org,{contact_phone:'029123456',website_url:'https://example.it/'},
 evidence({contact_phone:'029123456',website_url:'https://example.it/'}));
 assert.deepEqual(original,before);assert.equal(caiSearchEligible(original),false);assert.equal(caiSearchEligible(out),true);
 assert.equal(out.contacts.at(-1).sourceId,sourceId);assert.equal(out.contacts.at(-1).sourceUrl,url);
 assert.deepEqual(out.contacts.slice(0,2),original.contacts);assert.equal(out.description,'Original');
 assert.equal(out.websites[0].url,'https://example.it/');
});
test('approved manager override remains editorial, and the same scoped card stays indexable',()=>{
 const original=base();
 const content={contact_phone:'029123457',contact_email:'new@example.it'};
 const out=projectCaiContacts(original,org,content,evidence({contact_phone:'029123456'}));
 const phone=out.contacts.find(c=>c.type==='telefono'),email=out.contacts.find(c=>c.type==='email');
 assert.equal(phone.sourceId,'cimabecco:editorial');assert.equal(phone.sourceUrl,undefined);
 assert.ok(isApprovedCaiContact(phone,org));assert.ok(isApprovedCaiContact(email,org));assert.equal(caiSearchEligible(out),true);
 assert.equal(caiSearchEligible({...out,quality:{...out.quality,reviewRequired:true}}),false);
 assert.equal(caiSearchEligible({...out,contacts:out.contacts.map(c=>c.type==='telefono'?{...c,scopeId:'org:cai:sezione:9999999'}:c)}),false);
});
test('same approved revision replay is deterministic; old release or null still preserves baseline',()=>{
 const original=base(),content={contact_phone:'029123456'},docs=evidence(content);
 const first=projectCaiContacts(original,org,content,docs);
 assert.deepEqual(projectCaiContacts(original,org,content,docs),first);
 assert.deepEqual(projectCaiContacts(original,org,{},[]),original);
 assert.deepEqual(projectCaiContacts(original,org,{contact_phone:null},docs),original);
});
test('source mismatch, wrong scope, dummy phone and unsupported redirect are rejected',()=>{
 assert.throws(()=>projectCaiContacts(base(),org,{contact_phone:'029123456'},evidence({contact_phone:'029123456'},{external_id:'org:cai:sezione:9999999'})),/identity mismatch/);
 assert.throws(()=>projectCaiContacts(base(),'org:cai:sezione:9999999',{contact_phone:'029123456'},[]),/target mismatch/);
 assert.throws(()=>projectCaiContacts(base(),org,{contact_phone:'000000000'},[]),/Invalid CAI phone/);
 assert.throws(()=>projectCaiContacts(base(),org,{website_url:'http://example.it'},[]),/Invalid CAI website/);
});
test('registry refresh never replaces pre-existing source contact; manager has explicit override',()=>{
 const original=base();
 assert.throws(()=>projectCaiContacts(original,org,{contact_email:'new@example.it'},evidence({contact_email:'new@example.it'})),/cannot replace/);
 const out=projectCaiContacts(original,org,{contact_email:'new@example.it'},[]);
 assert.equal(out.contacts.find(c=>c.type==='email').value,'new@example.it');
 assert.equal(original.contacts[0].value,'abbiategrasso@cai.it');
 const already=projectCaiContacts(original,org,{contact_email:'abbiategrasso@cai.it'},evidence({contact_email:'abbiategrasso@cai.it'}));
 assert.deepEqual(already,original);
});
test('verified homepage is not overwritten by an official refresh, and unproven edits are not labelled verified',()=>{
 const original={...base(),verifiedHomepage:{url:'https://old.example.it/'}};
 assert.throws(()=>projectCaiContacts(original,org,{website_url:'https://new.example.it/'},evidence({website_url:'https://new.example.it/'})),/cannot replace/);
 const out=projectCaiContacts(original,org,{website_url:'https://new.example.it/'},[]);
 assert.equal(out.verifiedHomepage,undefined);assert.equal(out.websites[0].sourceId,'cimabecco:editorial');
 assert.equal(original.verifiedHomepage.url,'https://old.example.it/');
});

import {attachQueuedRequests,queueReleasePlan} from './atlas_v2_queue_projection.mjs';
test('exact accepted queue carries frozen evidence into cumulative replay, stale requests do not',()=>{
 const entity_id='12345678-1234-1234-1234-123456789012';
 const row={entity_id,kind:'cai',atlas_id:org,payload:base(),external_fields:{},content_md5:'f'.repeat(32)};
 const q={schema:'cimabecco.atlas-publication-request.v1',request_id:'12345678-1234-1234-1234-123456789013',entity_id,kind:'cai',atlas_id:org,
 revision_id:'12345678-1234-1234-1234-123456789014',publication_state:'published',base_content_md5:'f'.repeat(32),content_md5:row.content_md5,payload:row.payload,external_fields:{},
 queued_content:{contact_phone:'029123456'},queued_fields:{},specs:[],editorial_snapshot:{relations:[],photos:[],cai_contacts:evidence({contact_phone:'029123456'})}};
 const batch=attachQueuedRequests([row],q);
 assert.equal(batch.accepted.length,1);assert.equal(batch.blocked.length,0);
 const target=batch.rows[0];
 const published=projectCaiContacts(target.payload,org,target.approved_cai_contact_content,target.approved_cai_contact_evidence);
 const plan=queueReleasePlan(batch,[]).requests[0];
 assert.deepEqual(projectCaiContacts(row.payload,org,plan.legacy_content,plan.editorial_snapshot.cai_contacts),published);
 const stale=attachQueuedRequests([row],{...q,content_md5:'e'.repeat(32)});
 assert.equal(stale.accepted.length,0);assert.equal(stale.blocked[0].reason,'stale_canonical_snapshot');
});

test('real organization payload supports description-only and combined revisions; queue kind is not payload kind',()=>{
 const baseRecord=base(), newDescription='Original editorial description';
 const restored={...baseRecord,description:newDescription};
 assert.deepEqual(projectCaiContacts(restored,org,{description:newDescription},[]),restored);
 const combined=projectCaiContacts(restored,org,{description:newDescription,contact_phone:'029123456'},evidence({contact_phone:'029123456'}));
 assert.equal(combined.description,newDescription);assert.equal(combined.contacts.find(c=>c.type==='telefono').value,'029123456');
 assert.throws(()=>projectCaiContacts({...restored,kind:'cai'},org,{},[]),/target mismatch/);
});
