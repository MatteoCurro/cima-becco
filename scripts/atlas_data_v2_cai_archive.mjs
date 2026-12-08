#!/usr/bin/env node
// Verified CAI build-only overlay source manifest, never promotes source IDs.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gunzipSync,gzipSync} from 'node:zlib';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const baseline='df837a2e1cdaed70b12a41ab2d608b5899569ddc';
const hash=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const read=p=>execFileSync('git',['cat-file','blob',baseline+':'+p],{maxBuffer:32*1024*1024});
const root='data/osm2cai/';
const cfg=JSON.parse(read(root+'public-release-v1.json'));
assert.equal(cfg.enabled,true);
const confirmedBytes=read(root+'confirmed-ids-v1.json');
assert.equal(hash(confirmedBytes),cfg.idsSha256);
const confirmed=new Set(JSON.parse(confirmedBytes));
const bulk=JSON.parse(read(root+'bulk-release-v1.json'));
assert.equal(bulk.enabled,true);
const manifest=JSON.parse(read('public/data/routes-manifest.json'));
const parts=[
 {file:'new-routes-v1.json'},
 {file:'new-routes-v2.json.gz',sha256:'16b8f616ce973f8eaf80927bcac564a23e56635f4213df56ac1d92d88574411a',count:111},
 ...bulk.batches.flatMap(b=>{assert(b.count>=400&&b.count<=1200);assert.equal(b.parts.reduce((n,p)=>n+p.count,0),b.count);return b.parts;})
];
const entries=[],seen=new Set();let routes=0,notInBase=0;
for(const part of parts){
  assert(/^new-routes-(v1\.json|v2\.json\.gz|bulk-\d{3}-part-\d{2}\.json\.gz)$/.test(part.file));
  const path=root+part.file,bytes=read(path);
  const sha256=hash(bytes);
  if(part.sha256)assert.equal(sha256,part.sha256);
  const arr=JSON.parse(part.file.endsWith('.gz')?gunzipSync(bytes,{maxOutputLength:12_000_000}):bytes);
  assert(Array.isArray(arr));if(part.count!==undefined)assert.equal(arr.length,part.count);
  for(const r of arr){
    const id=Number(/^osm-hiking-([1-9]\d*)$/.exec(r.slug)?.[1]);
    assert(confirmed.has(id)&&!seen.has(id)&&r.activity==='hike'&&r.sourceUrl==='https://www.openstreetmap.org/relation/'+id&&r.officialDescriptionUrl==='https://osm2cai.cai.it/api/v2/hiking-route-osm/'+id&&['T','E','EE'].includes(r.caiDifficulty)&&r.distanceM>=1000&&Array.isArray(r.coordinates)&&r.coordinates.length>=10&&r.coordinates.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&p[0]>=6.5&&p[0]<=18.6&&p[1]>=35.4&&p[1]<=47.2),'Invalid CAI overlay '+r.slug);
    seen.add(id);routes++;if(!manifest.lookup[r.slug])notInBase++;
  }
  const packed=gzipSync(bytes,{level:9});assert(gunzipSync(packed).equals(bytes));
  entries.push({source_path:path,source_blob_sha:blob(bytes),sha256,stored_sha256:hash(packed),bytes:bytes.length,stored_bytes:packed.length,storage_key:'atlas/source/sha256/'+sha256.slice(0,2)+'/'+sha256+'.gz',encoding:'gzip'});
}
const out=resolve('build/atlas-cai-archive');mkdirSync(out,{recursive:true});
const result={baseline,scope:'CAI verified build overlay, no promotion',files:entries.length,stored_bytes:entries.reduce((n,e)=>n+e.stored_bytes,0),routes,notInBase,entries};
writeFileSync(resolve(out,'archive-manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify({...result,entries:undefined}));
