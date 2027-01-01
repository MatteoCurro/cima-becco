/** Narrow compatibility adapter for the audited upstream alpine-places drift.
 * Sparse patches are derived only from already-authorized registry fields.
 * Reversing them must reconstruct the complete pinned dataset hash. */
import {isDeepStrictEqual as equal} from 'node:util';
import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';

export const AUDITED_ALPINE_PLACES_CURRENT_SHA='51ed303ace1b3da1f142dcc38d349c9f64ddf6ecadb15dad6c734b38a014a0f4';
const pinnedSha='0b7a105c6c7069ce3758c7de0bce17cd1c6fecbabffc9b958e13b31ca45cd873';
const immutable=new Set(['__proto__','prototype','constructor','id','slug','kind','osmUrl','sourceIds','name','lat','lng','coordinates','geometry','sourceUrl','licence','license','wikidata','wikipedia','commonsFile','photoGeoCheckedAt','photoCheckedAt','publicationAllowed','seoIndexable','routingAllowed','passability']);
function identity(r){
 const osm=typeof r?.osmUrl==='string'&&r.osmUrl.match(/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/([1-9]\d*)$/);
 const kind={rifugio:'refuge',bivacco:'bivouac',borgo:'settlement'}[r?.kind];
 if(!osm||!kind||typeof r.slug!=='string'||!r.slug)throw Error('Legacy place identity missing');
 return {atlasId:'osm:'+osm[1]+':'+osm[2],kind,slug:r.slug};
}
function index(doc){
 if(!Array.isArray(doc?.places))throw Error('Legacy place dataset invalid');
 const out=new Map();
 for(const r of doc.places){const id=identity(r);if(out.has(id.atlasId))throw Error('Duplicate legacy place');out.set(id.atlasId,r);}
 return out;
}
const slot=(r,key)=>Object.hasOwn(r,key)?{present:true,value:r[key]}:{present:false};
function validSlot(s){return s&&typeof s==='object'&&typeof s.present==='boolean'&&(s.present===Object.hasOwn(s,'value'));}
function applySlot(r,key,s){if(s.present)r[key]=structuredClone(s.value);else delete r[key];}
function safeField(k){return typeof k==='string'&&k.length>0&&!immutable.has(k);}
export function createAlpinePlacePatches(base,next,requests){
 const before=index(base),after=index(next);
 if(!equal({...base,places:null},{...next,places:null})||before.size!==after.size||!equal([...before.keys()],[...after.keys()]))throw Error('Legacy place structure changed');
 const sourceRequests=new Map();
 for(const q of requests.filter(q=>q.source_path==='public/data/alpine-places.json')){
  if(sourceRequests.has(q.atlas_id))throw Error('Duplicate legacy place request');
  sourceRequests.set(q.atlas_id,q);
 }
 const patches=[];
 for(const [id,old] of before){
  const n=after.get(id);if(equal(old,n))continue;
  const q=sourceRequests.get(id),i=identity(old);
  if(!q||q.kind!==i.kind||!equal(i,identity(n))||q.source_pointer!=='/places/'+base.places.indexOf(old))throw Error('Legacy place change lacks exact approved request');
  const fields=q.queued_fields??{},specs=q.specs??[];
  if(!equal(applyRevisionFields(old,specs,fields),n))throw Error('Legacy place field projection mismatch');
  const allowed=new Set();
  for(const field of Object.keys(fields)){
   const spec=specs.find(s=>s.field_key===field),path=spec?.path??spec?.field_path;
   if(!Array.isArray(path)||!path.length||path.some(k=>!safeField(k)))throw Error('Unsupported legacy place field patch');
   // applyRevisionFields has already proven exact nesting and value types.
   // A parent is a conservative atomic precondition if a nested field is created.
   allowed.add(path[0]);
  }
  const changes=[];
  for(const key of new Set([...Object.keys(old),...Object.keys(n)])){
   const from=slot(old,key),to=slot(n,key);if(equal(from,to))continue;
   if(!allowed.has(key))throw Error('Unapproved legacy place field change');
   changes.push({key,from,to});
  }
  patches.push({...i,changes});
 }
 return patches;
}
export function reconcileAuditedAlpinePlaces(before,entry,requests,semanticSha256){
 if(semanticSha256(before)!==AUDITED_ALPINE_PLACES_CURRENT_SHA||entry.base_sha256!==pinnedSha||!Array.isArray(entry.legacy_place_field_patches)||!entry.legacy_place_field_patches.length)
  throw Error('Publisher baseline differs: alpine-places.json (unattested drift)');
 const pinned=structuredClone(entry.data),result=structuredClone(before),candidate=index(pinned),current=index(result);
 const approved=new Set(requests.map(q=>q.kind+':'+q.atlas_id)),seen=new Set();
 for(const patch of entry.legacy_place_field_patches){
  const row=candidate.get(patch.atlasId),live=current.get(patch.atlasId);
  if(!row||!live||seen.has(patch.atlasId)||!approved.has(patch.kind+':'+patch.atlasId)||!equal(identity(row),identity(live))||patch.slug!==row.slug||patch.kind!==identity(row).kind||!Array.isArray(patch.changes)||!patch.changes.length)throw Error('Legacy place patch identity mismatch');
  seen.add(patch.atlasId);const keys=new Set();
  for(const {key,from,to} of patch.changes){
   if(!safeField(key)||keys.has(key)||!validSlot(from)||!validSlot(to)||equal(from,to)||!equal(slot(row,key),to))throw Error('Invalid legacy place field precondition');
   keys.add(key);applySlot(row,key,from);
   const liveValue=slot(live,key);
   if(!equal(liveValue,from)&&!equal(liveValue,to))throw Error('Legacy place same-field conflict: '+patch.atlasId+' '+key);
   applySlot(live,key,to);
  }
 }
 if(semanticSha256(pinned)!==entry.base_sha256)throw Error('Legacy place reverse patch baseline mismatch');
 return result;
}
