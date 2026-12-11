import {describe,it,expect} from 'vitest';
import {applyFastServices} from './atlasFastServices';
import {hutServiceFacts} from './hutEditorial';
import type {AlpinePlace} from './alpinePlaces';
const base={name:'Rifugio fixture',slug:'fixture',kind:'rifugio',lat:46,lng:12,osmUrl:'https://www.openstreetmap.org/way/1',facts:{wifi:{value:false,sourceId:'cai',method:'reported'},bedsTotal:{value:12,sourceId:'cai',method:'reported'}}} as AlpinePlace;
const patch=(facts:unknown)=>({schema:1,facts});
describe('independent approved service publication',()=>{
 it('changes only the approved service and preserves source attribution and identity',()=>{
  const next=applyFastServices(base,patch({wifi:{value:true,label:'Wi-Fi'}}));
  expect(hutServiceFacts(next).find(x=>x.key==='wifi')?.value).toBe(true);
  expect(next.facts?.wifi?.sourceId).toBe('cimabecco:editorial');
  expect(next.facts?.bedsTotal).toEqual(base.facts?.bedsTotal);
  expect(next.slug).toBe(base.slug);expect(next.lat).toBe(base.lat);
  expect(base.facts?.wifi?.value).toBe(false);
 });
 it('handles explicit false and null, without inferring unknown services',()=>{
  const next=applyFastServices(base,patch({showers:{value:false,label:'Docce'},wifi:{value:null,label:'Wi-Fi'}}));
  expect(hutServiceFacts(next).find(x=>x.key==='showers')?.value).toBe(false);
  expect(hutServiceFacts(next).find(x=>x.key==='wifi')).toBeUndefined();
 });
 it('rejects malformed, unauthorized or unsafe fields atomically',()=>{
  for(const raw of [null,patch({wifi:{value:'true',label:'Wi-Fi'}}),patch({elevationM:{value:true,label:'Quota'},wifi:{value:true,label:'Wi-Fi'}}),patch(JSON.parse('{"__proto__":{"value":true,"label":"X"}}'))])
   expect(applyFastServices(base,raw)).toBe(base);
 });
});
