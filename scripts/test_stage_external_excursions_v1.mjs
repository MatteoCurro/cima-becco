import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {stageExternalExcursions} from './stage_external_excursions_v1.mjs';
function setup(t){
 const root=mkdtempSync(join(tmpdir(),'memo-stage-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'routes-tiles'));const write=(k,x)=>writeFileSync(join(root,k),JSON.stringify(x));
 write('routes-manifest.json',{routeCount:1,lookup:{'osm-hiking-10':'it_45_11'},tiles:[{id:'it_45_11',bbox:[45,11,46,12],files:[],count:1}]});
 const route={slug:'memo-anpi-1',name:'Anello di prova',source:'curated',activity:'hike',licence:'MEMO – ANPI · CC BY 4.0',
  sourceUrl:'https://memo.anpi.it/percorsi/1/anello-prova/',caiDifficulty:'E',distanceM:2000,
  coordinates:Array.from({length:31},(_,i)=>[11.1+i*.001,45.1,150+i])};
 const release=join(root,'release.json');
 function pack(rows,bad=false){
  const n='external-excursions-v1-part-01.json.gz',b=gzipSync(JSON.stringify(rows));
  writeFileSync(join(root,n),b);write('release.json',{enabled:true,checkedAt:'2026-12-07',count:rows.length,parts:[{file:n,count:rows.length,sha256:bad?'oops':createHash('sha256').update(b).digest('hex')}]});
 }
 return {root,route,release,pack,read:n=>JSON.parse(readFileSync(join(root,n),'utf8'))};
}
test('MEMO stays separate from CAI, preserves old lookup and contributes a map shard',t=>{
 const {root,route,release,pack,read}=setup(t);assert.equal(stageExternalExcursions({root,release}),0);
 pack([route]);assert.equal(stageExternalExcursions({root,release}),1);
 assert.deepEqual(read('routes-manifest.json').lookup,{'osm-hiking-10':'it_45_11','memo-anpi-1':'it_45_11'});
 assert.equal(read('routes-tiles/it_45_11_850.json').routes[0].slug,'memo-anpi-1');
 assert.deepEqual(read('external-excursions-v1.json'),[{slug:'memo-anpi-1',name:'Anello di prova'}]);
 assert.throws(()=>stageExternalExcursions({root,release}),/non valida/);
});
test('Reject damaged packs, duplicate geometry, mislabeled source and non-hike data',t=>{
 const {root,route,release,pack}=setup(t);
 pack([route],true);assert.throws(()=>stageExternalExcursions({root,release}),/Checksum/);
 pack([route,{...route,slug:'memo-anpi-2',sourceUrl:'https://memo.anpi.it/percorsi/2/prova/'}]);
 assert.throws(()=>stageExternalExcursions({root,release}),/duplicata/);
 pack([{...route,activity:'ferrata'}]);assert.throws(()=>stageExternalExcursions({root,release}),/non valida/);
 pack([{...route,sourceUrl:'https://example.test/'}]);assert.throws(()=>stageExternalExcursions({root,release}),/non valida/);
});
