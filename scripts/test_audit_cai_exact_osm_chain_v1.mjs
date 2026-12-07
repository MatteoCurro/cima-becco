
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proveCaiOsmChain as prove} from './audit_cai_exact_osm_chain_v1.mjs';
const n=(id,x=id,y=0)=>({id,type:'node',lon:x,lat:y});
const w=(id,nodes)=>({id,type:'way',nodes});
const rel=(...refs)=>({id:42,type:'relation',tags:{type:'route',route:'hiking'},members:refs.map(ref=>({type:'way',ref,role:''}))});
const e=[n(1),n(2),n(3),n(4),n(9,2),w(1,[1,2]),w(2,[3,2]),w(3,[3,4]),w(4,[9,3]),w(5,[4,1])];
test('documented order and shared node IDs; reverses member when needed',()=>assert.deepEqual(prove([...e,rel(1,2,3)],42).nodeIds,[1,2,3,4]));
test('identical coordinates with distinct IDs never bridge parts',()=>assert.equal(prove([...e,rel(1,4,3)],42).reason,'unjoined-member'));
test('one continuous loop from relation members',()=>assert.equal(prove([...e,rel(1,2,3,5)],42).loop,true));
test('repeated or branched members are held',()=>{
  assert.equal(prove([...e,rel(1,2,2)],42).reason,'missing-or-repeated-way');
  assert.equal(prove([...e,rel(1,2,3,5,4)],42).ok,false);
});
test('unknown side itinerary role is not silently discarded',()=>{
  const r=rel(1,2,3);r.members[1].role='alternative';
  assert.equal(prove([...e,r],42).reason,'unhandled-member-role');
});
