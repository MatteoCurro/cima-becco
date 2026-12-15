import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {emptyRouteCatalog,projectC2cRoutes,routePublicPath,publicRouteRows,routeDataset} from '../supabase/functions/atlas-v2-private-queue-worker/route_catalog.mjs';
import {attachQueuedRequests,queueReleasePlan} from './atlas_v2_queue_projection.mjs';
import {routeGpx,renderC2cRoutePages,gpxPath} from './c2c_route_pages.mjs';
import {makeCentralCredits} from './build_source_credits.mjs';
import {editorialCatalogCategory,catalogIdentity} from '../src/lib/editorialCatalogRegistry.mjs';
import {makeReleaseDelta,semanticSha256} from './atlas_v2_release_delta.mjs';
const sha='a'.repeat(64),id='c2c:route:123',name='Monte & prova — Salita',kind='ski_tour',ref={'/geometry':{source_id:'fixture',content_sha256:sha,source_pointer:'/geometry/geom_detail',crs:'EPSG:3857'}};
const source={provider:'camptocamp',url:'https://www.camptocamp.org/routes/123/it',historyUrl:'https://www.camptocamp.org/routes/history/123/it',license:'CC-BY-SA-3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/',sourceSha256:sha,geometryPointer:'/geometry/geom_detail'};
const segments=[Array.from({length:4},(_,i)=>[12+i*.0001,46,1000+i]),Array.from({length:4},(_,i)=>[12.0004+i*.0001,46,null])];
const projection={schema:'cimabecco.c2c-route-projection.v1',id,kind,name,activities:['skitouring'],segments,geometryFacts:{pointCount:8,segmentCount:2,distanceM:50,gainM:null,lossM:null,elevationAvailable:false,maxGapM:8,maxStepM:8},source,quality:{publicationAllowed:false}};
const q={schema:'cimabecco.atlas-publication-request.v1',request_id:'12345678-0000-4000-8000-000000000001',entity_id:'12345678-0000-4000-8000-000000000002',revision_id:null,base_content_md5:'a'.repeat(32),queue_state:'ready_for_shadow',kind,atlas_id:id,path:'/sci-alpinismo/c2c-123/',publication_state:'draft',payload:{id,kind,name,source:'camptocamp',sourceUrl:'https://api.camptocamp.org/routes/123',facts:{activities:['skitouring'],ski_rating:'2.1',height_diff_up:1000,private_note:'do not export'}},external_fields:ref,queued_content:{},queued_fields:{},specs:[],editorial_snapshot:{track:null,photos:[],relations:[]},source_route_projection:projection};
test('typed routes use immutable approved requests, preserve segments and have no raw source leak',()=>{
 const batch=attachQueuedRequests([],q);assert.equal(batch.blocked.length,0);assert.equal(batch.drafts.length,1);
 const result=projectC2cRoutes(emptyRouteCatalog(),batch.drafts),r=publicRouteRows(result.catalog)[0],path=routePublicPath(kind,id,name);
 assert.equal(result.inserted[0].path,path);assert.equal(r.slug,'monte-prova-salita-c2c-123');assert.equal(r.reported.ski_rating,'2.1');assert.equal(r.reported.private_note,undefined);
 assert.equal(editorialCatalogCategory(path),'ski');assert.equal(catalogIdentity('ski',kind,id).id,id);
 assert.equal(queueReleasePlan(batch,[]).complete,true);
 const gpx=routeGpx(r);assert.equal(gpx.match(/<trkseg>/g).length,2);assert.equal(gpx.match(/<trkpt /g).length,8);assert.equal(gpx.match(/<ele>/g).length,4);assert(gpx.includes('Monte &amp; prova'));assert(gpx.includes(source.historyUrl));assert(!gpx.includes('<time>'));
 const pack={schema:'cimabecco.atlas-private-shadow-delta.v1',baseline:'76b6fd8f1d468e1c94fd63352e5fc26799666edd',plan:{complete:true,published:false},files:[{path:routeDataset,base_sha256:semanticSha256(emptyRouteCatalog()),data:result.catalog}]};
 const dir=mkdtempSync(join(tmpdir(),'c2c-route-test-'));
 try{
  const pages=[];assert.equal(renderC2cRoutePages({catalog:result.catalog,dist:dir,site:'https://example.test',page:p=>pages.push(p),crumbs:()=>''}),1);
  assert.equal(pages.length,2);assert.equal(pages[0].canonicalStatic,true);assert.equal(pages[0].noindex,true);assert(pages[0].body.includes('Scarica GPX'));assert.equal(readFileSync(join(dir,'data',gpxPath(r)),'utf8'),gpx);
  const c=makeCentralCredits([],[],{},'',[],[],[],[],[],[],[],null,[r]);assert.equal(c.textCredits[0].entityUrl,path);assert.equal(c.textCredits[0].sourceUrl,source.historyUrl);
  assert.throws(()=>makeReleaseDelta(pack).finish(),/Not all/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('rejects source, identity, geometry, unsafe revisions and historical path changes',()=>{
 for(const bad of [{...q,source_route_projection:{...projection,source:{...source,sourceSha256:'b'.repeat(64)}}},{...q,source_route_projection:{...projection,segments:[segments.flat()]}},{...q,source_route_projection:{...projection,kind:'alpine_route'}},{...q,historical_public_path:'/sci-alpinismo/changed/'},{...q,queued_fields:{name:'bad'}}]){
  assert.throws(()=>projectC2cRoutes(emptyRouteCatalog(),[bad]));
 }
});

test('itinerary projection reuses route catalog and rejects mixed activities',()=>{
 const hiking={...q,kind:'itinerary',path:'/itinerari/c2c-123/',payload:{...q.payload,kind:'itinerary',facts:{...q.payload.facts,activities:['hiking'],hiking_rating:'T3'}},source_route_projection:{...projection,kind:'itinerary',activities:['hiking']}};
 const r=projectC2cRoutes(emptyRouteCatalog(),[hiking]).catalog.rows[0];
 assert.equal(r.kind,'itinerary');assert.equal(editorialCatalogCategory(routePublicPath(r.kind,r.id,r.name)),'itinerary');
 assert.throws(()=>projectC2cRoutes(emptyRouteCatalog(),[{...hiking,source_route_projection:{...hiking.source_route_projection,activities:['hiking','via_ferrata']}}]));
});

test('original hiking pilot payload keeps reported facts and original source geometry without rewriting DB',()=>{
 const hiking={...q,kind:'itinerary',path:'/itinerari/c2c-123/',payload:{...q.payload,kind:'itinerary',source:undefined,activities:['hiking'],facts:{language:'it',geometry:{geometry_gate:'line_candidate'},reported:{hiking_rating:'T3',route_length:3210}}},source_route_projection:{...projection,kind:'itinerary',activities:['hiking']}};
 const r=projectC2cRoutes(emptyRouteCatalog(),[hiking]).catalog.rows[0];assert.equal(r.reported.hiking_rating,'T3');assert.equal(r.reported.route_length,3210);
 assert.throws(()=>projectC2cRoutes(emptyRouteCatalog(),[{...hiking,payload:{...hiking.payload,facts:{...hiking.payload.facts,language:'fr'}}}]));
});
