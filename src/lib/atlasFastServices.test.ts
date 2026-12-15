import {describe,it,expect} from 'vitest';
import {applyFastServices} from './atlasFastServices';
import {hutServiceFacts} from './hutEditorial';
import type {AlpinePlace} from './alpinePlaces';
const base={name:'Rifugio fixture',slug:'fixture',kind:'rifugio',lat:46,lng:12,osmUrl:'https://www.openstreetmap.org/way/1',facts:{wifi:{value:false,sourceId:'cai',method:'reported'},bedsTotal:{value:12,sourceId:'cai',method:'reported'}}} as AlpinePlace;
const keys=['wifi','cardPayments','meals','showers','hotWater','electricity','kitchen','pets','solarPower','hydropower','generatorPower'];
const fact=(value:boolean,label:string,sourceId='cimabecco:editorial')=>({value,label,sourceId,method:'reported'});
const patch=(facts:Record<string,unknown>)=>({schema:2,facts:{...Object.fromEntries(keys.map(k=>[k,null])),...facts}});
describe('independent approved service publication',()=>{
 it('changes only the approved service set and preserves unrelated source attribution and identity',()=>{
  const next=applyFastServices(base,patch({wifi:fact(true,'Wi-Fi')}));
  expect(hutServiceFacts(next).find(x=>x.key==='wifi')?.value).toBe(true);
  expect(next.facts?.wifi?.sourceId).toBe('cimabecco:editorial');
  expect(next.facts?.bedsTotal).toEqual(base.facts?.bedsTotal);
  expect(next.slug).toBe(base.slug);expect(next.lat).toBe(base.lat);
  expect(base.facts?.wifi?.value).toBe(false);
 });
 it('handles explicit false and null, without inferring unknown services',()=>{
  const next=applyFastServices(base,patch({showers:fact(false,'Docce','cai'),wifi:null}));
  expect(hutServiceFacts(next).find(x=>x.key==='showers')?.value).toBe(false);
  expect(hutServiceFacts(next).find(x=>x.key==='wifi')).toBeUndefined();
  expect(next.facts?.showers?.sourceId).toBe('cai');
 });
 it('a stale browser still gets the consolidated Wi-Fi and the new showers value',()=>{
  const next=applyFastServices(base,patch({wifi:fact(true,'Wi-Fi'),showers:fact(true,'Docce')}));
  expect(hutServiceFacts(next).find(x=>x.key==='wifi')?.value).toBe(true);
  expect(hutServiceFacts(next).find(x=>x.key==='showers')?.value).toBe(true);
 });
 it('rejects malformed, unauthorized, incomplete or unsafe snapshots atomically',()=>{
  for(const raw of [null,{schema:2,facts:{wifi:fact(true,'Wi-Fi')}},patch({wifi:{value:'true',label:'Wi-Fi'}}),patch({elevationM:fact(true,'Quota'),wifi:fact(true,'Wi-Fi')}),patch(JSON.parse('{"__proto__":{"value":true,"label":"X"}}'))])
   expect(applyFastServices(base,raw)).toBe(base);
 });
});
