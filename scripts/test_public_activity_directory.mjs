import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {renderC2cRoutePages,routeGpx} from './c2c_route_pages.mjs';
import {routeSlug} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {reviewedOsmItinerary,osmFerrataRows,activityRows,selectPublicMountaineers,renderRouteDirectory,renderMountaineerDirectory} from './public_activity_directory.mjs';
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
 const town={kind:'municipality',id:'municipality:verified-town',slug:'paese-prova',name:'Paese Prova'};
 const birth={type:'born_in',verified:true,sourceId:'wikidata:Q1:P19',target:{id:town.id,slug:town.slug,name:town.name,kind:town.kind}};
 const base={id:'person:Q1',qid:'Q1',name:'Persona Test',quality:{gate:'G1'},editorialStatus:'linked',roles:[{label:'alpinista'}],biography:'Test source',textSources:[{text:'Test source',author:'Autore',licence:'CC BY-SA 4.0',sourceUrl:'https://example.test/article'}],
 relations:[birth,{...birth,target:{...birth.target,id:'municipality:wrong'},sourceId:'wikidata:Q1:P19'},
 {...birth,type:'participant_in',target:{id:'event:draft',kind:'first_ascent',name:'Ascesa non pubblicata'}}]};
 const candidates=[base,base,{...base,id:'person:Q2',qid:'Q2',roles:[{label:'sciatore alpino'}]},{...base,id:'person:Q3',qid:'Q3',quality:{gate:'G0'}},{...base,id:'person:Q4',qid:'Q4',editorialStatus:'draft'}];
 const rows=selectPublicMountaineers(candidates);assert.equal(rows.length,1);
 const pages=[];assert.equal(renderMountaineerDirectory({people:candidates,municipalities:[town],site:'https://example.test',page:p=>pages.push(p),crumbs:()=>'',dist}),1);
 assert.equal(pages[0].path,'alpinisti/');assert.notEqual(pages[0].staticOnly,true);assert.match(pages[0].body,/wikidata-q1/);
 const p=JSON.parse(readFileSync(join(dist,'data/atlas/activity-alpinisti-v1.json'),'utf8')).rows[0];
 assert.equal(p.id,'Q1');assert.equal(p.bio.author,'Autore');assert.equal(p.private_note,undefined);
 assert.deepEqual(p.relations,[{type:'born_in',target:{id:town.id,name:town.name,href:'/comuni/paese-prova/'}}]);
 assert.equal(p.places.length,1,'legacy name list is retained for compatibility');
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('single dossier projection uses the same canonical URLs, facts and GPX, even if the directory deduplicates geometry',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-dossiers-'));
 try{
 const shape=Array.from({length:8},(_,i)=>[11+i*.001,46+i*.001,null]);
 const row=id=>{
  const atlasId='c2c:route:'+id,name='Percorso '+id,kind='itinerary';
  return {id:atlasId,name,kind,slug:routeSlug(kind,atlasId,name),activities:['hiking'],segments:[shape],geometryFacts:{pointCount:8,segmentCount:1,elevationAvailable:false,distanceM:1200,gainM:null,lossM:null,maxGapM:0,maxStepM:150},
   source:{provider:'camptocamp',url:'https://www.camptocamp.org/routes/'+id+'/it',historyUrl:'https://www.camptocamp.org/routes/history/'+id+'/it',license:'CC-BY-SA-3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/',sourceSha256:'a'.repeat(64),geometryPointer:'/geometry/geom_detail'},
   reported:{elevation_max:1800,hiking_rating:'T2'},quality:{gate:'G1',seoIndexable:false,trackSourceVerified:true}};
 };
 const rows=[row(1),row(2)],pages=[];
 renderC2cRoutePages({catalog:{schema:'cimabecco.c2c-verified-routes.v1',rows},dist,site:'https://example.test',crumbs:()=>'',page:p=>{pages.push(p);const dir=join(dist,p.path);mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'index.html'),p.body);}});
 const dossiers=JSON.parse(readFileSync(join(dist,'data/atlas/activity-dossiers-v1.json'),'utf8'));
 const index=JSON.parse(readFileSync(join(dist,'data/atlas/activity-itinerari-v1.json'),'utf8'));
 assert.equal(dossiers.rows.length,2);assert.equal(index.rows.length,1);
 for(const [i,p] of dossiers.rows.entries()){
  assert.equal(p.path,'/itinerari/'+rows[i].slug+'/');
  const page=pages.find(x=>'/'+x.path===p.path);assert.equal(page.noindex,true);assert.notEqual(page.staticOnly,true);assert.equal(page.atlas.id,rows[i].id);
  assert.equal(p.loss,null);assert.equal(p.gain,null);assert.deepEqual(p.technical,[{label:'Scala escursionistica',value:'T2'}]);
  assert(!('segments' in p));assert(!('sourceSha256' in p));assert.equal(readFileSync(join(dist,p.gpxPath),'utf8'),routeGpx(rows[i]));
  assert.match(page.body,/Scarica GPX originale convertito/);
 }
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('macro 3 only promotes an explicitly approved OSM itinerary with the original geometry and source identity',()=>{
 const r={slug:'osm-hiking-999',activity:'hike',source:'curated',country:'Italy',licence:'ODbL 1.0 · © OpenStreetMap contributors',sourceUrl:'https://www.openstreetmap.org/relation/999',coordinates:[[11.1,46.1,0],[11.2,46.2,0]]};
 const approval={slug:r.slug,pointCount:r.coordinates.length,xySha256:createHash('sha256').update(JSON.stringify([r.coordinates.map(p=>p.slice(0,2))])).digest('hex'),mode:'traversata'};
 assert.equal(reviewedOsmItinerary(r,[approval]),approval);
 assert.equal(reviewedOsmItinerary({...r,coordinates:[[11.1,46.1,0],[11.3,46.3,0]]},[approval]),null);
 assert.equal(reviewedOsmItinerary({...r,sourceUrl:'https://www.openstreetmap.org/relation/998'},[approval]),null);
 assert.equal(reviewedOsmItinerary(r,[]),null);
 const component={...r,name:'Allacc. Anello Deiva - Pian d’Erro'};
 assert.equal(reviewedOsmItinerary(component,[{...approval,mode:'anello',sourceName:component.name}]),null);
});

