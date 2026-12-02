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
