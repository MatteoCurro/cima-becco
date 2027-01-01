// Shared narrow intake contract; no credential or network access in this module.
export const mediaAudience='cimabecco-atlas-commons-photo-intake-v1';
export const markerAudience='cimabecco-atlas-commons-photo-marker-v1';
export const markerPath='.github/atlas-v2-commons-photo-intake-trigger.json';
export const mediaWorkflow='MatteoCurro/cima-becco/.github/workflows/atlas-v2-commons-photo-intake.yml@refs/heads/main';
export const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const batchPattern=/^[a-z0-9][a-z0-9_-]{1,63}$/;
export const maxBytes=8388608;
export const scheduledBatchLimit=50;
const sha=/^[a-f0-9]{64}$/;
export function isIntakeIdentity(p){
 return p.repository==='MatteoCurro/cima-becco'&&p.repository_id==='1474210281'
 &&p.ref==='refs/heads/main'&&['workflow_dispatch','schedule','push'].includes(p.event_name)
 &&p.aud===(p.event_name==='push'?markerAudience:mediaAudience)&&p.workflow_ref===mediaWorkflow
 &&/^[a-f0-9]{40}$/.test(p.sha??'')&&p.workflow_sha===p.sha&&/^\d+$/.test(String(p.run_id??''))
 &&['repo:MatteoCurro/cima-becco:ref:refs/heads/main','repo:MatteoCurro@2512798/cima-becco@1474210281:ref:refs/heads/main'].includes(p.sub);
}
export function validIntakeBatch(event,batch){
 return event==='schedule'?batch==='':(['workflow_dispatch','push'].includes(event)&&typeof batch==='string'&&batchPattern.test(batch));
}
export function decodeMarker(raw){
 if(typeof raw!=='string'||raw.length>256)throw Error('invalid photo intake marker');
 const p=JSON.parse(raw);
 if(!p||Array.isArray(p)||typeof p!=='object'||Object.keys(p).sort().join(',')!=='batch,nonce,schema'
 ||p.schema!=='cimabecco.commons-photo-intake-trigger.v1'||!validIntakeBatch('push',p.batch)
 ||typeof p.nonce!=='string'||!/^[a-z0-9][a-z0-9_-]{7,63}$/.test(p.nonce))throw Error('invalid photo intake marker');
 return p.batch;
}
export function intakeAttemptId(sourceId,event,runId){
 if(!uuid.test(sourceId)||!/^\d+$/.test(String(runId)))throw Error('invalid intake claim');
 if(event==='push')return sourceId+':push:'+runId;
 if(event==='schedule')return sourceId;
 throw Error('claim event');
}
export function commonsBytesUrl(value){
 if(typeof value!=='string'||value.length>2000)return false;
 try{
  const u=new URL(value);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash
    &&['upload.wikimedia.org','thumb.wikimedia.org'].includes(u.hostname)
    &&u.pathname.startsWith('/wikipedia/commons/')&&!u.pathname.includes('/../')
    &&[...u.searchParams.keys()].every(k=>['utm_source','utm_campaign','utm_content'].includes(k));
 }catch{return false;}
}
const licenses={'CC0-1.0':'https://creativecommons.org/publicdomain/zero/1.0','CC-BY-4.0':'https://creativecommons.org/licenses/by/4.0','CC-BY-SA-4.0':'https://creativecommons.org/licenses/by-sa/4.0','CC-BY-2.5':'https://creativecommons.org/licenses/by/2.5','CC-BY-3.0':'https://creativecommons.org/licenses/by/3.0','CC-BY-SA-2.0':'https://creativecommons.org/licenses/by-sa/2.0','CC-BY-SA-3.0':'https://creativecommons.org/licenses/by-sa/3.0'};
// Exact author dedications are not a CC0 deed. Preserve the actual file declaration.
const publicDomainAuthor={"https://commons.wikimedia.org/wiki/File:Blick_%C3%BCber_Meran_nach_Nordwesten.jpg":{"author":"Noclador","sha256":"1a2204fcc84fc4d8c8ae2bbd4cbac0e6a31e53d17e310721d5fbf8b96b92f67c"},"https://commons.wikimedia.org/wiki/File:Ruffr%C3%A8-Mendola1.jpg":{"author":"Gio 2000","sha256":"2065b73e04758bad06cc02ac090489ce1c3e03c1cf4d953cd7644e685f7ab80a"}};
function approvedLicense(source,r){
 if(r.license==='PD-AUTHOR'){
  const exact=Object.hasOwn(publicDomainAuthor,source)&&publicDomainAuthor[source];
  return Boolean(exact&&r.author===exact.author&&r.sha256===exact.sha256&&r.license_url===source);
 }
 return Object.hasOwn(licenses,r.license)&&typeof r.license_url==='string'&&r.license_url.replace(/\/$/,'')===licenses[r.license];
}
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
function approvedTarget(r){
 if(r.kind==='settlement')return /^\/borghi\/[^/?#]+\/$/.test(r.path??'')&&/^Q[1-9][0-9]*$/.test(r.wikidata??'');
 if(r.kind!=='climbing_crag'||r.role!=='cover'||r.wikidata!==null||r.static_media_checked!==true||
  !text(r.static_media_evidence,600))return false;
 const slug=/^cragguide:\/crags\/([a-z0-9_-]+)$/.exec(r.atlas_id??'')?.[1];
 return Boolean(slug&&r.path==='/falesie/'+slug+'/');
}
export function emptyCragBaseMedia(payload){
 const empty=v=>v==null||(Array.isArray(v)&&v.length===0);
 return Boolean(payload&&empty(payload.media)&&empty(payload.photos));
}
export function approvedSource(s){
 const r=s?.rights;
 if(!r||s.provider!=='wikimedia_commons'||s.document_kind!=='editorial_photo_intake'
  ||s.rights_status!=='permitted'||s.reconciliation_status!=='matched'
  ||!uuid.test(s.source_id??'')||!sha.test(s.content_sha256??'')
  ||typeof s.source_url!=='string'||!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s]+$/.test(s.source_url)
  ||r.schema!=='cimabecco.commons-photo-intake.v1'||!batchPattern.test(r.batch??'')
  ||r.subject_checked!==true||r.live_photo_missing!==true||!approvedTarget(r)
  ||!uuid.test(r.entity_id??'')||!text(r.atlas_id,200)||!/^([a-f0-9]{32})$/.test(r.content_md5??'')
  ||!/^([a-f0-9]{32})$/.test(r.base_content_md5??'')
  ||!sha.test(r.sha256??'')||r.sha256!==s.content_sha256||!commonsBytesUrl(r.image_url)
  ||r.mime!=='image/jpeg'||!Number.isInteger(r.bytes)||r.bytes<4||r.bytes>maxBytes
  ||!approvedLicense(s.source_url,r)
  ||!['cover','gallery'].includes(r.role)||!text(r.filename,255)||!text(r.author,200)
  ||!text(r.caption,600)||!r.caption.includes(s.source_url)||!r.caption.includes(r.license_url)
  ||!text(r.subject_evidence,600)||!text(r.checked_at,40))return null;
 return {...r,source_id:s.source_id,source_url:s.source_url};
}
export function jpegMagic(bytes){return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;}
export function intakeKey(hash){if(!sha.test(hash))throw Error('invalid hash');return 'photos/sha256/'+hash+'.jpg';}
