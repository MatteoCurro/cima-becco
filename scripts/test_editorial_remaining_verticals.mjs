import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {runInNewContext} from 'node:vm';
import {semanticPage} from './seo_semantics.mjs';
const source=readFileSync(new URL('./build_seo.mjs',import.meta.url),'utf8');
const routeSource=readFileSync(new URL('./c2c_route_pages.mjs',import.meta.url),'utf8');
const site='https://www.cimabecco.it',pages=[],lookups=[];
const old='Vecchia descrizione geografica documentata. '.repeat(8);
const narrative='Nuovo testo specifico del territorio e caratteristiche documentate.\n\nSeconda parte & <rilievo>.';
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const make=(id,subtype)=>({id,slug:id,name:id,subtype,geo:{point:{lat:46,lng:12}},facts:{elevationM:{value:1500,method:'reported'},osmMappedWaterSurfaceKm2:{value:1}},media:[{kind:'photo',subjectVerified:true,reuseAllowed:true,sourceId:'wikidata:Q1:P18',url:'https://example.com/photo.jpg'}],sourceIds:{wikidata:'Q1',geonames:'1',osm:'way/1'},textSources:[{sourceId:'wikipedia:it:example',text:old}]});
const naturalLakes=[make('lago-esatto','lake'),make('lago-legacy','lake')],naturalPasses=[make('passo-esatto','saddle')];
const stage={slug:'tappa-1',title:'Tappa 1',from:'A',to:'B',number:1,sourceStageId:'P1',sourceUrl:'https://example.com/stage',gpxUrl:'https://example.com/track.gpx',editorial:{description:old,passages:['Passaggio documentato'],planning:'Pianificazione fonte'}};
const trekProjects=[{slug:'trek-esatto',title:'Trekking esatto',description:old,documentedStages:[stage],source:{url:'https://example.com/trek'}}];
const expected=new Set(['lake:lago-esatto','pass:passo-esatto','trekking:trekking:trek-esatto','trekking:trekking:trek-esatto:tappa-1','itinerary:c2c:route:1','ski_tour:c2c:route:2','alpine_route:c2c:route:3']);
const editorialDescription=(kind,id)=>{lookups.push(kind+':'+id);return expected.has(kind+':'+id)?narrative:null;};
const context={naturalLakes,naturalPasses,trekProjects,atlasReleaseDelta:{editorialDescription},SITE:site,escape,metres:x=>x+' m',sourceIdentityAliases:()=>[],catalogTerritory:()=>null,breadcrumbLd:()=>({'@type':'BreadcrumbList'}),crumbs:()=>'',appLink:x=>site+'/'+x,routeIndex:new Map(),trailName:x=>x.name,SEO_ARROW:'',page:page=>pages.push({...page,...semanticPage({...page,site})})};
const slice=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert(start>=0&&end>start);return source.slice(start,end);};
runInNewContext(slice('for (const e of naturalPasses)', '// G1 has a source-verified identity'),context);
runInNewContext(slice('function trekStageMinutes(minutes)', '// G0 Cortina are source-document URLs only'),context);
const dist=mkdtempSync(join(tmpdir(),'editorial-routes-'));
try{
 const body=routeSource.slice(routeSource.indexOf('const labels='),routeSource.length).replaceAll('export function ','function ');
 const sections={itinerary:'itinerari',ski_tour:'sci-alpinismo',alpine_route:'vie-alpinistiche'};
 const rows=Object.keys(sections).map((kind,i)=>({kind,id:'c2c:route:'+(i+1),slug:'route-'+(i+1),name:'Route '+(i+1),segments:[[[12,46,1000],[12.01,46.01,1100]]],geometryFacts:{distanceM:2000,elevationAvailable:true,gainM:100,lossM:0},reported:{hiking_rating:'T'},source:{url:'https://example.com/route',historyUrl:'https://example.com/history',license:'CC BY-SA 3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/'}}));
 runInNewContext('const esc=escape;const gpxPath=r=>"atlas/c2c-route-gpx/c2c-"+r.id.split(":").at(-1)+".gpx";'+body+'\nrenderC2cRoutePages({catalog:rows,dist,site:SITE,page,crumbs,editorialDescription})',{...context,rows,dist,mkdirSync,writeFileSync,join,dirname,reviewedModes:{},routeSections:sections,publicRouteRows:x=>x,validatePublicRoute:()=>{},activityRows:()=>({rows:[],held:0}),renderRouteDirectory:()=>{},editorialDescription,console});
 const approved=pages.filter(x=>expected.has(x.atlas?.kind+':'+x.atlas?.id));
 assert.equal(approved.length,7);
 for(const p of approved){
  assert(p.body.includes('Nuovo testo specifico'),p.path);
  assert.equal(p.body.split('Seconda parte &amp; &lt;rilievo&gt;').length,2,p.path);
  assert(!p.body.includes(old),p.path);
  assert(p.description.includes('Nuovo testo specifico')&&p.description.length<=160,p.path);
  assert(JSON.stringify(p.jsonLd).includes(JSON.stringify(narrative).slice(1,-1)),p.path);
  if(p.atlas.id.startsWith('c2c:'))assert(p.noindex&&p.body.includes('Scarica GPX originale convertito')&&JSON.stringify(p.jsonLd).includes('application/gpx+xml'),p.path);
 }
 assert(pages.find(x=>x.path==='laghi/lago-legacy/').body.includes(old));
 assert(pages.find(x=>x.path.endsWith('/tappa-1/')).body.includes('https://example.com/track.gpx'));
 assert(expected.size===lookups.filter(x=>expected.has(x)).length);
 console.log('7 exact approved static dossiers, original fallback, schema, meta, GPX and initial noindex verified');
}finally{rmSync(dist,{recursive:true,force:true});}
