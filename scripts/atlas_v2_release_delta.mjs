/** Apply a validated private publisher delta to the disposable release build.
 * Default builds do not read this module's private input at all.
 * Only explicitly mapped dataset files may be changed; never copy the plan,
 * revision metadata, private source documents or arbitrary assets into dist.
 */
import {createHash} from 'node:crypto';
import {reconcileAuditedAlpinePlaces} from './atlas_v2_alpine_places_reconcile.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative,join} from 'node:path';
import {editorialFact,EDITORIAL_FACT_SOURCE} from '../src/lib/atlasV2Projection.mjs';
import {shelterEditorialIdentity} from '../src/lib/shelterEditorialIdentity.mjs';
const pinned='76b6fd8f1d468e1c94fd63352e5fc26799666edd';
const direct=new Set(['alpine-places.json','trekking-projects.json',
 'atlas/alpine-structure-evidence-v1.json','atlas/refuges-v1.json','atlas/shelters-v1.json',
 'atlas/cai-national-source-profiles-v1.json','atlas/cai-organizations-v1.json',
 'atlas/climbing-curated-public-v1.json','atlas/ferrata-dossiers-v1.json',
 'atlas/ferrata-vieferrate-reviewed-v1.json','atlas/climbing-gyms-v1.json',
 'atlas/natural-lakes-v1.json','atlas/municipalities-v1.json','atlas/natural-features-v1.json',
 'atlas/settlements-v1.json','atlas/summits-v1.json','atlas/c2c-verified-routes-v1.json']);
const route=path=>path==='routes.json'||path==='routes-manifest.json'||/^routes-tiles\/it_\d+_\d+_\d+\.json$/.test(path);
export const isPublisherDataset=path=>typeof path==='string'&&(direct.has(path)||route(path));
function canonical(value){
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 return JSON.stringify(value);
}
export const semanticSha256=value=>createHash('sha256').update(canonical(value)).digest('hex');
// Compatibility for already validated shelter packs generated before CMS fact
// provenance was introduced. Only approved identities and changed fact values
// are eligible; baseline integrity is checked before invoking this adapter.
function upgradeShelterFactProvenance(path,before,next,requests){
 const kinds=path==='atlas/refuges-v1.json'?['refuge']:path==='atlas/shelters-v1.json'?['bivouac','shelter']:[];
 if(!kinds.length||!Array.isArray(before?.entities)||!Array.isArray(next?.entities)||!Array.isArray(requests))return next;
 const ids=new Set(requests.filter(q=>kinds.includes(q.kind)).map(q=>q.atlas_id));
 const originals=new Map(before.entities.map(e=>[e.id,e]));
 return {...next,entities:next.entities.map(e=>{
  const original=originals.get(e.id);
  const identity=shelterEditorialIdentity({...e,kind:path==='atlas/refuges-v1.json'?'rifugio':'bivacco'});
  if(!identity||!ids.has(identity.atlasId)||!original||!e.facts)return e;
  let changed=false;
  const facts={...e.facts};
  for(const [key,fact] of Object.entries(facts)){
   if(fact?.value==null||fact.sourceId===EDITORIAL_FACT_SOURCE||Object.is(fact.value,original.facts?.[key]?.value))continue;
   facts[key]=editorialFact(fact);changed=true;
  }
  return changed?{...e,facts}:e;
 })};
}
// Match the exact public dossier identity; subsectors share the CMS sector kind.
export function climbingEditorialKind(recordKind){
 if(recordKind==='site')return 'climbing_crag';
 if(recordKind==='route')return 'climbing_route';
 if(recordKind==='sector'||recordKind==='subsector')return 'climbing_sector';
 throw Error('Unsupported climbing dossier kind: '+recordKind);
}
export function makeReleaseDelta(pack){
 if(pack?.schema!=='cimabecco.atlas-private-shadow-delta.v1'||pack.baseline!==pinned||pack.plan?.complete!==true||pack.plan?.published!==false||!Array.isArray(pack.files))throw Error('Invalid approved publisher input');
 const entries=new Map();
 for(const f of pack.files){
  if(!isPublisherDataset(f?.path)||entries.has(f.path)||!(/^[a-f0-9]{64}$/.test(f.base_sha256??''))||f.data===null||typeof f.data!=='object')throw Error('Unmapped or invalid publisher file');
  entries.set(f.path,f);
 }
 // The approved CMS description is also the public SEO text. It is not
 // a mutation of the imported source record or a second editable field.
 const editorialDescriptions=new Map((pack.plan.requests??[]).filter(q=>
  typeof q.legacy_content?.description==='string'&&q.legacy_content.description.trim()&&q.legacy_content.description.length<=2000
 ).map(q=>[q.kind+':'+q.atlas_id,q.legacy_content.description.trim()]));
 const applied=new Set();
 function apply(path,before){
  const next=entries.get(path);if(!next)return before;
  if(applied.has(path))throw Error('Publisher baseline differs: '+path);
  let data=next.data;
  if(semanticSha256(before)!==next.base_sha256){
   if(path!=='alpine-places.json')throw Error('Publisher baseline differs: '+path);
   data=reconcileAuditedAlpinePlaces(before,next,pack.plan.requests??[],semanticSha256);
  }
  applied.add(path);return upgradeShelterFactProvenance(path,before,data,pack.plan.requests);
 }
 return {
  editorialDescription(kind,atlasId){return editorialDescriptions.get(kind+':'+atlasId)??null;},
  applyDirect(dataDir){
   // Verify every direct file before writing any; runner is disposable.
   const edits=[];
   for(const path of entries.keys())if(direct.has(path)){
    const file=join(dataDir,path),before=JSON.parse(readFileSync(file,'utf8'));
    edits.push({file,data:apply(path,before)});
   }
   for(const {file,data} of edits)writeFileSync(file,JSON.stringify(data)+'\n');
  },
  applyRoute(path,before){return route(path)?apply(path,before):before;},
  finish(){if(applied.size!==entries.size)throw Error('Not all approved files reached the release build');return applied.size;}
 };
}
export function readPrivateReleaseDelta(root,env=process.env){
 const file=env.ATLAS_V2_RELEASE_DELTA_FILE;
 if(!file)return null;
 const path=resolve(root,file),rel=relative(root,path);
 if(!rel.startsWith('build/atlas-v2-shadow/')||env.ATLAS_V2_RELEASE_MODE!=='shadow')throw Error('Publisher candidate must be explicitly isolated');
 return makeReleaseDelta(JSON.parse(readFileSync(path,'utf8')));
}
