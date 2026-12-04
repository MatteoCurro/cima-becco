import test from 'node:test';
import assert from 'node:assert/strict';
import { bounds, compose } from '../scripts/audit_home_territories_v2.mjs';

const mk=(id,kind,point,more={})=>({id,kind,point,name:id,href:'/'+id+'/',tier:'G1',...more});
const triangle=()=>[mk('rock','crag',[11,46]),mk('hut','refuge',[11.03,46.006]),mk('lake','lake',[11.02,46.025])];
test('determinism, minimum, stable anchor identity, absent photography unpenalized',()=>{
  const base=triangle();
  const a=compose(base);
  assert.equal(compose(base.slice(0,2)).length,0);
  assert.equal(a.length,1);
  assert.deepEqual(compose(base.toReversed()),a);
  assert.deepEqual(compose(base.map(e=>({...e,photo:{url:'not counted'}}))),a);
});
test('all route vertices contribute; wide or invalid routes never supply the minimum',()=>{
  const base=triangle().slice(0,2);
  const local=mk('trail','route',[11.019,46.010],{countsAsRoute:true,geometry:[[11.019,46.010],[11.03,46.014],[11.04,46.010]]});
  const good=compose([...base,local])[0];
  assert(good.bbox[2]>=11.04);
  const rejected={};
  assert.equal(compose([...base,{...local,geometry:[[11.019,46.010],[11.5,46],[11.020,46.011]]}],rejected).length,0);
  assert.equal(rejected.rejected.geometry_over_15_km,1);
  assert.equal(compose([...base,{...local,geometry:[[11.02,46],null,[11.019,46.01]]}]).length,0);
});
test('optional gym and CAI may only join inside the core convex hull',()=>{
  const base=triangle(), a=compose(base)[0];
  const b=compose([...base,mk('gym-inner','gym',[11.018,46.01]),mk('cai-out','cai',[11.03,46.023])])[0];
  assert.equal(a.id,b.id);
  assert.deepEqual(a.bbox,b.bbox);
  assert.equal(a.diameterKm,b.diameterKm);
  assert(b.entities.some(x=>x.id==='gym-inner'));
  assert(!b.entities.some(x=>x.id==='cai-out'));
  assert.equal(compose(base.slice(0,2).concat(mk('gym-inner','gym',[11.018,46.01]))).length,0);
});
test('a crag site and its descendants cannot fill the minimum by themselves',()=>{
  const tree=[mk('site','crag',[11,46],{groupId:'site'}),mk('sector','crag',[11.002,46.001],{groupId:'site'}),mk('line','crag',[11.002,46.001],{groupId:'site'})];
  assert.equal(compose(tree).length,0);
  assert.equal(compose(tree.concat(triangle().slice(1)))[0].entities.length,3);
});
test('scene never exceeds fifteen km; 12+ requires explicit evidence and no expansion merely for quantity',()=>{
  const e=[mk('west','refuge',[11,46]),mk('middle','summit',[11.08,46]),mk('east','crag',[11.17,46])];
  assert(bounds(e.map(x=>x.point)).diameterKm>12);
  assert.equal(compose(e).length,0);
  e[0].relatedIds=['east'];
  const [exp]=compose(e);assert.equal(exp.extensionReason,'documented_link');assert(exp.diameterKm<=15);
  assert.equal(compose([...triangle(),mk('far','refuge',[11.15,46])]).some(t=>t.anchorId==='rock'&&t.entities.some(x=>x.id==='far')),false);
});
test('up to 8, usual range capped by composition, one gym/CAI each',()=>{
  const group=[...triangle(),...Array.from({length:12},(_,i)=>mk('t'+i,'refuge',[11.011+i/10000,46.009]))];
  const [s]=compose([...group,mk('g','gym',[11.017,46.010]),mk('h','gym',[11.017,46.010])]);
  assert(s.entities.length<=8);
  assert.equal(s.entities.filter(e=>e.kind==='gym').length,1);
});
test('near-identical compositions do not multiply under alternate anchors',()=>{
  const a=triangle().concat(mk('high','summit',[11.015,46.028]),mk('town','town',[11.012,46.015]));
  const audit={};
  assert.equal(compose(a,audit).length,1);
  assert.equal(audit.rejected.duplicate_exact_members,4);
});

test('a region is never borrowed from other members to label the anchor',()=>{
  const base=triangle().map((e,i)=>i===1?{...e,region:'explicit-source-region'}:e);
  const byId=new Map(base.map(e=>[e.id,e]));
  for(const s of compose(base)){
    assert.equal(s.region,byId.get(s.anchorId).region??null);
    assert.equal(s.regionBasis,s.region?'anchor_source':null);
  }
});
