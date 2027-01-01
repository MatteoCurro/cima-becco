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
  const row={category:'village',name:'Gares',path,identity:{kind:'settlement',id:'osm:node:1385127392'}},items=new Map([[path,{photos:[cover]}]]),byPath=new Map([[path,row]]);
  assert.equal(projectLocationCovers(root,items,byPath),1);
  const result=readFileSync(file,'utf8');
  assert.match(result,/noindex,follow/);assert(result.includes('<h1>Gares</h1><figure'));
  assert(result.includes('"image":["'+origin+url+'"]'));
  assert.equal(JSON.parse(readFileSync(join(root,'data/atlas/editorial-location-covers-v1.json'))).covers[path].url,url);
  writeFileSync(file,html);row.previewImage='https://example.test/genuine.jpg';
  assert.equal(projectLocationCovers(root,items,byPath),0);assert.equal(readFileSync(file,'utf8'),html);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('exact summit cover uses same schema hero projection with central attribution lookup',()=>{
 const root=mkdtempSync(join(tmpdir(),'summit-cover-'));
 try{
  const path='/cime/fixture/',file=join(root,path.slice(1),'index.html');
  mkdirSync(join(root,'data/atlas'),{recursive:true});mkdirSync(join(root,path.slice(1)),{recursive:true});
  const graph={'@graph':[{'@type':'WebPage',mainEntity:{'@id':'peak'}},{'@id':'peak','@type':'Landform',name:'Peak'}]};
  const html='<head><link rel="canonical" href="'+origin+path+'"><meta name="robots" content="noindex,follow"><meta property="og:image" content="'+origin+'/og-image.png"><meta name="twitter:image" content="'+origin+'/og-image.png"><script type="application/ld+json">'+JSON.stringify(graph)+'</script></head><body><h1>Peak</h1></body>';
  writeFileSync(file,html);
  const sourceRow={id:'c2c:waypoint:11',slug:'fixture',quality:{gate:'G1',seoIndexable:false},sourceIds:{camptocamp:'11'},media:[]};
  const source={c2cEntities:[sourceRow],entities:[],releaseChannel:'GEONAMES_SUMMITS_G2',isPublished:true};
  const summitFile=join(root,'data/atlas/summits-v1.json');
  writeFileSync(summitFile,JSON.stringify(source));
  const exactCover={...cover,license:'CC-BY-SA-3.0',credit:{sourceUrl:'https://www.camptocamp.org/images/1/fr/'}};
  const row={category:'summit',name:'Peak',path,identity:{kind:'summit',id:'c2c:waypoint:11'}},items=new Map([[path,{photos:[exactCover]}]]),byPath=new Map([[path,row]]);
  assert.equal(projectLocationCovers(root,items,byPath),1);
  assert.match(readFileSync(file,'utf8'),/noindex,follow/);
  const found=JSON.parse(readFileSync(join(root,'data/atlas/editorial-location-covers-v1.json'))).covers[path];
  assert.equal(found.atlasId,'c2c:waypoint:11');assert.equal(found.url,url);
  const embedded=JSON.parse(readFileSync(summitFile,'utf8'));
  assert.deepEqual(embedded.c2cEntities,source.c2cEntities);assert.deepEqual(embedded.editorialCovers,{version:1,covers:{[path]:found}});
  const loader=readFileSync(new URL('../src/lib/worldPeaks.ts',import.meta.url),'utf8');
  assert.doesNotMatch(loader,/editorial-location-covers-v1\.json/);assert.match(loader,/summitEditorialCover\(peak,release\?\.editorialCovers\)/);
  assert.ok(readFileSync(file,'utf8').includes('"image":["'+origin+url+'"]'));
  writeFileSync(file,html);row.previewImage='https://example.test/native.jpg';
  assert.equal(projectLocationCovers(root,items,byPath),0);assert.equal(readFileSync(file,'utf8'),html);
  assert.deepEqual(JSON.parse(readFileSync(summitFile,'utf8')),source);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('refuge and bivouac exact missing-only covers project static hero and index metadata without replacing native images',()=>{
 const root=mkdtempSync(join(tmpdir(),'shelter-cover-'));
 try{
  mkdirSync(join(root,'data/atlas'),{recursive:true});
  const items=new Map(),byPath=new Map();const native='https://example.test/native.jpg';
  for(const [kind,path,hasNative] of [['refuge','/rifugi/a-osm-w-1/',false],['bivouac','/bivacchi/b-osm-n-2/',false],['refuge','/rifugi/c-osm-w-3/',true]]){
   mkdirSync(join(root,path.slice(1)),{recursive:true});
   const graph={'@graph':[{'@type':'WebPage',mainEntity:{'@id':'place'}},{'@id':'place','@type':'Place',name:'Shelter',...(hasNative?{image:[native]}:{})}]};
   const html='<head><link rel="canonical" href="'+origin+path+'"><meta property="og:image" content="'+(hasNative?native:origin+'/og-image.png')+'"><meta name="twitter:image" content="'+origin+'/og-image.png"><script type="application/ld+json">'+JSON.stringify(graph)+'</script></head><body><h1>Shelter</h1></body>';
   writeFileSync(join(root,path.slice(1),'index.html'),html);items.set(path,{photos:[{...cover,caption:'',credit:{sourceUrl:'https://commons.wikimedia.org/wiki/File:Foo.jpg'}}]});byPath.set(path,{category:kind,name:'Shelter',path,identity:{kind,id:'fixture'},...(hasNative?{previewImage:native}:{})});
  }
  assert.equal(projectLocationCovers(root,items,byPath),2);
  const out=JSON.parse(readFileSync(join(root,'data/atlas/editorial-location-covers-v1.json'))).covers;
  assert.equal(Object.keys(out).length,2);
  for(const [path,row] of byPath){const html=readFileSync(join(root,path.slice(1),'index.html'),'utf8');if(path.includes('/c-')){assert(!out[path]);assert(html.includes(native));assert.equal(row.previewImage,native);}else{assert.equal(out[path].url,url);assert(html.includes('"image":["'+origin+url+'"]'));assert.equal(row.previewImage,origin+url);}}
 }finally{rmSync(root,{recursive:true,force:true});}
});
