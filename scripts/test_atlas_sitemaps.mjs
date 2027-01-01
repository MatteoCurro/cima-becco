import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {buildAtlasSitemaps} from './build_atlas_sitemaps.mjs';
test('only final indexable canonical documents, paginated catalogue and sitemap shards',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-seo-')),site='https://www.example.org';
 try{
  const put=(p,opts={})=>{const f=join(dist,p,'index.html');mkdirSync(dirname(f),{recursive:true});writeFileSync(f,'<html><head><title>'+p+' &amp; test</title><link rel="canonical" href="'+(opts.canonical||site+'/'+(p?p+'/':''))+'">'+(opts.noindex?'<meta name="robots" content="noindex,follow">':'')+'</head><body><main>'+ (opts.body||'') +'</main></body></html>');};
  put('');put('rifugi/a',{body:'<a href="/cime/b/">Cima B</a>'});put('cime/b');put('cime/c');put('falesie/g1',{noindex:true});put('place/alias',{noindex:true,canonical:site+'/cime/b/'});
  const report=buildAtlasSitemaps({dist,site,candidates:['rifugi/a','cime/b','cime/c','falesie/g1','place/alias','cime/b'].map(p=>site+'/'+p+'/'),shardSize:1,directorySize:1});
  assert.equal(report.entityAndIndexUrls,4);assert.equal(report.excluded.noindex,2);assert.equal(report.excluded.duplicate,1);assert.equal(report.documentedLinkEdges,1);
  const index=readFileSync(join(dist,'sitemap-index.xml'),'utf8'),flat=readFileSync(join(dist,'sitemap.xml'),'utf8');
  assert.match(index,/<sitemapindex/);assert.match(index,/sitemap-cime-002.xml/);
  assert.match(flat,/\/cime\/b\/<\/loc>/);assert.doesNotMatch(flat,/falesie\/g1|place\/alias|lastmod/);
  assert.match(readFileSync(join(dist,'catalogo','rifugi','1','index.html'),'utf8'),/\/cime\/b\//);
  assert.match(readFileSync(join(dist,'catalogo','cime','1','index.html'),'utf8'),/\/catalogo\/cime\/2\//);
  put('comuni/a');put('comuni/b');put('comuni/c');put('comuni/noindex',{noindex:true});
  const towns=['a','b','c','noindex'].map(p=>site+'/comuni/'+p+'/');
  const territory=buildAtlasSitemaps({dist,site,candidates:towns,territorialEntries:towns.map(url=>({url,region:'Veneto',province:'Belluno'})),directorySize:2});
  assert.equal(territory.geographicRegions,1);assert.equal(territory.territorialEntities,3);
  assert.match(readFileSync(join(dist,'catalogo','regioni','veneto','1','index.html'),'utf8'),/Belluno/);
  assert.doesNotMatch(readFileSync(join(dist,'catalogo','regioni','veneto','2','index.html'),'utf8'),/comuni\/noindex/);
  put('bad',{canonical:site+'/elsewhere/'});assert.throws(()=>buildAtlasSitemaps({dist,site,candidates:[site+'/bad/']}),/Canonical mismatch/);
  assert.throws(()=>buildAtlasSitemaps({dist,site,candidates:[site+'/missing/']}),/missing HTML/);
 }finally{rmSync(dist,{recursive:true,force:true});}
});

import {atlasSearchPolicy,gymSearchEligible,caiSearchEligible,summitSearchEligible,c2cRouteSearchEligible,personSearchEligible,approvedPersonSearchEligible} from './seo_index_policy.mjs';
test('final search policy excludes network, promotes useful public dossiers, preserves every visible body and canonical',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-seo-policy-')),site='https://www.example.org/sub';
 try{
  const path=p=>join(dist,p,'index.html');
  const put=(p,{noindex=false,canonical=site+'/'+(p?p+'/':''),body=p}={})=>{
   mkdirSync(dirname(path(p)),{recursive:true});
   const html='<html><head><title>'+(p||'Home')+' | Cima Becco</title><link rel="canonical" href="'+canonical+'">'+(noindex?'<meta name="robots" content="noindex,follow">':'')+'</head><body><main>'+body+'</main></body></html>';
   writeFileSync(path(p),html);return html;
  };
  const pub=['','route/rete-1','route/anello-1','cime/g2','rifugi','rifugi/a'];
  const original=new Map(pub.map(p=>[p,put(p)]));
  for(const p of ['palestre','palestre/palestra','sezioni-cai','sezioni-cai/cai-a','sci-alpinismo','sci-alpinismo/sci-c2c-1','sci-alpinismo/duplicato-c2c-2','itinerari','route/revisione-1','cime/minima','falesie/g0','alpinisti','corsi']){
    original.set(p,put(p,{noindex:true}));
  }
  const gym={slug:'palestra',name:'Palestra',city:'Feltre',region:'Veneto',address:'Via Roma 1',description:'Palestra indoor con boulder',disciplines:['boulder'],sources:['https://example.net/gym']};
  const sourceId='cai:sezione:1234',sourceUrl='https://www.cai.it/anagrafica';
  const cai={slug:'cai-a',name:'A',organizationId:'org:cai:sezione:1234',sourceIds:{cai:{tipo:'sezione',codice:'1234'}},quality:{identityVerified:true,publishable:true},source:{provider:'cai',sourceId,url:sourceUrl},headOffice:{addressLines:['Via Roma 1','Feltre'],sourceId,sourceUrl},contacts:[{type:'telefono',value:'0439000123',sourceId,sourceUrl},{type:'email',value:'a@cai.it',sourceId,sourceUrl}]};
  const ski={id:'c2c:route:1',slug:'sci-c2c-1',kind:'ski_tour',name:'Monte — traversata',quality:{trackSourceVerified:true},source:{provider:'camptocamp'},geometryFacts:{distanceM:2000},reported:{ski_rating:'3.2'}};
  const policy=atlasSearchPolicy({gyms:[gym],cai:[cai],summits:[{slug:'minima',shortSummary:'Monte raggiunge una quota riportata di 3000 m s.l.m. Il punto geografico individua la cima e non rappresenta un itinerario di accesso.'}],c2cRoutes:[ski,{...ski,id:'c2c:route:2',slug:'duplicato-c2c-2'}],directoryRows:[{id:ski.id,path:'/sci-alpinismo/sci-c2c-1/'},{id:'r',kind:'documented',path:'/route/anello-1/'},{id:'h',kind:'documented',path:'/route/revisione-1/'}],mountaineers:12});
  const candidates=pub.filter(Boolean).map(p=>site+'/'+p+'/');
  const old=buildAtlasSitemaps({dist,site,candidates,directorySize:1});
  const catalogBefore=readFileSync(path('catalogo/sentieri/2'),'utf8');
  const r=buildAtlasSitemaps({dist,site,candidates,directorySize:1,searchPolicy:policy});
  const flat=readFileSync(join(dist,'sitemap.xml'),'utf8');
  for(const p of ['palestre/','palestre/palestra/','sezioni-cai/cai-a/','sci-alpinismo/sci-c2c-1/','route/anello-1/','alpinisti/','itinerari/'])assert(flat.includes(site+'/'+p+'</loc>'),p);
  for(const p of ['route/rete-1/','route/revisione-1/','sci-alpinismo/duplicato-c2c-2/','cime/minima/','falesie/g0/','corsi/','catalogo/sentieri/2/'])assert(!flat.includes(site+'/'+p+'</loc>'),p);
  assert.match(readFileSync(path('route/rete-1'),'utf8'),/noindex,follow/);
  assert.doesNotMatch(readFileSync(path('palestre/palestra'),'utf8'),/noindex/);
  assert.match(readFileSync(join(dist,'sitemap-index.xml'),'utf8'),/sitemap-sci-alpinismo-001.xml/);
  assert.match(readFileSync(join(dist,'sitemap-itinerari-001.xml'),'utf8'),/route\/anello-1/);
  assert.equal(r.searchPolicy.previousTotal,old.totalUrls);
  assert.equal(readFileSync(path('catalogo/sentieri/2'),'utf8').replace('<meta name="robots" content="noindex,follow">',''),catalogBefore);
  for(const [p,html] of original){
   const strip=s=>s.replace('<meta name="robots" content="noindex,follow">','');
   assert.equal(strip(readFileSync(path(p),'utf8')),strip(html),p);
  }
  assert(gymSearchEligible(gym));assert(!gymSearchEligible({...gym,address:''}));
  assert(caiSearchEligible(cai));assert(!caiSearchEligible({...cai,contacts:cai.contacts.slice(0,1)}));assert(!caiSearchEligible({...cai,quality:{...cai.quality,reviewRequired:true}}));
  assert(!summitSearchEligible({slug:'minima',shortSummary:'Solo coordinate'}));
  assert(c2cRouteSearchEligible(ski));assert(!c2cRouteSearchEligible({...ski,reported:{}}));
 }finally{rmSync(dist,{recursive:true,force:true});}
});

