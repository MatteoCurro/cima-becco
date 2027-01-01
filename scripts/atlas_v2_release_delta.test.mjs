import {test} from 'vitest';
import assert from 'node:assert/strict';
import {makeReleaseDelta,semanticSha256,climbingEditorialKind} from './atlas_v2_release_delta.mjs';
const a={routes:[{slug:'real',operator:'old'}]},b={routes:[{slug:'real',operator:'new'}]};
const pack={schema:'cimabecco.atlas-private-shadow-delta.v1',baseline:'76b6fd8f1d468e1c94fd63352e5fc26799666edd',plan:{complete:true,published:false},files:[{path:'routes.json',base_sha256:semanticSha256(a),data:b}]};
test('candidate replaces only exact known source and fails on stale baseline',()=>{
 const d=makeReleaseDelta(pack);
 assert.deepEqual(d.applyRoute('routes.json',a),b);
 assert.equal(d.finish(),1);
 assert.throws(()=>makeReleaseDelta(pack).applyRoute('routes.json',{routes:[]}),/baseline differs/);
 assert.throws(()=>makeReleaseDelta(pack).finish(),/Not all/);
 assert.throws(()=>makeReleaseDelta({...pack,files:[{...pack.files[0],path:'../private.json'}]}),/Unmapped/);
});
test('canonical hashing is independent of object key order but preserves array order',()=>{
 assert.equal(semanticSha256({b:2,a:1}),semanticSha256({a:1,b:2}));
 assert.notEqual(semanticSha256([1,2]),semanticSha256([2,1]));
});

test('climbing dossier lookups retain crag text and isolate exact sector, subsector and route identities',()=>{
 const requests=[
  {kind:'climbing_crag',atlas_id:'crag-1',legacy_content:{description:'Parent description'}},
  {kind:'climbing_sector',atlas_id:'sector-1',legacy_content:{description:'Sector description'}},
  {kind:'climbing_sector',atlas_id:'subsector-1',legacy_content:{description:'Subsector description'}},
  {kind:'climbing_route',atlas_id:'sector-1',legacy_content:{description:'Distinct route description'}},
 ];
 const d=makeReleaseDelta({...pack,plan:{...pack.plan,requests}});
 const description=(kind,id)=>d.editorialDescription(climbingEditorialKind(kind),id);
 assert.equal(description('site','crag-1'),'Parent description');
 assert.equal(description('sector','sector-1'),'Sector description');
 assert.equal(description('subsector','subsector-1'),'Subsector description');
 assert.equal(description('route','sector-1'),'Distinct route description');
 assert.equal(description('sector','crag-1'),null);
 assert.equal(description('route','crag-1'),null);
 assert.equal(description('route','subsector-1'),null);
 assert.equal(description('sector','missing'),null);
});
