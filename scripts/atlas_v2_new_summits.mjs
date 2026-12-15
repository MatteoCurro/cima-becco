import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
import {validC2cSummit,c2cSummitFromPayload,summitSlugBase,summitCollisionSlug} from '../src/lib/c2cSummitRelease.mjs';
const sourceAlias=q=>'c2c-'+q.atlas_id.split(':').at(-1);
const draftPath=q=>'/cime/'+sourceAlias(q)+'/';
const speakingPath=p=>typeof p==='string'&&/^\/cime\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(p)&&!/^\/cime\/c2c-[1-9]\d*\/$/.test(p);
export function isC2cSummitRequest(q){
 const p=q?.payload;
 return q?.publication_state==='draft'&&q.kind==='summit'&&p?.id===q.atlas_id&&p.kind==='summit'&&p.source==='camptocamp'&&/^c2c:waypoint:[1-9]\d*$/.test(q.atlas_id)&&(q.path===draftPath(q)||speakingPath(q.path))&&Object.keys(q.external_fields??{}).length===0&&[q.source_path,q.source_pointer,q.source_blob_sha].every(v=>v==null);
}
export function resolveLegacySummit(p,entry,raw,tileSize=5){
 if(!entry)return null;
 if(entry.decision!=='verified'||entry.external_id!==String(p.id).split(':').at(-1)||
    !Array.isArray(raw)||JSON.stringify(raw)!==JSON.stringify(entry.legacy)||
    String(raw[0])!==entry.geonames_id||raw[6]!=='IT'||!['MT','PK'].includes(raw[7]))throw Error('Legacy summit evidence changed or requires review');
 const [,name,lat,lng,alt]=raw;
 const distance=111195*Math.hypot(p.lat-lat,(p.lon-lng)*Math.cos(p.lat*Math.PI/180));
 if(!Number.isFinite(distance)||distance>100.5||Math.round(distance)!==entry.distance_m||
    !Number.isFinite(p.facts.elevation)||Math.abs(p.facts.elevation-alt)!==entry.elevation_delta_m||entry.elevation_delta_m>10)throw Error('Legacy summit coordinate/elevation mismatch');
 const token=n=>n<0?'m'+(-n):String(n);
 const expectedTile=Math.floor(lat/tileSize)*tileSize+'_'+Math.floor(lng/tileSize)*tileSize;
 if(entry.tile!==expectedTile)throw Error('Legacy summit tile mismatch');
 return {id:entry.geonames_id,alias:'gn'+entry.geonames_id+'-'+token(Math.floor(lat/tileSize)*tileSize)+'x'+token(Math.floor(lng/tileSize)*tileSize),lat,lng,name,alt};
}
export function insertC2cSummits(catalog,requests,legacyContext=null){
 const output=structuredClone(catalog),old=output.c2cEntities??[],seen=new Set((output.entities??[]).map(e=>e.id)),paths=new Set((output.entities??[]).map(e=>e.slug));
 if(old.length)throw Error('Unexpected nonempty C2C baseline');
 const inserted=[],rows=[],allocated=new Map(),history=new Map();
 const usedGeoNames=new Set((output.entities??[]).map(e=>e.sourceIds?.geonames).filter(Boolean));
 for(const q of requests)for(const r of q.historical_summit_paths??[]){if(!speakingPath(r.path)||typeof r.entity_id!=='string')throw Error('Invalid historical summit reservation');const slug=r.path.split('/')[2];if(history.has(slug)&&history.get(slug)!==r.entity_id)throw Error('Historical summit permalink collision');history.set(slug,r.entity_id);}
 for(const slug of history.keys())paths.add(slug);
 // Reserve already-public URLs first; subsequent imports and edits never rename them.
 for(const q of requests){
  if(!isC2cSummitRequest(q)||seen.has(q.atlas_id))throw Error('Invalid or duplicate C2C summit identity');
  seen.add(q.atlas_id);
  const fixed=q.historical_public_path??(q.path!==draftPath(q)?q.path:null);
  if(fixed){if(!speakingPath(fixed)||q.path!==draftPath(q)&&q.path!==fixed)throw Error('Historical summit permalink mismatch');const slug=fixed.split('/')[2];if(paths.has(slug)&&history.get(slug)!==q.entity_id)throw Error('Public summit permalink collision');paths.add(slug);history.set(slug,q.entity_id);allocated.set(q.request_id,slug);}
 }
 // Deterministic collision handling uses geography, not a provider ID.
 const pending=requests.filter(q=>!allocated.has(q.request_id)).sort((a,b)=>summitSlugBase(a.payload.name).localeCompare(summitSlugBase(b.payload.name),'en')||a.payload.lat-b.payload.lat||a.payload.lon-b.payload.lon||a.payload.facts.elevation-b.payload.facts.elevation);
 for(const q of pending){const base=summitSlugBase(q.payload.name);if(!base)throw Error('Missing speaking summit name');const slug=paths.has(base)?summitCollisionSlug(q.payload):base;if(paths.has(slug))throw Error('Unresolved summit permalink collision');paths.add(slug);allocated.set(q.request_id,slug);}
 for(const q of requests){
  // Source coordinate and elevation are immutable in this G1 adapter.
  if(Object.keys(q.queued_fields??{}).some(k=>k!=='name'))throw Error('Unsupported G1 summit fact revision');
  const p=applyRevisionFields(q.payload,q.specs??[],q.queued_fields??{});
  if(p.id!==q.payload.id||p.lat!==q.payload.lat||p.lon!==q.payload.lon||p.source!==q.payload.source||p.sourceUrl!==q.payload.sourceUrl||p.facts?.elevation!==q.payload.facts?.elevation)throw Error('Unapproved source identity or coordinate change');
  const e=c2cSummitFromPayload(p,q.queued_content?.description,allocated.get(q.request_id));
  const entry=legacyContext?.entries.get(q.atlas_id.split(':').at(-1));
  if(entry){
   // Evidence is checked against the baseline's actual immutable marker.
   const match=resolveLegacySummit(q.payload,entry,legacyContext.getRow(entry),legacyContext.tileSize);
   if(usedGeoNames.has(match.id))throw Error('Duplicate GeoNames canonical identity');
   usedGeoNames.add(match.id);
   e.sourceIds.geonames=match.id;
   e.slugAliases.unshift(match.alias);
   // Preserve the marker coordinates and distinguish both reported elevations.
   e.geo={point:{lat:match.lat,lng:match.lng},sourceUrl:'https://www.geonames.org/'+match.id+'/'};
  }
  if(!validC2cSummit(e))throw Error('Invalid C2C summit projection');
  rows.push(e);inserted.push({request_id:q.request_id,entity_id:q.entity_id,path:'/cime/'+e.slug+'/'});
 }
 output.c2cEntities=rows.sort((a,b)=>a.slug.localeCompare(b.slug,'en'));
 return {catalog:output,inserted};
}
