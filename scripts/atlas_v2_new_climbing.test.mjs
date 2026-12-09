import {test} from 'vitest';
import assert from 'node:assert/strict';
import {insertManualClimbing,projectClimbingRevision} from './atlas_v2_new_climbing.mjs';
import {parseCuratedClimbing} from '../src/lib/climbingCurated.ts';
import {buildClimbingPermalinks} from '../src/lib/climbingPermalinks.mjs';
const site={id:'cragguide:site:old',kind:'site',name:'Parete',parentId:null,sourceProvider:'cragguide',sourceUrl:'https://crag.guide/crags/1',sourceOnly:false,point:{lat:45,lon:11,method:'source',role:'site_reference'}};
const route={id:'cragguide:route:old',kind:'route',name:'Via',parentId:site.id,sourceProvider:'cragguide',sourceUrl:site.sourceUrl,sourceOnly:false};
const base={schema:'cimabecco.climbing-curated-public.v1',qualityGate:'G1',publicationEnabled:true,seoIndexable:false,individualSeoPagesEnabled:false,records:[site,route],counts:{site:1,route:1},heldForPrivateReviewCount:0};
const mk=(n,kind,name,parent,point)=>{const entity_id='12345678-0000-4000-8000-00000000000'+n,atlas_id='cimabecco:'+entity_id;return {entity_id,atlas_id,request_id:entity_id,publication_state:'draft',kind,payload:{id:atlas_id,kind:kind==='climbing_crag'?'site':kind==='climbing_sector'?'sector':'route',name,source:'manual',editorialEvidence:'Private evidence not in public catalog',...(parent?{parentId:parent}:{}),...(point?{point}:{})},external_fields:{},specs:[],queued_fields:{}};};
test('insert new crag and child route in reverse order without changing old paths or exposing evidence',()=>{
 const a=mk(1,'climbing_crag','Parete',null,{lat:45,lon:11}),b=mk(2,'climbing_sector','Sector',a.atlas_id),c=mk(3,'climbing_route','Via',b.atlas_id);
 const r=insertManualClimbing(base,[c,b,a]);const d=parseCuratedClimbing(r.catalog);
 assert.equal(d.records.length,5);assert.deepEqual(d.records.slice(0,2),base.records);
 assert(!JSON.stringify(d).includes('Private evidence'));
 assert.equal(buildClimbingPermalinks(d.records).byRecord.get(site.id).path,'/falesie/parete/');
 assert.equal(d.records.find(x=>x.id===b.atlas_id).point.role,'site_reference_not_sector');
 assert.throws(()=>insertManualClimbing(base,[b]),/Missing/);
 assert.throws(()=>insertManualClimbing(base,[mk(4,'climbing_crag','No point')]),/location/);
});
test('existing rename preserves path and changed fact has editorial provenance',()=>{
 const edited=projectClimbingRevision(route,[{field_key:'name',path:['name'],value_type:'text'},{field_key:'length',path:['lengthReportedM'],value_type:'number'}],{name:'Renamed',length:24});
 const d=parseCuratedClimbing({...base,records:[site,edited]});
 assert.equal(buildClimbingPermalinks(d.records).byRecord.get(route.id).path,'/falesie/parete/vie/via/');
 assert.equal(edited.factProvenance.lengthReportedM.sourceProvider,'cimabecco');
});
