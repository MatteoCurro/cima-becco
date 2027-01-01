import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectLocationCovers} from './atlas_v2_location_covers.mjs';
import {editorialSeedTag,readEditorialSeed,selectEditorialCover} from '../src/lib/atlasEditorialSeed.mjs';
const path='/borghi/osm-n-1385127392/',url='/media/atlas-editorial/'+'a'.repeat(64)+'.jpg',origin='https://www.cimabecco.it';
const cover={url,role:'cover',author:'Autore',license:'CC-BY-SA-4.0',caption:'Gares </script>',routes:[]};
test('photo-only exact seed is readable before fetch, safe and ignores unrelated or topo assets',()=>{
 const tag=editorialSeedTag(path,{description:null,photos:[cover]});
 assert(!tag.includes('Gares </script>'));
 const node={getAttribute:()=> 'application/json',textContent:tag.match(/>([^<]+)<\/script>/)[1]};
 assert.deepEqual(readEditorialSeed(node,path).photos,[cover]);
 assert.equal(readEditorialSeed(node,'/borghi/another/'),null);
 assert.equal(selectEditorialCover([{...cover,routes:[{}]}]),undefined);
 assert.equal(editorialSeedTag(path,{description:null,photos:[{...cover,role:'gallery'}]}),'');
});
test('existing static location receives missing hero and social/schema image; genuine photo remains unchanged',()=>{
 const root=mkdtempSync(join(tmpdir(),'cover-fixture-'));
 try{
  mkdirSync(join(root,'data/atlas'),{recursive:true});mkdirSync(join(root,path.slice(1)),{recursive:true});
  const file=join(root,path.slice(1),'index.html');
  const graph={'@graph':[{'@type':'WebPage',mainEntity:{'@id':'place'}},{'@id':'place','@type':'Place',name:'Gares'}]};
  const html='<head><link rel="canonical" href="'+origin+path+'"><meta name="robots" content="noindex,follow"><meta property="og:image" content="'+origin+'/og-image.png"><meta name="twitter:image" content="'+origin+'/og-image.png"><script type="application/ld+json">'+JSON.stringify(graph)+'</script></head><body><h1>Gares</h1></body>';
  writeFileSync(file,html);
  const row={category:'village',name:'Gares',path},items=new Map([[path,{photos:[cover]}]]),byPath=new Map([[path,row]]);
  assert.equal(projectLocationCovers(root,items,byPath),1);
  const result=readFileSync(file,'utf8');
  assert.match(result,/noindex,follow/);assert(result.includes('<h1>Gares</h1><figure'));
  assert(result.includes('"image":["'+origin+url+'"]'));
  assert.equal(JSON.parse(readFileSync(join(root,'data/atlas/editorial-location-covers-v1.json'))).covers[path].url,url);
  writeFileSync(file,html);row.previewImage='https://example.test/genuine.jpg';
  assert.equal(projectLocationCovers(root,items,byPath),0);assert.equal(readFileSync(file,'utf8'),html);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('only exact crag dossier gets missing static cover and same index lookup; sectors/native photos are untouched',()=>{
 const root=mkdtempSync(join(tmpdir(),'crag-cover-fixture-'));
 try{
  mkdirSync(join(root,'data/atlas'),{recursive:true});
  const paths=['/falesie/anduins/','/falesie/native/','/falesie/anduins/settore-a/'];
  const rows=paths.map((path,i)=>({category:'climbing',identity:{kind:i===2?'climbing_sector':'climbing_crag'},name:'Exact crag',path,...(i===1?{previewImage:'https://example.test/native.jpg'}:{})}));
  const htmlFor=path=>'<head><link rel="canonical" href="'+origin+path+'"><meta property="og:image" content="'+origin+'/og-image.png"><meta name="twitter:image" content="'+origin+'/og-image.png"><script type="application/ld+json">'+JSON.stringify({'@graph':[{'@type':'WebPage',mainEntity:{'@id':'place'}},{'@id':'place','@type':'Place',name:'Exact crag'}]})+'</script></head><body><h1>Exact crag</h1></body>';
  for(const path of paths){mkdirSync(join(root,path.slice(1)),{recursive:true});writeFileSync(join(root,path.slice(1),'index.html'),htmlFor(path));}
  assert.equal(projectLocationCovers(root,new Map(paths.map(path=>[path,{photos:[cover]}])),new Map(rows.map(row=>[row.path,row]))),1);
  const lookup=JSON.parse(readFileSync(join(root,'data/atlas/editorial-location-covers-v1.json'))).covers;
  assert.deepEqual(Object.keys(lookup),[paths[0]]);assert.equal(lookup[paths[0]].url,url);
  assert.match(readFileSync(join(root,paths[0].slice(1),'index.html'),'utf8'),/cima-seo-photo/);
  for(const path of paths.slice(1))assert.equal(readFileSync(join(root,path.slice(1),'index.html'),'utf8'),htmlFor(path));
 }finally{rmSync(root,{recursive:true,force:true});}
});
