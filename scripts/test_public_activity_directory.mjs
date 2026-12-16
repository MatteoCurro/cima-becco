import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {activityRows,selectPublicMountaineers,renderRouteDirectory,renderMountaineerDirectory} from './public_activity_directory.mjs';
test('only rendered canonical dossiers and documented complete legacy excursions enter itineraries',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-directory-'));
 try{
 const shape=[[11,46],[11.01,46.01],[11.02,46.02]];
 const legacy={slug:'memo-anpi-1',source:'curated',activity:'hike',licence:'MEMO – ANPI · CC BY 4.0',name:'Escursione documentata',distanceM:2000,coordinates:shape};
 const c2c={kind:'itinerary',slug:'test-c2c-1',name:'Anello documentato',geometryFacts:{distanceM:3500,gainM:200,elevationAvailable:true},reported:{hiking_rating:'T2'},segments:[[[10,45],[10.01,45.01]]]};
 for(const p of ['itinerari/test-c2c-1','route/memo-anpi-1','route/osm-hiking-1','itinerari/mtb-c2c-2','route/memo-anpi-2']){
  const d=join(dist,p);mkdirSync(d,{recursive:true});writeFileSync(join(d,'index.html'),'ok');
 }
 const {rows,held}=activityRows('itinerary',[c2c,{...c2c,slug:'mtb-c2c-2',name:'Giro in mountainbike'},{...c2c,slug:'not-rendered',name:'Non pubblicato'}],[legacy,{...legacy,slug:'osm-hiking-1',name:'tratto di rete'},{...legacy,slug:'memo-anpi-2',name:'stessa geometria'}],dist);
 assert.equal(rows.length,2);assert.equal(held,1);
 assert(rows.some(x=>x.path==='/route/memo-anpi-1/'));
 assert(!rows.some(x=>x.path.includes('osm-hiking')));
 const pages=[];renderRouteDirectory({kind:'itinerary',rows,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>''});
 assert.match(pages[0].body,/data-cb-query/);assert.match(pages[0].body,/route\/memo-anpi-1\//);
 assert.equal(pages[0].path,'itinerari/');
 }finally{rmSync(dist,{recursive:true,force:true});}
});
test('mountaineer directory limits to documented mountain roles and deduplicates QID',()=>{
 const base={id:'person:Q1',qid:'Q1',name:'Persona Test',quality:{gate:'G1'},editorialStatus:'linked',roles:[{label:'alpinista'}]};
 const candidates=[base,base,{...base,id:'person:Q2',qid:'Q2',roles:[{label:'sciatore alpino'}]},{...base,id:'person:Q3',qid:'Q3',quality:{gate:'G0'}},{...base,id:'person:Q4',qid:'Q4',editorialStatus:'draft'}];
 const rows=selectPublicMountaineers(candidates);assert.equal(rows.length,1);
 const pages=[];assert.equal(renderMountaineerDirectory({people:candidates,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>''}),1);
 assert.equal(pages[0].path,'alpinisti/');assert.match(pages[0].body,/wikidata-q1/);
});
