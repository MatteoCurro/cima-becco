import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateReport } from './discover_climbing_gyms_osm_v1.mjs';
const feature=(id,tags)=>({type:'node',id,lat:45,lon:11,tags});
test('OSM discovery stages actual named facility evidence and never ingests rocks, generic gyms or duplicates',()=>{
  const entries=[
    feature(1,{name:'Verified later',sport:'climbing;fitness',leisure:'sports_centre',indoor:'yes'}),
    feature(1,{name:'Verified later',sport:'climbing',leisure:'sports_centre'}),
    feature(2,{name:'Outdoor boulder',sport:'climbing',climbing:'boulder',leisure:'sports_centre'}),
    feature(3,{name:'Fitness',sport:'fitness',leisure:'fitness_centre'}),
    feature(4,{name:'Inactive',sport:'climbing',leisure:'sports_hall',disused:'yes'}),
    feature(5,{name:'Outdoors',sport:'climbing',leisure:'sports_centre',indoor:'no'}),
    feature(6,{sport:'climbing',indoor:'yes'}),
  ];
  const output=candidateReport({elements:entries});
  assert.deepEqual(output.counts,{read:7,duplicates:1,rejected:5,noPoint:0,candidates:1,published:0});
  assert.equal(output.candidates[0].source,'https://www.openstreetmap.org/node/1');
  assert.deepEqual(output,candidateReport({elements:entries}));
});
test('partial upstream data is rejected',()=>{
  assert.throws(()=>candidateReport({elements:[],remark:'runtime timeout'}),/incompleto/);
});