test('approved public mountaineer description promotes exact canonical person only',()=>{
 const dist=mkdtempSync(join(tmpdir(),'cb-seo-person-')),site='https://www.example.org';
 try{
  const relation={type:'born_in',target:{id:'municipality:12345678-0000-4000-8000-000000000001',name:'Paese',href:'/comuni/paese/'}};
  const person=(id,name,fields={})=>({id,name,wikidataUrl:'https://www.wikidata.org/wiki/'+id,roles:['guida alpina'],relations:[relation],...fields});
  const narrative=name=>name+' lavorò come guida alpina nelle Dolomiti e partecipò a diverse esplorazioni documentate nel gruppo montuoso, tra le valli e i rifugi storici del territorio.';
  const approved=person('Q1','Anna Rossi',{editorialDescription:narrative('Anna Rossi')});
  const legacy=person('Q2','Bruno Verdi',{bio:{text:narrative('Bruno Verdi'),author:'Autore',licence:'CC BY-SA 3.0',sourceUrl:'https://example.net/person'}});
  const raw=person('Q3','Carla Bianchi',{description:narrative('Carla Bianchi')});
  const draft=person('Q4','Dario Neri',{publication_state:'draft',editorialDescription:narrative('Dario Neri')});
  const wrongQid=person('Q5','Elena Viola',{wikidataUrl:'https://www.wikidata.org/wiki/Q555',editorialDescription:narrative('Elena Viola')});
  const placeholder=person('Q6','Franca Blu',{editorialDescription:narrative('Franca Blu')+' Biografia in aggiornamento.'});
  const noRelation=person('Q7','Gina Marrone',{relations:[],editorialDescription:narrative('Gina Marrone')});
  const wrongName=person('Q8','Irene Rosa',{editorialDescription:narrative('Altro soggetto')});
  const noRole=person('Q9','Luca Nero',{roles:['persona'],editorialDescription:narrative('Luca Nero')});
  const short=person('Q10','Maria Rossa',{editorialDescription:'Maria Rossa, guida.'});
  const pending=person('Q11','Nora Bianca',{quality:{gate:'G0',reviewRequired:true},editorialDescription:narrative('Nora Bianca')});
  const all=[approved,legacy,raw,draft,wrongQid,placeholder,noRelation,wrongName,noRole,short,pending];
  assert(approvedPersonSearchEligible(approved));assert(!approvedPersonSearchEligible(legacy));assert(personSearchEligible(legacy));
  for(const p of all.slice(2))assert(!personSearchEligible(p),p.name);
  const originals=new Map(),path=p=>'/alpinisti/'+p.name.toLowerCase().replaceAll(' ','-')+'-'+p.id.toLowerCase()+'/';
  const file=p=>join(dist,p.slice(1),'index.html');
  const put=(p,noindex)=>{const html='<html><head><title>Test</title><link rel="canonical" href="'+site+p+'">'+(noindex?'<meta name="robots" content="noindex,follow">':'')+'</head><body><main>Corpo invariato.</main></body></html>';mkdirSync(dirname(file(p)),{recursive:true});writeFileSync(file(p),html);originals.set(p,html);};
  put('/',false);for(const p of all)put(path(p),true);
  put('/alpinisti/wikidata-q1/',true);
  const policy=atlasSearchPolicy({people:all});
  assert.equal(policy.decisions.get(path(approved)).reason,'cms_approved_biography');
  assert.equal(policy.decisions.get(path(legacy)).reason,'documented_biography');
  const report=buildAtlasSitemaps({dist,site,candidates:[],searchPolicy:policy});
  const flat=readFileSync(join(dist,'sitemap.xml'),'utf8');
  for(const p of all.slice(0,2)){assert(flat.includes(site+path(p)+'</loc>'));assert.equal(readFileSync(file(path(p)),'utf8'),originals.get(path(p)).replace('<meta name="robots" content="noindex,follow">',''));}
  for(const p of all.slice(2)){assert(!flat.includes(site+path(p)+'</loc>'));assert.equal(readFileSync(file(path(p)),'utf8'),originals.get(path(p)));}
  assert(!flat.includes('/alpinisti/wikidata-q1/'));
  assert.equal(report.searchPolicy.reasons.cms_approved_biography,1);
  assert.equal(report.searchPolicy.reasons.documented_biography,1);
 }finally{rmSync(dist,{recursive:true,force:true});}
});
