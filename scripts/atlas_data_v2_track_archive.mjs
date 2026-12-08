#!/usr/bin/env node
// Immutable, lossless geometry-source archive. No DB writes, credentials or uploads.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const hash=b=>createHash('sha256').update(b).digest('hex');
const blob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
function encode(bytes){
  const packed=gzipSync(bytes,{level:9});
  assert(gunzipSync(packed).equals(bytes),'Lossless archive verification failed');
  const sha256=hash(bytes);
  return {packed,sha256,stored_sha256:hash(packed),storage_key:'atlas/source/sha256/'+sha256.slice(0,2)+'/'+sha256+'.gz'};
}
const fixture=Buffer.from('<?xml version="1.0"?><gpx><trk><trkseg><trkpt lat="46.123456789" lon="11.123456789"><ele>1234.125</ele></trkpt></trkseg><trkseg/></trk></gpx>\r\n');
assert.equal(encode(fixture).storage_key,encode(fixture).storage_key);
assert(gunzipSync(encode(fixture).packed).equals(fixture));
if(process.argv.includes('--self-test')){console.log('Byte-exact archive self-test OK');process.exit(0);}
const baseline=process.argv[2];
if(!/^[a-f0-9]{40}$/.test(baseline??''))throw Error('Provide immutable source commit SHA');
const out=resolve(root,process.argv[3]??'build/atlas-track-archive');
const rel=relative(root,out);
if(!rel.startsWith('build/')||rel.includes('..'))throw Error('Archive output must stay under build/');
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:128*1024*1024});
const source=path=>git('cat-file','blob',baseline+':'+path);
const manifestPath='public/data/routes-manifest.json';
const manifest=JSON.parse(source(manifestPath));
const routes=['public/data/routes.json',...manifest.tiles.flatMap(t=>t.files??[]).map(x=>{
  if(!/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(x))throw Error('Unexpected route shard '+x);
  return 'public/data/'+x;
})];
const tracked=git('ls-tree','-r','--name-only','-z',baseline,'--','public/data','public/gpx').toString('utf8').split('\0').filter(Boolean);
const originals=tracked.filter(p=>/\.(gpx|fit|kml|tcx)(\.gz)?$/i.test(p));
// Additional source JSON only when explicitly identified and verified by its adapter.
const extra=process.argv.slice(4);
for(const p of extra)if(!tracked.includes(p)||!/^public\/data\/[\w./-]+\.json$/.test(p)||p.split('/').includes('..'))throw Error('Invalid additional source '+p);
const files=[...new Set([manifestPath,...routes,...originals,...extra])].sort();
const objects=new Map(),entries=[];
for(const path of files){
  const bytes=source(path);
  const a=encode(bytes);
  const destination=resolve(out,'objects',a.storage_key);
  mkdirSync(resolve(destination,'..'),{recursive:true});
  if(existsSync(destination)){assert(readFileSync(destination).equals(a.packed),'Content-addressed archive collision');}
  else writeFileSync(destination,a.packed,{flag:'wx'});
  assert.equal(hash(gunzipSync(readFileSync(destination))),a.sha256);
  const meta={storage_key:a.storage_key,sha256:a.sha256,stored_sha256:a.stored_sha256,bytes:bytes.length,stored_bytes:a.packed.length,encoding:'gzip'};
  objects.set(a.storage_key,meta);
  entries.push({source_path:path,source_blob_sha:blob(bytes),...meta});
}
const report={baseline,scope:'public route source shards and explicitly identified original track files; not live deployment or private GPX',storage_state:'local_verified_not_uploaded',files:entries.length,unique_objects:objects.size,source_bytes:entries.reduce((n,x)=>n+x.bytes,0),stored_bytes:[...objects.values()].reduce((n,x)=>n+x.stored_bytes,0),entries};
mkdirSync(out,{recursive:true});
writeFileSync(resolve(out,'archive-manifest.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,entries:undefined}));
