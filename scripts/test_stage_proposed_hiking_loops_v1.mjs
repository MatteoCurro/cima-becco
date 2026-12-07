import {test} from 'node:test';
import {readFileSync as readFixture} from 'node:fs';
import assert from 'node:assert/strict';
import {generateProposedLoops} from './stage_proposed_hiking_loops_v1.mjs';

const p=(nodeId,lng,lat)=>({nodeId:String(nodeId),xy:[lng,lat]});
const A=p(1,7,45), B=p(2,7.018,45.006), C=p(3,7.032,45), D=p(4,7.017,44.992);
const r=(relationId,points,overrides={})=>({relationId:String(relationId),slug:'osm-hiking-'+relationId,
 source:'https://www.openstreetmap.org/relation/'+relationId,licence:'https://opendatacommons.org/licenses/odbl/1-0/',
 discipline:'hike',status:'candidate-permitted',topologyProof:'osm-node-chain-verified',
 allowedDirection:'forward',points,...overrides});
const start={nodeId:'1',xy:A.xy,label:'Partenza di prova',kind:'documented-trailhead',source:'https://example.org/trailhead'};
const f=(routes,trailheads=[start])=>generateProposedLoops({version:1,snapshot:'synthetic-fixture',routes,trailheads});
const there=r(10,[A,B,C]), back=r(11,[C,D,A]);
test('two genuinely distinct one-way routes produce a separate stable, non-official proposal',()=>{
 const a=f([there,back]), b=f([back,there]);
 assert.equal(a.publication,false);
 assert.equal(a.entries.length,1);
 assert.deepEqual(a,b);
 const [loop]=a.entries;
 assert.equal(loop.isOfficialCai,false);
 assert.equal(loop.passability,'not-verified');
 assert.equal(loop.routingAllowed,false);
 assert.equal(loop.seoIndexable,false);
 assert.deepEqual(loop.nodeIds,['1','2','3','4','1']);
 assert.deepEqual(loop.geometry.coordinates,[A.xy,B.xy,C.xy,D.xy,A.xy]);
});
test('equal coordinates cannot replace a proved shared node ID',()=>{
 assert.deepEqual(f([there,r(11,[p(30,...C.xy),D,A])]).entries,[]);
 assert.throws(()=>f([there,r(11,[p(3,7.04,45),D,A])]),/Conflicting node/);
});
test('reverses a leg only when its input explicitly permits both directions',()=>{
 assert.equal(f([there,r(11,[A,D,C])]).entries.length,0);
 assert.equal(f([there,r(11,[A,D,C],{allowedDirection:'both'})]).entries.length,1);
});
test('rejects ordinary out-and-back, including resampled identical lines',()=>{
 assert.equal(f([there,r(11,[C,B,A])]).entries.length,0);
 assert.equal(f([r(10,[A,p(8,7.01,45),C]),r(11,[C,p(9,7.02,45),A])]).entries.length,0);
});
test('unknown, stale, via ferrata and unproved inputs cannot enter the catalogue',()=>{
 for (const overrides of [{status:'unknown'},{status:'closed'},{discipline:'ferrata'},{topologyProof:null},{slug:undefined}]){
  const found=f([there,{...back,...overrides}]);
  assert.equal(found.entries.length,0);
  assert.equal(found.rejectedInputs,1);
 }
});
test('a documented, undisputed start is required and cannot be inferred by proximity',()=>{
 assert.equal(f([there,back],[]).entries.length,0);
 assert.equal(f([there,back],[{...start,xy:[7.000001,45]}]).entries.length,0);
 assert.equal(f([there,back],[start,{...start,label:'Altra partenza'}]).entries.length,0);
});
test('duplicate route identities and impossible snapshot metadata fail closed',()=>{
 assert.throws(()=>f([there,there]),/Duplicate route/);
 assert.throws(()=>generateProposedLoops({routes:[there,back]}),/snapshot/);
});

test('editorial title uses only documented places attached to the exact turn node',()=>{
 const make=(waypoints,routes=[{...there,originalTitle:'Tratta CAI A'},{...back,originalTitle:'Tratta CAI B'}])=>
  generateProposedLoops({version:1,snapshot:'synthetic-fixture',routes,trailheads:[start],waypoints}).entries;
 const turn={nodeId:'3',xy:C.xy,kind:'documented-junction',label:'Borgo del test',source:'https://example.org/borgo'};
 const [named]=make([turn]);
 assert.equal(named.title,'Anello da Partenza di prova passando per Borgo del test');
 assert.equal(named.via.source,turn.source);
 const [fallback]=make([{...turn,xy:[7.032001,45]}]);
 assert.equal(fallback.title,'Anello da Partenza di prova');
 assert.equal(fallback.via,undefined);
 assert.equal(make([turn,{...turn,label:'Luogo in conflitto'}])[0].via,undefined);
 assert.deepEqual(make([turn],[{...there,originalTitle:named.title},back]),[]);
});

test('Monte Ferru candidate keeps every OSM point, documented direction and separate status',()=>{
 const candidate=JSON.parse(readFixture(new URL('../data/escursioni/anelli-proposti/anello-baccu-e-praidas-monte-ferru.v1.json',import.meta.url),'utf8'));
 assert.equal(candidate.slug,'anello-baccu-e-praidas-monte-ferru');
 assert.equal(candidate.title,'Anello da Baccu ’e Praidas per Monte Ferru e Coccorrocci');
 assert.equal(candidate.distanceM,25592);
 const {coordinates}=candidate.geometry,{nodeIds}=candidate;
 assert.equal(coordinates.length,1390);
 assert.equal(nodeIds.length,1390);
 assert.equal(nodeIds[0],'609794938');
 assert.equal(nodeIds[1215],'1495831291');
 assert.equal(nodeIds.at(-1),nodeIds[0]);
 assert.deepEqual(coordinates.at(-1),coordinates[0]);
 assert.equal(new Set(nodeIds.slice(0,-1)).size,1389);
 assert.deepEqual(candidate.legs.map(l=>[l.relationId,l.osmVersion,l.code,l.orientation]),[
  ['17626081',7,'C-103','source-forward'],['15887556',5,'C-101','source-reverse'],
 ]);
 assert.equal(candidate.status,'draft');
 assert.equal(candidate.publication,false);
 assert.equal(candidate.isOfficialCai,false);
 assert.equal(candidate.passability,'not-verified');
 assert.equal(candidate.documentedVariant.forestaSGeometryReused,false);
 assert.equal(candidate.documentedVariant.forestaSTextReused,false);
});
