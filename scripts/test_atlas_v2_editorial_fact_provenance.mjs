import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyRevisionFields,EDITORIAL_FACT_SOURCE} from '../src/lib/atlasV2Projection.mjs';
import {makeReleaseDelta,semanticSha256} from './atlas_v2_release_delta.mjs';
import {refugeFact,refugeServiceFacts} from '../src/lib/refugeEditorial.js';
import {mergeRefugesForSeo} from './merge_refuges_for_seo.mjs';

const atlasId='osm:way:199488151';
const id='cb-e743a999-26a7-5115-93b9-45dbc81f1617';
const values={pets:true,wifi:true,meals:true,showers:true,hotWater:true,electricity:true,cardPayments:true,outsideWater:true,waterAvailableReported:true,familyAccessibilityReported:true,mobileSignalQualityReported:'Buona',mountainBikeAccessibilityReported:true};
const original={id,kind:'refuge',name:'Rifugio Baita dei Cacciatori',slug:'rifugio-baita-dei-cacciatori',geo:{point:{lat:46.3,lng:11.9}},sourceIds:{osm:'way/199488151'},facts:{elevationM:{value:1700,sourceId:'osm:fixture'}}};
const legacy={...original,facts:{...original.facts,...Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]))}};
const specs=Object.keys(values).map(k=>({field_key:'fact:'+k,path:['facts',k,'value'],value_type:typeof values[k]==='boolean'?'boolean':'text',label:k}));
const fields=Object.fromEntries(Object.entries(values).map(([k,v])=>['fact:'+k,v]));
function verify(e){
 for(const [key,value] of Object.entries(values)){assert.equal(refugeFact(e,key),value,key);assert.equal(e.facts[key].sourceId,EDITORIAL_FACT_SOURCE);}
 assert.equal(refugeServiceFacts(e).length,9);
 assert.deepEqual(e.facts.elevationM,original.facts.elevationM);
}
test('all twelve approved CMS fields survive the frontend provenance gate',()=>{
 assert.equal(refugeServiceFacts(legacy).length,0);
 const projected=applyRevisionFields(original,specs,fields);
 verify(projected);
 assert.deepEqual(original.facts,{elevationM:{value:1700,sourceId:'osm:fixture'}});
});
test('editing a sourced value never misattributes it to the old provider; false remains visible',()=>{
 const before={...original,facts:{wifi:{value:true,sourceId:'cai:fixture',sourceUrl:'https://example.org',licence:'old',confidence:1,group:'services'}}};
 const after=applyRevisionFields(before,[specs.find(s=>s.field_key==='fact:wifi')],{'fact:wifi':false});
 assert.deepEqual(after.facts.wifi,{value:false,label:'wifi',group:'services',sourceId:EDITORIAL_FACT_SOURCE,method:'reported'});
 assert.equal(refugeFact(after,'wifi'),false);
});
test('active legacy release is upgraded at build without a new edit or database mutation',()=>{
 const dir=mkdtempSync(join(tmpdir(),'atlas-facts-'));
 try{
 const path='atlas/refuges-v1.json',other={...original,id:'osm:way:123',slug:'other-refuge-osm-w-123',sourceIds:{osm:'way/123'},facts:{wifi:{value:true}}};
 const before={schemaVersion:'1.1',releaseChannel:'OSM_CAI_REFUGES',entities:[original,other]};
 const after={...before,entities:[legacy,other]};
 const pack={schema:'cimabecco.atlas-private-shadow-delta.v1',baseline:'76b6fd8f1d468e1c94fd63352e5fc26799666edd',plan:{complete:true,published:false,requests:[{kind:'refuge',atlas_id:atlasId}]},files:[{path,data:after,base_sha256:semanticSha256(before)}]};
 mkdirSync(join(dir,'atlas'));writeFileSync(join(dir,path),JSON.stringify(before));
 const delta=makeReleaseDelta(pack);delta.applyDirect(dir);assert.equal(delta.finish(),1);
 const result=JSON.parse(readFileSync(join(dir,path),'utf8'));
 verify(result.entities[0]);assert.deepEqual(result.entities[1],other);
 const places=mergeRefugesForSeo([],result);verify(places.find(p=>p.id===id));
 assert.equal(refugeServiceFacts(legacy).length,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
