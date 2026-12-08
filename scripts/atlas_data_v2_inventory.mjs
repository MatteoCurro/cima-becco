#!/usr/bin/env node
// Shadow inventory and route seed. No network, DB writes, or public output.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');
const sha=(value,algorithm='sha256')=>createHash(algorithm).update(value).digest('hex');
const blob=bytes=>sha(Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]),'sha1');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const geometryKeys=['coordinates','geometry','segments','track','gpx','elevationProfile'];
function split(original,source_path,source_blob_sha,source_pointer){
  const payload={...original},external_fields={};
  for(const key of geometryKeys)if(Object.hasOwn(payload,key)){
    const value=payload[key];
    external_fields['/'+key]={source_path,source_blob_sha,source_pointer:source_pointer+'/'+key,field_sha256:sha(JSON.stringify(value)),point_count:key==='coordinates'&&Array.isArray(value)?value.length:null};
    delete payload[key];
  }
  return {payload,external_fields};
}
function restore(row,original){
  const payload={...row.payload};
  for(const [key,ref] of Object.entries(row.external_fields)){
    const value=original[key.slice(1)];
    assert.equal(sha(JSON.stringify(value)),ref.field_sha256,'Original geometry hash mismatch');
    payload[key.slice(1)]=value;
  }
  return payload;
}
function selfTest(){
  const original={slug:'osm-hiking-123',description:'Salita',coordinates:[[11.123456789,46.123456789,1250.25],[11.223456789,46.223456789,1270.75]],segments:[{coordinates:[[11.12,46.12],[11.13,46.13]]}],facts:{a:null,b:0,c:false},unknown:'preserved'};
  const row=split(original,'public/data/routes.json','a'.repeat(40),'/routes/0');
  assert(!Object.hasOwn(row.payload,'coordinates'));
  assert.deepEqual(restore(row,original),original);
  assert.throws(()=>restore(row,{...original,coordinates:[[0,0]]}));
  assert.equal(quote("a'b"),"'a''b'");
}
selfTest();
if(process.argv.includes('--self-test')){console.log('Route split/restore tests OK');process.exit(0);}
const baseline=process.argv[2];
if(!/^[a-f0-9]{40}$/.test(baseline??''))throw Error('Provide immutable source commit SHA');
const out=resolve(root,process.argv[3]??'build/atlas-data-v2');
const rel=relative(root,out);
if(!rel.startsWith('build/')||rel.includes('..'))throw Error('Output must remain under build/');
execFileSync('git',['diff','--exit-code',baseline,'--','public/data'],{cwd:root,stdio:'ignore'});
mkdirSync(out,{recursive:true});
const files=git('ls-files','-z','public/data').split('\0').filter(Boolean).sort();
const inventory=[];
for(const path of files){
  if(!/\.(json|gpx|fit|geojson|kml|gz|zip)$/i.test(path))continue;
  const bytes=readFileSync(resolve(root,path));
  inventory.push({path,bytes:bytes.length,sha256:sha(bytes),git_blob:blob(bytes)});
}
const byPath=new Map(inventory.map(x=>[x.path,x]));
const manifestPath='public/data/routes-manifest.json';
const manifest=JSON.parse(readFileSync(resolve(root,manifestPath),'utf8'));
const paths=['public/data/routes.json',...manifest.tiles.flatMap(t=>t.files??[]).map(x=>{
  if(!/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(x))throw Error('Unrecognized route shard '+x);
  return 'public/data/'+x;
})];
const routeIndex=new Map();
for(const path of paths){
  const info=byPath.get(path);if(!info)throw Error('Missing tracked route file '+path);
  const bytes=readFileSync(resolve(root,path));
  const parsed=JSON.parse(bytes);const routes=Array.isArray(parsed)?parsed:parsed.routes;
  assert(Array.isArray(routes),'Missing route array '+path);
  routes.forEach((original,i)=>{
    const source_pointer=(Array.isArray(parsed)?'':'/routes')+'/'+i;
    if(typeof original.slug!=='string')throw Error('Missing route id '+path);
    routeIndex.set(original.slug,{original,source_path:path,source_blob_sha:info.git_blob,source_pointer});
  });
}
let batch=[],bytes=0,chunks=0,eligible=0,coordinatePoints=0,metadataBytes=0,originalFieldBytes=0;
function flush(){
  if(!batch.length)return;
  const sql='begin;\ninsert into cima_atlas_v2_private.seed_runs(source_commit) values ('+quote(baseline)+') on conflict do nothing;\n'+
  'with input as (select * from jsonb_to_recordset('+quote(JSON.stringify(batch))+'::jsonb) as x(atlas_id text,source_path text,source_blob_sha text,source_pointer text,payload jsonb,external_fields jsonb)), matched as (select e.entity_id,i.* from input i join public.cima_atlas_entities e on e.kind=\'trail\' and e.atlas_id=i.atlas_id), ins as (insert into cima_atlas_v2_private.entity_data(entity_id,run_id,source_path,source_blob_sha,source_pointer,payload,external_fields) select m.entity_id,r.run_id,m.source_path,m.source_blob_sha,m.source_pointer,m.payload,m.external_fields from matched m cross join cima_atlas_v2_private.seed_runs r where r.source_commit='+quote(baseline)+' on conflict do nothing returning entity_id) select (select count(*) from input) as candidates,(select count(*) from matched) as matched,(select count(*) from ins) as inserted;\ncommit;\n';
  writeFileSync(resolve(out,'route-seed-'+String(++chunks).padStart(3,'0')+'.sql'),sql);
  batch=[];bytes=0;
}
for(const [atlas_id,record] of routeIndex){
  const original=record.original;
  if(!/^osm-hiking-[1-9]\d*$/.test(atlas_id)||['cycle','run','ferrata'].includes(original.activity))continue;
  const {payload,external_fields}=split(original,record.source_path,record.source_blob_sha,record.source_pointer);
  assert.deepEqual(restore({payload,external_fields},original),original,'Non-reversible source record '+atlas_id);
  coordinatePoints+=external_fields['/coordinates']?.point_count??0;
  metadataBytes+=Buffer.byteLength(JSON.stringify(payload));
  for(const k of Object.keys(external_fields))originalFieldBytes+=Buffer.byteLength(JSON.stringify(original[k.slice(1)]));
  const row={atlas_id,source_path:record.source_path,source_blob_sha:record.source_blob_sha,source_pointer:record.source_pointer,payload,external_fields};
  const len=Buffer.byteLength(JSON.stringify(row));
  if(bytes+len>650000)flush();
  batch.push(row);bytes+=len;eligible++;
}
flush();
writeFileSync(resolve(out,'inventory.json'),JSON.stringify({baseline,scope:'repository_source_not_live_deploy',files:inventory},null,2));
const report={baseline,scope:'repository_source_not_live_deploy',files:inventory.length,manifestRouteCount:manifest.routeCount,uniqueSourceRoutes:routeIndex.size,eligibleTrailRecords:eligible,routeShards:paths.length-1,coordinatePoints,metadataBytes,originalFieldBytes,sqlChunks:chunks,roundTrip:'pass',publishedCoverage:'requires database match and deployed snapshot comparison'};
writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