test('approved source identities still match the original repository GPX geometry',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./route_catalog_cutover_v1.json',import.meta.url),'utf8'));
 assert(manifest.reviews.length >= 5);
 const files=new Map();
 for(const approval of manifest.reviews){
  if(!files.has(approval.sourceFile))files.set(approval.sourceFile,JSON.parse(readFileSync(new URL('../'+approval.sourceFile,import.meta.url),'utf8')));
  const source=files.get(approval.sourceFile);
  const r=source.routes.find(row=>row.slug===approval.slug);
  assert(r,approval.slug+' source missing');
  assert.equal(reviewedOsmItinerary(r)?.slug,approval.slug);
 }
});

test('named loop retains its source identity and reports an open geometry separately',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./route_catalog_cutover_v1.json',import.meta.url),'utf8'));
 const approval=manifest.reviews.find(x=>x.trackClosure==='open_or_unverified');assert(approval);
 const source=JSON.parse(readFileSync(new URL('../'+approval.sourceFile,import.meta.url),'utf8'));
 const route=source.routes.find(x=>x.slug===approval.slug);assert(route);
 const dist=mkdtempSync(join(tmpdir(),'cb-loop-'));
 try {
  const dir=join(dist,'route',route.slug);mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'index.html'),'ok');
  const result=activityRows('itinerary',[],[route],dist).rows;
  assert.equal(result.length,1);assert.equal(result[0].routeType,'loop');
  assert.equal(result[0].trackClosure,'open_or_unverified');assert.equal(result[0].path,'/route/'+route.slug+'/');
 } finally {rmSync(dist,{recursive:true,force:true});}
});

test('Camptocamp route type is shown only when the source document hash matches',()=>{
 const types=JSON.parse(readFileSync(new URL('./route_catalog_c2c_types_v1.json',import.meta.url),'utf8'));
 const source=types.records.find(x=>x.routeType==='out_and_back');assert(source);
 const id=source.id.split(':').at(-1);const dist=mkdtempSync(join(tmpdir(),'cb-c2c-type-'));
 try {
  const d=join(dist,'itinerari','test-route');mkdirSync(d,{recursive:true});writeFileSync(join(d,'index.html'),'ok');
  const row={id:source.id,kind:'itinerary',slug:'test-route',name:'Percorso',segments:[[[11,46],[11.01,46.01]]],source:{sourceSha256:source.sourceSha256}};
  assert.equal(activityRows('itinerary',[row],[],dist).rows[0].routeType,'out_and_back');
  assert.equal(activityRows('itinerary',[{...row,source:{sourceSha256:'changed'}}],[],dist).rows[0].routeType,undefined);
 } finally {rmSync(dist,{recursive:true,force:true});}
});

test('ferrata directory only projects a rendered original source with matching geometry',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-osm-ferrata-'));
 try {
  const r={slug:'osm-hiking-999',name:'Via ferrata prova',source:'curated',country:'Italy',licence:'ODbL 1.0 · © OpenStreetMap contributors',sourceUrl:'https://www.openstreetmap.org/relation/999',coordinates:[[11,46],[11.01,46.01]]};
  const approval={slug:r.slug,sourceName:r.name,pointCount:2,xySha256:createHash('sha256').update(JSON.stringify([r.coordinates])).digest('hex')};
  assert.equal(osmFerrataRows([r],dist,[approval]).length,0);
  mkdirSync(join(dist,'route',r.slug),{recursive:true});writeFileSync(join(dist,'route',r.slug,'index.html'),'ok');
  assert.deepEqual(osmFerrataRows([r,r],dist,[approval]),[{slug:r.slug,name:r.name,coordinate:[11,46]}]);
  assert.equal(osmFerrataRows([{...r,coordinates:[[11,46],[11.03,46.03]]}],dist,[approval]).length,0);
  assert.equal(osmFerrataRows([{...r,sourceUrl:'https://www.openstreetmap.org/relation/998'}],dist,[approval]).length,0);
  assert.equal(osmFerrataRows([{...r,name:'Sentiero di accesso'}],dist,[approval]).length,0);
 } finally {rmSync(dist,{recursive:true,force:true});}
});
