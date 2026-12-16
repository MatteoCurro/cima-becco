import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {activityRows,selectPublicMountaineers,renderRouteDirectory,renderMountaineerDirectory} from './public_activity_directory.mjs';
test('only rendered canonical dossiers and documented complete legacy excursions enter the shared index projection',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-directory-'));
 try{
 const shape=[[11,46],[11.01,46.01],[11.02,46.02]];
 const legacy={slug:'memo-anpi-1',source:'curated',activity:'hike',licence:'MEMO – ANPI · CC BY 4.0',name:'Escursione documentata',distanceM:2000,coordinates:shape};
 const c2c={id:'c2c:route:1',kind:'itinerary',slug:'test-c2c-1',name:'Anello documentato',geometryFacts:{distanceM:3500,gainM:200,elevationAvailable:true},reported:{hiking_rating:'T2'},segments:[[[10,45],[10.01,45.01]]]};
 for(const p of ['itinerari/test-c2c-1','route/memo-anpi-1','route/osm-hiking-1','itinerari/mtb-c2c-2','itinerari/mtb-c2c-3','route/memo-anpi-2','itinerari/multi']){
  const d=join(dist,p);mkdirSync(d,{recursive:true});writeFileSync(join(d,'index.html'),'ok');
 }
 const {rows,held}=activityRows('itinerary',[c2c,{...c2c,id:'c2c:route:2',slug:'mtb-c2c-2',name:'Giro in mountainbike'},{...c2c,id:'c2c:route:3',slug:'mtb-c2c-3',name:'Colma in Mountaibike'},{...c2c,id:'c2c:route:4',slug:'not-rendered',name:'Non pubblicato'},{...c2c,id:'c2c:route:5',slug:'multi',name:'Due segmenti',segments:[[[10,45],[10.01,45.01]],[[11,46],[11.01,46.01]]]}],[legacy,{...legacy,slug:'osm-hiking-1',name:'tratto di rete'},{...legacy,slug:'memo-anpi-2',name:'stessa geometria'}],dist);
 assert.equal(rows.length,3);assert.equal(held,2);
 assert(rows.some(x=>x.path==='/route/memo-anpi-1/'));
 assert(!rows.some(x=>x.path.includes('osm-hiking')));
 assert.equal(rows.find(x=>x.id==='c2c:route:5').preview,undefined,'never join segments in a thumbnail');
 const pages=[];renderRouteDirectory({kind:'itinerary',rows,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>'',dist});
 assert.notEqual(pages[0].staticOnly,true);assert.doesNotMatch(pages[0].body,/cb-directory-v1|cima-directory/);
 assert.match(pages[0].body,/route\/memo-anpi-1\//);
 assert.equal(pages[0].path,'itinerari/');
 const projection=JSON.parse(readFileSync(join(dist,'data/atlas/activity-itinerari-v1.json'),'utf8'));
 assert.equal(projection.kind,'itinerari');assert.equal(projection.rows.length,3);
 assert.equal(projection.rows.find(x=>x.id==='c2c:route:1').gpxPath,'data/atlas/c2c-route-gpx/c2c-1.gpx');
 }finally{rmSync(dist,{recursive:true,force:true});}
});
test('mountaineer projection keeps documented people and opens the same SPA, not private draft data',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-people-'));
 try{
 const base={id:'person:Q1',qid:'Q1',name:'Persona Test',quality:{gate:'G1'},editorialStatus:'linked',roles:[{label:'alpinista'}],biography:'Test source',textSources:[{text:'Test source',author:'Autore',licence:'CC BY-SA 4.0',sourceUrl:'https://example.test/article'}]};
 const candidates=[base,base,{...base,id:'person:Q2',qid:'Q2',roles:[{label:'sciatore alpino'}]},{...base,id:'person:Q3',qid:'Q3',quality:{gate:'G0'}},{...base,id:'person:Q4',qid:'Q4',editorialStatus:'draft'}];
 const rows=selectPublicMountaineers(candidates);assert.equal(rows.length,1);
 const pages=[];assert.equal(renderMountaineerDirectory({people:candidates,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>'',dist}),1);
 assert.equal(pages[0].path,'alpinisti/');assert.notEqual(pages[0].staticOnly,true);assert.match(pages[0].body,/wikidata-q1/);
 const p=JSON.parse(readFileSync(join(dist,'data/atlas/activity-alpinisti-v1.json'),'utf8')).rows[0];
 assert.equal(p.id,'Q1');assert.equal(p.bio.author,'Autore');assert.equal(p.private_note,undefined);
 }finally{rmSync(dist,{recursive:true,force:true});}
});
