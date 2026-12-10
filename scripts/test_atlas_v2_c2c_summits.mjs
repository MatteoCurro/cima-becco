import test from 'node:test';
import assert from 'node:assert/strict';
import {insertC2cSummits,isC2cSummitRequest} from './atlas_v2_new_summits.mjs';
import {c2cSummitRows} from '../src/lib/c2cSummitRelease.mjs';
import {makeCentralCredits} from './build_source_credits.mjs';
const request={kind:'summit',entity_id:'11111111-1111-4111-8111-111111111111',atlas_id:'c2c:waypoint:123',publication_state:'draft',path:'/cime/c2c-123/',request_id:'11111111-1111-4111-8111-111111111112',payload:{id:'c2c:waypoint:123',kind:'summit',name:'Monte di prova',source:'camptocamp',sourceUrl:'https://api.camptocamp.org/waypoints/123',lat:46,lon:12,facts:{waypoint_type:'summit',elevation:2450}},external_fields:{},queued_content:{},queued_fields:{},specs:[]};
test('typed C2C summit leaves all old G2 rows intact',()=>{
 const old={entities:[{id:'legacy',slug:'legacy'}]};
 const r=insertC2cSummits(old,[request]);
 assert.deepEqual(r.catalog.entities,old.entities);
 assert.equal(r.inserted[0].path,'/cime/monte-di-prova/');
 const [p]=c2cSummitRows(r.catalog);assert.equal(p.facts.elevationM.value,2450);assert.deepEqual(p.slugAliases,['c2c-123']);assert.equal(p.quality.seoIndexable,false);assert.equal(p.media.length,0);assert.ok(!p.shortSummary.includes('Camptocamp'));
 const credits=makeCentralCredits([],[],{},'',[],[],[p]);
 assert.ok(credits.textCredits.some(c=>c.sourceId===p.id&&c.sourceUrl.includes('/history/123/it')));
 assert.throws(()=>insertC2cSummits(old,[request,request]));
});
test('rejects mismatched identities and attribution in descriptions',()=>{
 assert.ok(isC2cSummitRequest(request));
 assert.equal(isC2cSummitRequest({...request,path:'/falesie/legacy/'}),false);
 assert.throws(()=>insertC2cSummits({entities:[]},[{...request,queued_content:{description:'Fonte: https://example.com'}}]));
});

test('collision with legacy permalink gets a geographical suffix and existing public slug is retained',()=>{const old={entities:[{id:'legacy',slug:'monte-di-prova'}]};const r=insertC2cSummits(old,[request]);assert.match(r.inserted[0].path,/^\/cime\/monte-di-prova-2450m-4600000-1200000\/$/);const q={...request,path:r.inserted[0].path};assert.equal(insertC2cSummits(old,[q]).inserted[0].path,q.path);});
