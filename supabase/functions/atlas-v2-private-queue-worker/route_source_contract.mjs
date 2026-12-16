/** Shared private route-source contract: only source assets explicitly linked to an effective approved request. */
export const routeSourceKinds=new Set(['ski_tour','alpine_route','itinerary']);
export const sourceHash=/^[a-f0-9]{64}$/;
export const routeSourceId=/^c2c:route:([1-9]\d*)$/;
export const sourceArchiveKey=sha=>'atlas/source/sha256/'+sha.slice(0,2)+'/'+sha+'.gz';
// The original private hiking pilot predates the flat source facts schema.
export function isPilotHikingPayload(p){
 return p?.kind==='itinerary'&&p.source===undefined&&Array.isArray(p.activities)&&p.activities.length===1&&p.activities[0]==='hiking'&&p.facts?.language==='it'&&p.facts?.geometry?.geometry_gate==='line_candidate'&&p.facts.reported!==null&&typeof p.facts.reported==='object'&&!Array.isArray(p.facts.reported);
}
export function assertTitleLocalization(proof){
 if(!proof||typeof proof!=='object'||Array.isArray(proof)||Object.keys(proof).length!==5||
  !Number.isInteger(proof.locale_index)||proof.locale_index<0||proof.locale_index>100||!['fr','en','sl'].includes(proof.language)||
  ![proof.prefix_sha256,proof.original_sha256,proof.localized_sha256].every(x=>typeof x==='string'&&sourceHash.test(x)))throw Error('Invalid localized route title proof');
 return proof;
}
export function assertRouteSourceMetadata(p){
 if(!p||!routeSourceKinds.has(p.kind)||!routeSourceId.test(p.atlas_id)||!sourceHash.test(p.sha256)||!sourceHash.test(p.stored_sha256)||p.key!==sourceArchiveKey(p.sha256)||
  !['italy_geometry','italy_reference_point'].includes(p.scope)||!Number.isInteger(p.points)||p.points<8||p.points>250000||!Number.isInteger(p.parts)||p.parts<1||p.parts>p.points/2||
  !Number.isInteger(p.bytes)||p.bytes<1||p.bytes>16*1024*1024||!Number.isInteger(p.stored_bytes)||p.stored_bytes<1||p.stored_bytes>16*1024*1024)throw Error('Invalid approved route source metadata');
 if(p.localization!=null)assertTitleLocalization(p.localization);
 return p;
}
export function assertRouteSourceResponse(q,p){
 assertRouteSourceMetadata(p);
 const ref=q.external_fields?.['/geometry'];
 if(q.kind!==p.kind||q.atlas_id!==p.atlas_id||q.payload?.id!==p.atlas_id||q.payload.kind!==p.kind||(q.payload.source!=='camptocamp'&&!isPilotHikingPayload(q.payload))||Object.keys(q.external_fields??{}).length!==1||
  ref?.content_sha256!==p.sha256||ref?.source_pointer!=='/geometry/geom_detail'||ref?.crs!=='EPSG:3857'||!ref?.source_id)throw Error('Route source response mismatch');
 return p;
}

/** HTTP headers must be ASCII. Never serialize the title (Unicode) or private
 * request/entity UUIDs from the SQL proof into a wire header. */
export function routeSourceHeader(p){
 assertRouteSourceMetadata(p);
 const fields=['kind','atlas_id','sha256','key','stored_sha256','bytes','stored_bytes','scope','points','parts'];
 const value=JSON.stringify({...Object.fromEntries(fields.map(k=>[k,p[k]])),...(p.localization?{localization:p.localization}:{})});
 if(/[^\x20-\x7e]/.test(value))throw Error('Non-ASCII route source metadata');
 return value;
}
