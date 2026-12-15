import test from 'node:test';
import assert from 'node:assert/strict';
import {insertC2cSummits,isC2cSummitRequest} from './atlas_v2_new_summits.mjs';
import {c2cSummitRows} from '../src/lib/c2cSummitRelease.mjs';
import {attachQueuedRequests} from './atlas_v2_queue_projection.mjs';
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

test('rolled back paths remain reserved against later homonyms',()=>{const old={entities:[]};const history=[{entity_id:request.entity_id,path:'/cime/monte-di-prova/'}];const newer={...request,entity_id:'22222222-2222-4222-8222-222222222222',request_id:'22222222-2222-4222-8222-222222222223',atlas_id:'c2c:waypoint:124',path:'/cime/c2c-124/',payload:{...request.payload,id:'c2c:waypoint:124',sourceUrl:'https://api.camptocamp.org/waypoints/124',lat:45},historical_summit_paths:history};const restored={...request,historical_public_path:'/cime/monte-di-prova/'};const r=insertC2cSummits(old,[newer,restored]);assert.equal(r.inserted.find(x=>x.entity_id===request.entity_id).path,'/cime/monte-di-prova/');assert.notEqual(r.inserted.find(x=>x.entity_id===newer.entity_id).path,'/cime/monte-di-prova/');assert.notEqual(insertC2cSummits(old,[newer]).inserted[0].path,'/cime/monte-di-prova/');});

test('mixed published GeoNames request forwards historical reservations to the C2C adapter',()=>{
 const meta={schema:'cimabecco.atlas-publication-request.v1',base_content_md5:'a'.repeat(32),revision_id:null,editorial_snapshot:{relations:[],photos:[]}};
 const geo={kind:'summit',atlas_id:'geonames:42',entity_id:'33333333-3333-4333-8333-333333333333',publication_state:'published',path:'/cime/legacy/',payload:{id:'geonames:42'},external_fields:{}};
 const history=[{entity_id:'44444444-4444-4444-8444-444444444444',path:'/cime/monte-di-prova/'}];
 const geoRequest={...geo,...meta,request_id:'00000000-0000-4000-8000-000000000001',queued_content:{},queued_fields:{},specs:[],historical_summit_paths:history};
 const batch=attachQueuedRequests([geo],[geoRequest,{...request,...meta}]);
 assert.equal(batch.blocked.length,0);
 assert.equal(batch.accepted.length,2);
 assert.equal(batch.drafts.length,1);
 assert.deepEqual(batch.drafts[0].historical_summit_paths,history);
 const result=insertC2cSummits({entities:[{id:'geonames:42',slug:'legacy'}]},batch.drafts);
 assert.notEqual(result.inserted[0].path,history[0].path);
 assert.equal(result.catalog.entities[0].slug,'legacy');
});

test('verified C2C legacy match adds a G1 dossier but keeps the original marker and alias',()=>{
 const raw=[100,'Monte di prova',46,12,2450,'s','IT','MT'];
 const entry={external_id:'123',geonames_id:'100',tile:'45_10',distance_m:0,elevation_delta_m:0,legacy:raw,decision:'verified'};
 const context={entries:new Map([['123',entry]]),getRow:()=>raw,tileSize:5};
 const result=insertC2cSummits({entities:[]},[request],context);
 const [p]=c2cSummitRows(result.catalog);
 assert.equal(p.sourceIds.geonames,'100');
 assert.deepEqual(p.slugAliases,['gn100-45x10','c2c-123']);
 assert.deepEqual(p.geo.point,{lat:46,lng:12});
 assert.equal(p.quality.seoIndexable,false);
 assert.throws(()=>insertC2cSummits({entities:[{id:'other',slug:'other',sourceIds:{geonames:'100'}}]},[request],context),/Duplicate GeoNames/);
 assert.throws(()=>insertC2cSummits({entities:[]},[request],{...context,getRow:()=>[...raw.slice(0,4),2500,...raw.slice(5)]}),/evidence changed/);
 assert.throws(()=>insertC2cSummits({entities:[]},[request],{...context,entries:new Map([['123',{...entry,decision:'territorial_review'}]])}),/requires review/);
 const bad={...p,slugAliases:['gn999-45x10','c2c-123']};
 assert.throws(()=>c2cSummitRows({c2cEntities:[bad]}));
});
