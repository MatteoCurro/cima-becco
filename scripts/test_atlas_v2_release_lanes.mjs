import test from 'node:test';
import assert from 'node:assert/strict';
import {releasePlan,checkCatalogRelease} from './atlas_v2_release_lanes.mjs';
const state={active_sha:'a',stage_id:null,pending:50};
test('data push preserves active CMS without consuming pending requests',()=>assert.deepEqual(releasePlan(state,'data'),{lane:'data',mode:'reuse',build:true}));
test('CMS trigger consumes only pending approved requests',()=>{assert.equal(releasePlan(state,'cms').mode,'generate');assert.equal(releasePlan({...state,pending:0},'cms').build,false)});
test('staged recovery wins both lanes',()=>{for(const lane of ['data','cms'])assert.deepEqual(releasePlan({...state,stage_id:'stage'},lane),{lane:'recovery',mode:'reuse',build:true})});
const row=(path,kind,id)=>({path,identity:{kind,id},archive:false});
const old=row('/cime/a/','summit','old'),route=row('/route/osm-hiking-16251340/','trail','osm-hiking-16251340'),newPeak=row('/cime/b/','summit','c2c:waypoint:1');
const catalog=(...rows)=>({version:1,rows});
const pack={plan:{requests:[{new_identity:true,kind:'summit',atlas_id:'c2c:waypoint:1',public_path:newPeak.path}]}};
test('OSM addition travels in data lane, not CMS lane',()=>{assert.equal(checkCatalogRelease(catalog(old),catalog(old,route),null,'data').upstreamAdditions,1);assert.throws(()=>checkCatalogRelease(catalog(old),catalog(old,route),null,'cms'),/Unapproved CMS path/)});
test('after source release CMS independently adds approved peak',()=>assert.equal(checkCatalogRelease(catalog(old,route),catalog(old,route,newPeak),pack,'cms').editorialAdditions,1));
test('data release must preserve active approved identity',()=>{assert.throws(()=>checkCatalogRelease(catalog(old,newPeak),catalog(old,route),pack,'data'),/Approved identity missing/);assert.throws(()=>checkCatalogRelease(catalog(old),catalog(route),null,'data'),/Existing catalog path missing/);assert.throws(()=>checkCatalogRelease(catalog(old),catalog({...old,identity:{kind:'summit',id:'changed'}}),null,'data'),/Existing identity changed/)});
test('duplicate paths and unknown lane fail closed',()=>{assert.throws(()=>checkCatalogRelease(catalog(old),catalog(old,old),null,'cms'),/Duplicate/);assert.throws(()=>releasePlan(state,'other'),/Unknown/)});

test('rollback plan is distinguished from publish recovery',()=>assert.deepEqual(releasePlan({...state,stage_id:'stage',stage_kind:'rollback'},'cms'),{lane:'rollback',mode:'reuse',build:true}));
test('rollback permits exactly the registered withdrawn identity',()=>{
 const removed=[{path:newPeak.path,kind:'summit',id:'c2c:waypoint:1'}];
 assert.equal(checkCatalogRelease(catalog(old,newPeak),catalog(old),null,'rollback',removed).rollbackRemovals,1);
 assert.throws(()=>checkCatalogRelease(catalog(old,newPeak),catalog(old),null,'rollback',[]),/Unapproved rollback removal/);
 assert.throws(()=>checkCatalogRelease(catalog(old,newPeak),catalog(old),null,'data',removed),/Unexpected rollback/);
 assert.throws(()=>checkCatalogRelease(catalog(old,newPeak),catalog(old,newPeak),null,'rollback',removed),/Authorized rollback identity still present/);
 assert.throws(()=>checkCatalogRelease(catalog(old,newPeak,route),catalog(old),null,'rollback',removed),/Unapproved rollback removal/);
});

test('rollback readback retry is idempotent when Pages already removed the authorized identity',()=>{
 const removed=[{path:newPeak.path,kind:'summit',id:'c2c:waypoint:1'}];
 assert.equal(checkCatalogRelease(catalog(old),catalog(old),null,'rollback',removed).rollbackRemovals,0);
});

test('production OSM addition does not consume CMS queue; unapproved C2C cannot enter data lane',()=>{
 const osm=row('/route/osm-hiking-8871617/','trail','osm-hiking-8871617');
 assert.equal(checkCatalogRelease(catalog(old),catalog(old,osm),null,'data').upstreamAdditions,1);
 assert.throws(()=>checkCatalogRelease(catalog(old),catalog(old,newPeak),null,'data'),/Unapproved Camptocamp identity/);
 assert.equal(checkCatalogRelease(catalog(old,osm),catalog(old,osm,newPeak),pack,'cms').editorialAdditions,1);
});
