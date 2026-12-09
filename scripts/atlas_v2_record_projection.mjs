#!/usr/bin/env node
/**
 * Pure, lossless DB-record projection for the existing frontend JSON contracts.
 * Not a release or a bulk exporter: callers must supply already-authorized
 * revision snapshots, the correct existing adapter/record and verified archives.
 * Unknown keys are preserved; null is an explicit value; omitted means unchanged.
 */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
const sha256=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const forbidden=new Set(['__proto__','prototype','constructor']);
function safePath(path){
 if(!Array.isArray(path)||path.length===0||path.some(k=>typeof k!=='string'||!k||forbidden.has(k)))throw Error('Unsafe projection path');
 return path;
}
export function pointerPath(pointer){
 if(typeof pointer!=='string'||!pointer.startsWith('/')||/~(?![01])/.test(pointer))throw Error('Invalid JSON pointer');
 return safePath(pointer.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~')));
}
export function valueAt(root,path){
 return safePath(path).reduce((x,k)=>x!==null&&typeof x==='object'&&Object.hasOwn(x,k)?x[k]:undefined,root);
}
function setObjectPath(root,path,value){
 safePath(path);
 let node=root;
 for(const key of path.slice(0,-1)){
  if(!object(node))throw Error('Not an object path');
  if(!Object.hasOwn(node,key))node[key]={};
  if(!object(node[key]))throw Error('Cannot replace existing parent value');
  node=node[key];
 }
 if(!object(node))throw Error('Not an object path');
 node[path.at(-1)]=structuredClone(value);
}
export function restoreCanonicalRecord(row,loadArchive){
 if(!object(row?.payload)||!object(row.external_fields??{}))throw Error('Invalid database record');
 const output=structuredClone(row.payload);
 for(const [path,ref] of Object.entries(row.external_fields??{})){
  if(!object(ref)||!/^([a-f0-9]{64})$/.test(ref.field_sha256??'')||!/^([a-f0-9]{40})$/.test(ref.source_blob_sha??'')||typeof ref.source_path!=='string')throw Error('Incomplete archive reference');
  const target=pointerPath(path);
  if(valueAt(output,target)!==undefined)throw Error('External field already in SQL payload');
  // The loader must verify stored-object SHA256, source bytes and encoding
  // before returning the parsed JSON document. The field hash is a second gate.
  const source=loadArchive(ref);
  const original=valueAt(source,pointerPath(ref.source_pointer));
  if(original===undefined||sha256(original)!==ref.field_sha256)throw Error('Archive field checksum mismatch: '+path);
  if(ref.point_count!=null&&(!Array.isArray(original)||original.length!==ref.point_count))throw Error('Archive point count mismatch');
  setObjectPath(output,target,original);
 }
 return output;
}
const immutableRoot=new Set(['id','slug','canonicalId','kind','sourceIds','sourceUrl','licence','license','coordinates','segments','geometry','track','gpx','elevationProfile','quality','publicationAllowed','seoIndexable','routingAllowed','passability']);
export function applyRevisionFields(record,specs,fields){
 if(!object(record)||!object(fields)||!Array.isArray(specs))throw Error('Invalid revision projection');
 const output=structuredClone(record),byKey=new Map(specs.map(s=>[s.field_key,s]));
 if(byKey.size!==specs.length)throw Error('Duplicate registry key');
 const written=new Set();
 for(const [key,value] of Object.entries(fields)){
  const spec=byKey.get(key);
  if(!spec)throw Error('Unmapped revision field: '+key);
  const path=safePath(spec.path??spec.field_path);
  if(immutableRoot.has(path[0])||path.some(k=>immutableRoot.has(k)))throw Error('Immutable publication field: '+key);
  const p=JSON.stringify(path);if(written.has(p))throw Error('Ambiguous revision field: '+key);written.add(p);
  const type=spec.value_type,expected=type==='text'?'string':type;
  if(value!==null&&(typeof value!==expected||(type==='number'&&!Number.isFinite(value))))throw Error('Invalid revision type: '+key);
  if(value!==null&&type==='number'&&((spec.min_value!=null&&value<spec.min_value)||(spec.max_value!=null&&value>spec.max_value)))throw Error('Invalid revision range: '+key);
  if(typeof value==='string'&&spec.max_length!=null&&value.length>spec.max_length)throw Error('Invalid revision length: '+key);
  setObjectPath(output,path,value);
 }
 return output;
}
export function projectDirectRecord(row,loadArchive,frontendBaseline,specs=[],approvedFields={}){
 const restored=restoreCanonicalRecord(row,loadArchive);
 // Direct projection ONLY if the original canonical record is semantically
 // equal to the actual frontend record. Composed adapters need explicit mapping.
 if(!isDeepStrictEqual(restored,frontendBaseline))throw Error('Existing frontend adapter required');
 return applyRevisionFields(restored,specs,approvedFields);
}
// Offline CLI. Private inputs/outputs must be kept outside public/dist and never committed.
// The CLI accepts only preverified archive documents; checks field hashes again.
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [input,output]=process.argv.slice(2);
 if(!input||!output)throw Error('Usage: node scripts/atlas_v2_record_projection.mjs private-input.json private-output.json');
 const rel=relative(process.cwd(),resolve(output));
 if(!rel.startsWith('build/atlas-v2-shadow/'))throw Error('Output must remain under build/atlas-v2-shadow/');
 const d=JSON.parse(readFileSync(input,'utf8'));
 if(!Array.isArray(d.records)||!object(d.archives))throw Error('Invalid input bundle');
 const records=d.records.map(({row,baseline,specs,approvedFields})=>projectDirectRecord(row,ref=>{
  const archive=d.archives[ref.source_path];
  if(!object(archive)||archive.verified!==true||archive.source_blob_sha!==ref.source_blob_sha)throw Error('Unverified archive');
  return archive.document;
 },baseline,specs,approvedFields));
 writeFileSync(output,JSON.stringify(records)+'\n',{flag:'wx'});
 console.log(JSON.stringify({records:records.length,mode:'shadow-direct-projection',published:false}));
}
