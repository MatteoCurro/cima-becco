import {applyRevisionFields} from '../src/lib/atlasV2Projection.mjs';
import {validC2cSummit, c2cSummitFromPayload} from '../src/lib/c2cSummitRelease.mjs';
export function isC2cSummitRequest(q){
 const p=q?.payload;
 return q?.publication_state==='draft'&&q.kind==='summit'&&p?.id===q.atlas_id&&p.kind==='summit'&&p.source==='camptocamp'&&/^c2c:waypoint:[1-9]\d*$/.test(q.atlas_id)&&q.path==='/cime/c2c-'+q.atlas_id.split(':').at(-1)+'/'&&Object.keys(q.external_fields??{}).length===0&&[q.source_path,q.source_pointer,q.source_blob_sha].every(v=>v==null);
}
export function insertC2cSummits(catalog,requests){
 const output=structuredClone(catalog),old=output.c2cEntities??[],seen=new Set((output.entities??[]).map(e=>e.id)),paths=new Set((output.entities??[]).map(e=>e.slug));
 // Each build starts from the same immutable baseline. All effective
 // requests (including previously exported ones) reconstruct the channel.
 if(old.length)throw Error('Unexpected nonempty C2C baseline');
 const inserted=[],rows=[];
 for(const q of requests){
  if(!isC2cSummitRequest(q)||seen.has(q.atlas_id))throw Error('Invalid C2C summit identity');
  const p=applyRevisionFields(q.payload,q.specs??[],q.queued_fields??{});
  if(p.id!==q.payload.id||p.lat!==q.payload.lat||p.lon!==q.payload.lon||p.source!==q.payload.source||p.sourceUrl!==q.payload.sourceUrl||p.facts?.elevation!==q.payload.facts?.elevation)throw Error('Unapproved source identity or coordinate change');
  const e=c2cSummitFromPayload(p,q.queued_content?.description);
  if(!validC2cSummit(e)||paths.has(e.slug))throw Error('Invalid C2C summit projection');
  seen.add(e.id);paths.add(e.slug);rows.push(e);inserted.push({request_id:q.request_id,entity_id:q.entity_id,path:'/cime/'+e.slug+'/'});
 }
 output.c2cEntities=rows.sort((a,b)=>a.slug.localeCompare(b.slug,'en'));
 return {catalog:output,inserted};
}
