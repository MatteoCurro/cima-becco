// Existing worker extension. No arbitrary remote fetch, no approval creation.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import jpeg from 'npm:jpeg-js@0.4.4';
import {approvedSource,batchPattern,uuid,maxBytes,mediaAudience,isIntakeIdentity,jpegMagic,intakeKey} from './commons_photo_contract.mjs';
const issuer='https://token.actions.githubusercontent.com';
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const bucket='atlas-media-private';
const result=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function auth(req:Request){
 const header=req.headers.get('authorization')??'';
 if(!header.startsWith('Bearer ')||header.length>16000)return false;
 try{
  const {payload}=await jwtVerify(header.slice(7),jwks,{issuer,audience:mediaAudience,algorithms:['RS256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','workflow_sha','event_name']});
  return isIntakeIdentity(payload);
 }catch{return false;}
}
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const approvedSql="select source_id,provider,document_kind,content_sha256,source_url,rights_status,reconciliation_status,rights from cima_atlas_v2_private.source_documents where provider='wikimedia_commons' and document_kind='editorial_photo_intake' and rights_status='permitted' and reconciliation_status='matched'";
async function readBounded(req:Request,n:number){
 if(!req.body)throw Error('missing body');
 const reader=req.body.getReader(),out=new Uint8Array(n);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>n)throw Error('oversize body');out.set(value,offset);offset+=value.length;}}finally{await reader.cancel();}
 if(offset!==n)throw Error('size mismatch');return out;
}
// Exact source/body binding and image decoding happen BEFORE touching storage.
// Main mode of the publisher is not accepted here; this token cannot call its actions.
export async function commonsPhotoIntake(req:Request,sql:any,storage:any){
 if(!await auth(req))return result({error:'unauthorized'},401);
 const url=new URL(req.url),action=url.searchParams.get('action');
 if(action==='commons-photo-list'){
  const batch=url.searchParams.get('batch')??'';
  if(!batchPattern.test(batch))return result({error:'invalid batch'},400);
  const rows=await sql.unsafe(approvedSql+" and rights->>'batch'=$1 and not exists(select 1 from cima_atlas_v2_private.entity_assets l where l.entity_id::text=rights->>'entity_id') order by source_id limit 101",[batch]);
  if(rows.length>100)return result({error:'batch exceeds 100'},409);
  const approved=rows.map(approvedSource);
  if(approved.some((r:any)=>!r))return result({error:'invalid approved source'},409);
  return result({rows:approved.map((r:any)=>({id:r.source_id,url:r.image_url,sha256:r.sha256,bytes:r.bytes,mime:r.mime}))});
 }
 if(action!=='commons-photo-ingest')return result({error:'action unavailable'},400);
 const id=url.searchParams.get('id')??'';
 if(!uuid.test(id))return result({error:'source id'},400);
 const [source]=await sql.unsafe(approvedSql+' and source_id=$1::uuid',[id]);
 const r=approvedSource(source);
 if(!r)return result({error:'not approved'},404);
 if(req.headers.get('content-type')!=='image/jpeg'||Number(req.headers.get('content-length'))!==r.bytes||r.bytes>maxBytes)return result({error:'mime/size'},400);
 let bytes:Uint8Array;
 try{bytes=await readBounded(req,r.bytes);if(!jpegMagic(bytes)||await hash(bytes)!==r.sha256)throw Error('checksum');jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:16,maxMemoryUsageInMB:96});}
 catch{return result({error:'invalid image'},400);}
 const key=intakeKey(r.sha256);
 // A read-only early guard avoids orphan uploads for obviously stale targets.
 const [exists]=await sql.unsafe("select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=$1::uuid and e.kind=$2 and e.atlas_id=$3 and e.path=$4 and e.publication_state='published' and d.content_md5=$5 and d.payload->>'wikidata'=$6 and d.payload->>'photo' is null and not exists(select 1 from cima_atlas_v2_private.entity_assets where entity_id=e.entity_id)",[r.entity_id,r.kind,r.atlas_id,r.path,r.content_md5,r.wikidata]);
 if(!exists)return result({state:'skipped',reason:'target changed or media present'},409);
 const info=await storage.getBucket(bucket);
 if(info.error||info.data?.public!==false)return result({error:'private archive unavailable'},503);
 const store=storage.from(bucket);
 await store.upload(key,bytes,{contentType:r.mime,upsert:false,cacheControl:'3600'});
 const verified=await store.download(key);
 if(verified.error||!verified.data||verified.data.size!==r.bytes||await hash(new Uint8Array(await verified.data.arrayBuffer()))!==r.sha256)return result({error:'archive integrity'},503);
 // Same release and entity locks as existing CMS; never supersede pending edits.
 const output=await sql.begin(async(tx:any)=>{
  await tx.unsafe('select pg_advisory_xact_lock(45320261211)');
  await tx.unsafe("select pg_advisory_xact_lock(hashtextextended($1,5491))",[r.kind+':'+r.atlas_id]);
  const [fresh]=await tx.unsafe(approvedSql+' and source_id=$1::uuid for share',[id]);
  if(JSON.stringify(approvedSource(fresh))!==JSON.stringify(r))return {state:'skipped',reason:'approval changed'};
  const [e]=await tx.unsafe("select e.entity_id,e.kind,e.atlas_id,e.path,e.publication_state,d.content_md5,d.payload,md5(d.content_md5||':'||d.external_fields::text) as base_md5,h.revision_id as head_revision from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id where e.entity_id=$1::uuid for update of e,d",[r.entity_id]);
  if(!e||e.kind!==r.kind||e.atlas_id!==r.atlas_id||e.path!==r.path||e.publication_state!=='published'||e.content_md5!==r.content_md5||e.payload.wikidata!==r.wikidata||e.payload.photo||e.base_md5!==r.base_content_md5)return {state:'skipped',reason:'target changed'};
  const [head]=await tx.unsafe("select active_sha,stage_id from cima_atlas_v2_private.release_head where singleton for share");
  if(!head||head.stage_id)return {state:'skipped',reason:'release staged'};
  const [pending]=await tx.unsafe("select 1 from cima_atlas_v2_private.publication_queue where entity_id=$1::uuid and state='ready_for_shadow' limit 1",[r.entity_id]);
  if(pending)return {state:'skipped',reason:'existing pending publication'};
  const [existing]=await tx.unsafe("select 1 from cima_atlas_v2_private.entity_assets where entity_id=$1::uuid limit 1",[r.entity_id]);
  if(existing)return {state:'skipped',reason:'existing media'};
  const [active]=await tx.unsafe("select q.revision_id,q.base_content_md5,q.editorial_snapshot from cima_atlas_v2_private.release_members m join cima_atlas_v2_private.publication_queue q using(request_id) where m.export_sha256=$1 and m.entity_id=$2::uuid and m.public_path is not null",[head.active_sha,r.entity_id]);
  // An unsubmitted CMS text edit or another editorial change must NEVER be published with this photo.
  if((e.head_revision??null)!==(active?.revision_id??null)||(active&&active.base_content_md5!==e.base_md5))return {state:'skipped',reason:'unpublished CMS revision or changed base'};
  const [same]=await tx.unsafe("select cima_atlas_v2_private.editorial_snapshot($1::uuid)=$2::jsonb as same",[r.entity_id,JSON.stringify(active?.editorial_snapshot??{track:null,photos:[],relations:[]})]);
  if(!same?.same)return {state:'skipped',reason:'other pending editorial changes'};
  const [obj]=await tx.unsafe("select 1 from storage.objects where bucket_id='atlas-media-private' and name=$1 and metadata->>'mimetype'=$2 and (metadata->>'size')::bigint=$3",[key,r.mime,r.bytes]);
  if(!obj)throw Error('missing storage object');
  const metadata={bucket,stored_bytes:r.bytes,mime:r.mime,hash_status:'server_verified',source_id:r.source_id};
  await tx.unsafe("insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values($1,'photo',$2,$3::jsonb) on conflict(storage_key) do nothing",[key,r.sha256,JSON.stringify(metadata)]);
  const [a]=await tx.unsafe("select asset_id from cima_atlas_v2_private.assets where storage_key=$1 and sha256=$2 and asset_kind='photo' and metadata->>'bucket'=$3 and metadata->>'mime'=$4 and (metadata->>'stored_bytes')::bigint=$5",[key,r.sha256,bucket,r.mime,r.bytes]);
  if(!a)throw Error('asset mismatch');
  const editorial={original_name:r.filename,author:r.author,license:r.license,caption:r.caption,source_id:r.source_id,source_url:r.source_url,license_url:r.license_url,created_at:new Date().toISOString(),intake:'verified_commons_oidc',publication_state:'candidate'};
  await tx.unsafe("insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position,editorial_metadata) values($1::uuid,$2::uuid,$3,0,$4::jsonb)",[r.entity_id,a.asset_id,r.role,JSON.stringify(editorial)]);
  // Existing triggers freeze projection specs and editorial snapshot. No fabricated user identity.
  const [q]=await tx.unsafe("insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by) values($1::uuid,$2::uuid,$3,'ready_for_shadow',null) returning request_id",[r.entity_id,e.head_revision,e.base_md5]);
  return {state:'queued',request_id:q.request_id};
 });
 return result(output,output.state==='queued'?200:409);
}
