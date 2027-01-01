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
export function c2cBytesUrl(value){
 return typeof value==='string'&&/^https:\/\/media\.camptocamp\.org\/c2corg-active\/[1-9]\d*_[1-9]\d*\.jpg$/.test(value);
}
export function approvedBytesUrl(value){return commonsBytesUrl(value)||c2cBytesUrl(value);}
export function c2cSourceInfo(source){
 const m=typeof source==='string'&&/^https:\/\/www\.camptocamp\.org\/images\/([1-9]\d*)\/([a-z]{2})\/$/.exec(source);
 return m?{imageId:m[1],historyUrl:'https://www.camptocamp.org/images/history/'+m[1]+'/'+m[2]}:null;
}
// Shelters have no universal Wikidata field in legacy records. Bind to the
// exact native CAI/OSM identity, canonical path suffix and authoritative source URL.
function shelterIdentity(r){
 if(!['refuge','bivouac'].includes(r.kind)||r.role!=='cover')return false;
 const folder=r.kind==='refuge'?'rifugi':'bivacchi';
 const cai=/^cai:([1-9]\d*)$/.exec(r.atlas_id??'');
 const osm=/^osm:(node|way|relation):([1-9]\d*)$/.exec(r.atlas_id??'');
 if(!cai&&!osm)return false;
 const suffix=cai?'cai-'+cai[1]:'osm-'+osm[1][0]+'-'+osm[2];
 const nativeUrl=cai?'https://rifugi.cai.it/shelters/'+cai[1]:'https://www.openstreetmap.org/'+osm[1]+'/'+osm[2];
 return new RegExp('^/'+folder+'/[a-z0-9]+(?:-[a-z0-9]+)*-'+suffix+'/$').test(r.path??'')
   &&r.native_source_url===nativeUrl
   &&(r.native_id===r.atlas_id||Boolean(osm&&typeof r.native_id==='string'&&r.native_id.startsWith('cb-')&&uuid.test(r.native_id.slice(3))))
   &&(r.wikidata===undefined||/^Q[1-9][0-9]*$/.test(r.wikidata));
}
function shelterOriginal(source,r){
 if(!shelterIdentity(r)||!commonsBytesUrl(r.image_url))return false;
 try{
  const u=new URL(r.image_url),page=new URL(source);
  const m=/^\/wikipedia\/commons\/[a-f0-9]\/[a-f0-9]{2}\/([^/]+)$/.exec(u.pathname);
  if(u.hostname!=='upload.wikimedia.org'||!m||u.pathname.includes('/thumb/'))return false;
  const query=[...u.searchParams.entries()];
  if(query.length&&!(query.length===3&&u.searchParams.get('utm_source')==='commons.wikimedia.org'
    &&u.searchParams.get('utm_campaign')==='imageinfo'&&u.searchParams.get('utm_content')==='original'))return false;
  const normal=x=>decodeURIComponent(x).replaceAll('_',' ');
  return normal(m[1])===normal(r.filename)&&normal(page.pathname.slice('/wiki/File:'.length))===normal(r.filename)
    &&/\.jpe?g$/i.test(r.filename);
 }catch{return false;}
}
export function targetIdentityMatches(r,p){
 if(!p||p.photo!=null)return false;
 if(['refuge','bivouac'].includes(r.kind))return shelterIdentity(r)&&p.id===r.native_id&&p.kind===r.kind&&p.geo?.sourceUrl===r.native_source_url
  &&(p.media===undefined||p.media===null||Array.isArray(p.media)&&p.media.length===0);
 return r.kind==='summit'?
  p.id===r.atlas_id&&p.kind==='summit'&&p.source==='camptocamp'&&p.sourceUrl==='https://api.camptocamp.org/waypoints/'+r.waypoint_id
  &&(p.media===undefined||p.media===null||Array.isArray(p.media)&&p.media.length===0):
  r.kind==='settlement'&&p.wikidata===r.wikidata;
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
export function approvedSource(s){
 const r=s?.rights;
 const c2c=s?.provider==='camptocamp',info=c2c?c2cSourceInfo(s.source_url):null;
 const shelter=!c2c&&['refuge','bivouac'].includes(r?.kind);
 if(!r||(!c2c&&s.provider!=='wikimedia_commons')||s.document_kind!=='editorial_photo_intake'
  ||s.rights_status!=='permitted'||s.reconciliation_status!=='matched'
  ||!uuid.test(s.source_id??'')||!sha.test(s.content_sha256??'')
  ||typeof s.source_url!=='string'||(!c2c&&!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s]+$/.test(s.source_url))
  ||(c2c&&(!info||r.kind!=='summit'||r.role!=='cover'||r.license!=='CC-BY-SA-3.0'||r.image_id!==info.imageId||r.history_url!==info.historyUrl
   ||!text(r.photo_title,255)||!/^c2c:waypoint:[1-9]\d*$/.test(r.atlas_id??'')||r.waypoint_id!==r.atlas_id.split(':').at(-1)
   ||!/^\/cime\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(r.path??'')||!c2cBytesUrl(r.image_url)
   ||r.filename!==r.image_url.split('/').at(-1)||!text(r.caption,600)||!r.caption.includes(r.history_url)))
  ||r.schema!=='cimabecco.commons-photo-intake.v1'||!batchPattern.test(r.batch??'')
  ||r.subject_checked!==true||r.live_photo_missing!==true||(!c2c&&!shelter&&r.kind!=='settlement')|| (shelter&&!shelterOriginal(s.source_url,r))
  ||!uuid.test(r.entity_id??'')||!text(r.atlas_id,200)||(!c2c&&!shelter&&!/^\/borghi\/[^/?#]+\/$/.test(r.path??''))
  ||(!c2c&&!shelter&&!/^Q[1-9][0-9]*$/.test(r.wikidata??''))||!/^([a-f0-9]{32})$/.test(r.content_md5??'')
  ||!/^([a-f0-9]{32})$/.test(r.base_content_md5??'')
  ||!sha.test(r.sha256??'')||r.sha256!==s.content_sha256||(!c2c&&!commonsBytesUrl(r.image_url))
  ||r.mime!=='image/jpeg'||!Number.isInteger(r.bytes)||r.bytes<4||r.bytes>maxBytes
  ||!approvedLicense(s.source_url,r)
  ||!['cover','gallery'].includes(r.role)||!text(r.filename,255)||!text(r.author,200)
  ||!text(r.caption,600)||!r.caption.includes(s.source_url)||!r.caption.includes(r.license_url)
  ||!text(r.subject_evidence,600)||!text(r.checked_at,40))return null;
 return {...r,source_id:s.source_id,source_url:s.source_url,provider:s.provider};
}
export function jpegMagic(bytes){return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217;}
export function intakeKey(hash){if(!sha.test(hash))throw Error('invalid hash');return 'photos/sha256/'+hash+'.jpg';}
