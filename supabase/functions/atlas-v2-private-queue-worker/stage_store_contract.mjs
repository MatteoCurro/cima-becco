const md5=/^[a-f0-9]{32}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const MAX_STAGE_GZIP_BYTES=24*1024*1024;
export const MAX_STAGE_DECODED_BYTES=80*1024*1024;
export class StagePackSizeError extends Error {}
/** Bound the decoded bytes before allocating the JSON object. Scopes retain no
 * decompressed Uint8Array or intermediate text once JSON.parse returns. */
export async function decodeStagePack(raw,limit=MAX_STAGE_DECODED_BYTES){
 if(!(raw instanceof Uint8Array)||raw.length<1||raw.length>MAX_STAGE_GZIP_BYTES)throw new StagePackSizeError('Compressed stage size');
 const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 const parts=[];let total=0;
 try{
  while(true){
   const {done,value}=await stream.read();if(done)break;
   total+=value.length;
   if(total>limit)throw new StagePackSizeError('Decoded stage size');
   parts.push(decoder.decode(value,{stream:true}));
  }
  parts.push(decoder.decode());
  return JSON.parse(parts.join(''));
 }catch(e){try{await stream.cancel();}catch{}throw e;}finally{stream.releaseLock();}
}
/** The producer already exports all six fields. Reject malformed or stale
 * candidates before invoking archive/network/DB proof work. */
export function validStageSnapshot(s,requests){
 return Boolean(s&&Number.isSafeInteger(s.count)&&s.count>0&&md5.test(s.digest??'')
  &&md5.test(s.queueDigest??'')&&s.invalid===0&&Number.isInteger(s.queued)
  &&s.queued>=1&&s.queued<=500&&s.effective===requests.length
  &&requests.filter(q=>q?.queue_state==='ready_for_shadow').length===s.queued);
}
export function matchesStageFingerprint(current,expected,requests){
 return validStageSnapshot(expected,requests)&&validStageSnapshot(current,requests)
  &&['count','digest','queued','effective','invalid','queueDigest'].every(k=>current[k]===expected[k]);
}
/** Raw preflight and locked effective view use the same exact membership
 * comparison. An omitted or duplicate request never matches. */
export function exactStageIdentityMap(requests,rows){
 if(rows.length!==requests.length||new Set(requests.map(q=>q?.request_id)).size!==requests.length)return null;
 const byId=new Map(rows.map(r=>[r.request_id,r]));
 if(byId.size!==rows.length)return null;
 for(const q of requests){
  if(!q||!uuid.test(q.request_id??'')||!uuid.test(q.entity_id??'')||!md5.test(q.base_content_md5??'')
   ||!['ready_for_shadow','exported'].includes(q.queue_state))return null;
  const r=byId.get(q.request_id);
  if(!r||r.entity_id!==q.entity_id||r.revision_id!==q.revision_id||r.base_content_md5!==q.base_content_md5||r.queue_state!==q.queue_state
   ||typeof r.kind!=='string'||typeof r.atlas_id!=='string'||typeof r.path!=='string')return null;
 }
 return byId;
}
export function matchesLockedIdentityKeys(before,authoritative){
 return Boolean(before&&authoritative&&before.size===authoritative.size&&[...before].every(([id,a])=>{
  const b=authoritative.get(id);return b&&a.entity_id===b.entity_id&&a.kind===b.kind&&a.atlas_id===b.atlas_id&&a.path===b.path;
 }));
}
