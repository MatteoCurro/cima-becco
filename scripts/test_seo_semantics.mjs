import {test} from 'node:test';
import assert from 'node:assert/strict';
import {semanticPage,sourceLicense} from './seo_semantics.mjs';
import {geographicContext} from './seo_geographic_context.mjs';
import {climbingSearchSites,personSearchEligible} from './seo_index_policy.mjs';
import {personPermalink} from '../src/lib/personPermalink.mjs';
const site='https://www.cimabecco.it',base={site,title:'Prova · Cima Becco',description:'Dati pubblici'};
test('source-specific license and GPX, page + entity ids, local numeric facts',()=>{
 assert.equal(sourceLicense('MEMO – ANPI · CC BY 4.0'),'https://creativecommons.org/licenses/by/4.0/');
 const out=semanticPage({...base,path:'itinerari/prova/',jsonLd:{'@context':'https://schema.org','@type':'CreativeWork',name:'Prova'},seo:{kind:'typed_route',name:'Prova',label:'Escursione',distance:7000,gain:450,grade:'E',licence:'CC-BY-SA-3.0',gpxPath:'/data/atlas/c2c-route-gpx/c2c-1.gpx'}});
 assert.match(out.description,/7 km.*450 m.*grado E/);
 const [web,thing]=out.jsonLd['@graph'];assert.equal(web.mainEntity['@id'],thing['@id']);assert.equal(thing.encoding.contentUrl,site+'/data/atlas/c2c-route-gpx/c2c-1.gpx');assert.equal(thing.license,'https://creativecommons.org/licenses/by-sa/3.0/');
});
test('place specificity, DAIT office role, no false address or inherited coordinate',()=>{
 const town=semanticPage({...base,path:'comuni/a/',jsonLd:{'@type':'AdministrativeArea',name:'A'},seo:{kind:'municipality',name:'A',province:'Belluno',region:'Veneto',elevation:932,mayor:{name:'A B',source:'https://dait.interno.gov.it/documenti/sindaciincarica.csv',start:'2025-01-01'}}});
 assert(town.jsonLd['@graph'].some(n=>n['@type']==='GovernmentOrganization'&&n.member.roleName.includes('DAIT')));
 const out=semanticPage({...base,path:'borghi/a/',jsonLd:{'@type':'Place',name:'A'},seo:{kind:'settlement',name:'A',label:'Località',elevation:930,estimated:true,relatedCount:2}});
 assert.match(out.description,/930 m di quota stimata.*2 sentieri/);
 const rock=semanticPage({...base,path:'falesie/parete/vie/a/',jsonLd:{'@type':'WebPage',name:'A'},seo:{kind:'climbing',recordKind:'route',name:'A',site:'Parete',point:{lat:46,lng:12},grade:'6a',parentPath:'/falesie/parete/'}});
 const entity=rock.jsonLd['@graph'].find(n=>n['@type']==='Place');assert.equal(entity.geo,undefined);assert(entity.containedInPlace['@id'].includes('/falesie/parete/'));
});
test('bounded reciprocal geographic context; non-indexed, distant, same-kind are excluded',()=>{
 const points=[{path:'/borghi/a/',kind:'borghi',lat:46,lng:12},{path:'/rifugi/b/',kind:'rifugi',lat:46.01,lng:12},{path:'/route/v/',kind:'route_start',lat:46.02,lng:12},{path:'/route/raw/',kind:'route_start',lat:46,lng:12.01},{path:'/borghi/far/',kind:'borghi',lat:47,lng:12}];
 const d=geographicContext(points,new Set(points.filter(p=>!p.path.includes('raw')).map(p=>p.path)));
 assert(d.pairs.some(p=>p.from==='/borghi/a/'&&p.to==='/route/v/'&&p.kind==='nearby_route_start'));
 assert(d.pairs.every(p=>!p.from.includes('raw')&&!p.to.includes('raw')&&!p.from.includes('far')&&!p.to.includes('far')));
});
test('public parent and biographies only',()=>{
 const siteRecord={id:'s',name:'Parete',sourceOnly:false,sourceUrl:'https://example.org/s',point:{lat:46,lon:12,role:'source_reported_position'}};
 const route={id:'r',gradeReported:'6a'};
 assert.deepEqual(climbingSearchSites([siteRecord,route],{rows:[{kind:'site',id:'s',path:'/falesie/parete/'},{kind:'route',id:'r',siteId:'s'}]}),['/falesie/parete/']);
 assert.equal(personPermalink('René Test','Q123'),'/alpinisti/rene-test-q123/');
 assert(!personSearchEligible({id:'Q123',name:'René Test',roles:['alpinista']}));
});
test('CMS-only snippets prioritize published narrative and retain full crag schema description',()=>{
 const approvedDescription='Alla base della parete, la parte bassa è riparata dal vento. I settori centrali ospitano prevalentemente placche verticali, con alcune linee più inclinate verso il margine orientale.';
 for(const [kind,path] of [['hut','rifugi/prova/'],['settlement','borghi/prova/'],['municipality','comuni/prova/'],['cai','sezioni-cai/prova/'],['gym','palestre/prova/'],['climbing','falesie/prova/']]){
  const options={...base,path,jsonLd:{'@type':kind==='climbing'?'WebPage':'Place',name:'Prova'},seo:{kind,name:'Prova',recordKind:'site',address:'Via originale',elevation:2000,approvedDescription}};
  const out=semanticPage(options);
  assert.match(out.description,/riparata dal vento/);
  assert(out.description.length>=145&&out.description.length<=160);
  if(kind==='climbing')assert.equal(out.jsonLd['@graph'].find(n=>n['@type']==='Landform').description,approvedDescription);
  const old=semanticPage({...options,seo:{...options.seo,approvedDescription:null}});
  assert.doesNotMatch(old.description,/riparata dal vento/);
 }
});
