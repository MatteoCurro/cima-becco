// Existing worker extension. No arbitrary remote fetch, no approval creation.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import jpeg from 'npm:jpeg-js@0.4.4';
import {approvedSource,uuid,maxBytes,scheduledBatchLimit,mediaAudience,markerAudience,validIntakeBatch,intakeAttemptId,isIntakeIdentity,jpegMagic,intakeKey,targetIdentityMatches} from './commons_photo_contract.mjs';
const issuer='https://token.actions.githubusercontent.com';
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const bucket='atlas-media-private';
const result=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function auth(req:Request){
 const header=req.headers.get('authorization')??'';
 if(!header.startsWith('Bearer ')||header.length>16000)return false;
 try{
  const {payload}=await jwtVerify(header.slice(7),jwks,{issuer,audience:[mediaAudience,markerAudience],algorithms:['RS256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','workflow_sha','event_name']});
  return isIntakeIdentity(payload)?payload:null;
 }catch{return false;}
}
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
// postgres.js infers parameter serializers from PostgreSQL parameter types.
// Bind pre-serialized JSON strings as text before casting to jsonb; otherwise
// a jsonb binding can serialize the string again as a JSON string scalar.
const approvedSql="select source_id,provider,document_kind,content_sha256,source_url,rights_status,reconciliation_status,rights from cima_atlas_v2_private.source_documents where provider in ('wikimedia_commons','camptocamp') and document_kind='editorial_photo_intake' and rights_status='permitted' and reconciliation_status='matched'";
async function readBounded(req:Request,n:number){
 if(!req.body)throw Error('missing body');
 const reader=req.body.getReader(),out=new Uint8Array(n);let offset=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>n)throw Error('oversize body');out.set(value,offset);offset+=value.length;}}finally{await reader.cancel();}
 if(offset!==n)throw Error('size mismatch');return out;
}
// Exact source/body binding and image decoding happen BEFORE touching storage.
// Main mode of the publisher is not accepted here; this token cannot call its actions.
export async function commonsPhotoIntake(req:Request,sql:any,storage:any){
 const identity=await auth(req);if(!identity)return result({error:'unauthorized'},401);
 const event=String(identity.event_name),scheduled=event==='schedule',push=event==='push',claimRequired=scheduled||push,runId=String(identity.run_id);
 const url=new URL(req.url),action=url.searchParams.get('action');
 if(action==='commons-photo-list'){
  const batch=url.searchParams.get('batch')??'';
  if(!validIntakeBatch(event,batch))return result({error:'invalid batch'},400);
  const approved=await sql.begin(async(tx:any)=>{
   // The existing private approval record is never modified. Scheduled dispatch reserves
   // each exact source once by writing a distinct, non-authorizing attempt evidence row.
   // Explicit marker runs are bound to their named batch, with one claim per source/run.
   // Manual dispatch of a named batch also remains available for retries.
   const [release]=await tx.unsafe("select stage_id from cima_atlas_v2_private.release_head where singleton");
   if(!release||release.stage_id)return [];
   if(push){
    // Bind this signed run to the first nonempty batch. Different marker
    // commits have different run IDs and may explicitly retry later.
    await tx.unsafe('select pg_advisory_xact_lock(hashtextextended($1,20270101))',[runId]);
    const [other]=await tx.unsafe("select 1 from cima_atlas_v2_private.source_documents where provider='wikimedia_commons' and document_kind='editorial_photo_intake_attempt' and rights->>'event'='push' and rights->>'run_id'=$1 and (rights->>'batch') is distinct from $2 limit 1",[runId,batch]);
    if(other)throw Error('marker run already bound to another batch');
   }
   const q=approvedSql+" and ($1::text='' or rights->>'batch'=$1)"+
    " and exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) left join cima_cms_private.entries h on h.kind=e.kind and h.atlas_id=e.atlas_id left join cima_atlas_v2_private.release_head rh on rh.singleton left join cima_atlas_v2_private.release_members m on m.export_sha256=rh.active_sha and m.entity_id=e.entity_id left join cima_atlas_v2_private.publication_queue aq on aq.request_id=m.request_id and aq.entity_id=m.entity_id and aq.state='exported' and exists(select 1 from cima_atlas_v2_private.release_members original where original.export_sha256=aq.export_sha256 and original.request_id=aq.request_id and original.entity_id=aq.entity_id and original.public_path is not distinct from m.public_path) where e.entity_id::text=rights->>'entity_id' and e.kind=rights->>'kind' and e.atlas_id=rights->>'atlas_id' and e.path=rights->>'path' and e.publication_state='published' and d.content_md5=rights->>'content_md5' and md5(d.content_md5||':'||d.external_fields::text)=rights->>'base_content_md5' and d.payload->>'photo' is null and ((rights->>'kind'='settlement' and d.payload->>'wikidata'=rights->>'wikidata') or (rights->>'kind'='summit' and d.payload->>'id'=e.atlas_id and d.payload->>'kind'='summit' and d.payload->>'source'='camptocamp' and d.payload->>'sourceUrl'=('https://api.camptocamp.org/waypoints/'||(rights->>'waypoint_id')) and coalesce(nullif(d.payload->'media','null'::jsonb),'[]'::jsonb)='[]'::jsonb) or (rights->>'kind' in ('refuge','bivouac') and d.payload->>'kind'=rights->>'kind' and d.payload->>'id'=rights->>'native_id' and d.payload#>>'{geo,sourceUrl}'=rights->>'native_source_url' and coalesce(nullif(d.payload->'media','null'::jsonb),'[]'::jsonb)='[]'::jsonb)) and (m.request_id is null or (aq.request_id is not null and (m.public_path is null or m.public_path=e.path))) and h.revision_id is not distinct from aq.revision_id and (aq.request_id is null or aq.base_content_md5=md5(d.content_md5||':'||d.external_fields::text)) and cima_atlas_v2_private.editorial_snapshot(e.entity_id)=coalesce(aq.editorial_snapshot,jsonb_build_object('track',null,'photos','[]'::jsonb,'relations','[]'::jsonb)) and not exists(select 1 from cima_atlas_v2_private.entity_assets l where l.entity_id=e.entity_id) and not exists(select 1 from cima_atlas_v2_private.publication_queue pq where pq.entity_id=e.entity_id and pq.state='ready_for_shadow'))"+
    (scheduled?" and not exists(select 1 from cima_atlas_v2_private.source_documents tries where tries.provider='wikimedia_commons' and tries.document_kind='editorial_photo_intake_attempt' and (tries.external_id=cima_atlas_v2_private.source_documents.source_id::text or tries.rights->>'source_id'=cima_atlas_v2_private.source_documents.source_id::text))":"")+
    " order by retrieved_at,source_id limit "+(claimRequired?scheduledBatchLimit:101)+" for update skip locked";
   const rows=await tx.unsafe(q,[batch]);
   if(rows.length>100)throw Error('batch exceeds 100');
   const checked=rows.map(approvedSource);
   if(checked.some((r:any)=>!r))throw Error('invalid approved source');
   if(!claimRequired)return checked;
   const claimed=[];
   for(const r of checked){
    const [a]=await tx.unsafe("insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status) values('wikimedia_commons','editorial_photo_intake_attempt',$1,$2,$3,$4,clock_timestamp(),'IT','restricted',$5::text::jsonb,'held') on conflict(provider,document_kind,external_id,content_sha256) do nothing returning source_id",[intakeAttemptId(r.source_id,event,runId),r.sha256,r.source_url,'intake-attempt:'+r.source_id,JSON.stringify({schema:'cimabecco.commons-photo-intake-attempt.v1',source_id:r.source_id,event,batch:r.batch,run_id:runId})]);
    if(a)claimed.push(r);
   }
   return claimed;
  });
  return result({rows:approved.map((r:any)=>({id:r.source_id,url:r.image_url,sha256:r.sha256,bytes:r.bytes,mime:r.mime}))});
 }
 if(action!=='commons-photo-ingest')return result({error:'action unavailable'},400);
 const id=url.searchParams.get('id')??'';
 if(!uuid.test(id))return result({error:'source id'},400);
 const [source]=await sql.unsafe(approvedSql+' and source_id=$1::uuid',[id]);
 const r=approvedSource(source);
 if(!r)return result({error:'not approved'},404);
 if(claimRequired){const [claim]=await sql.unsafe("select 1 from cima_atlas_v2_private.source_documents where provider='wikimedia_commons' and document_kind='editorial_photo_intake_attempt' and external_id=$1 and content_sha256=$2 and rights->>'run_id'=$3 and ($4::boolean=false or (rights->>'source_id'=$5 and rights->>'batch'=$6 and rights->>'event'='push'))",[intakeAttemptId(r.source_id,event,runId),r.sha256,runId,push,r.source_id,r.batch]);if(!claim)return result({error:'unclaimed source'},403);}
 if(req.headers.get('content-type')!=='image/jpeg'||Number(req.headers.get('content-length'))!==r.bytes||r.bytes>maxBytes)return result({error:'mime/size'},400);
 let bytes:Uint8Array;
 try{bytes=await readBounded(req,r.bytes);if(!jpegMagic(bytes)||await hash(bytes)!==r.sha256)throw Error('checksum');jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:16,maxMemoryUsageInMB:96});}
 catch{return result({error:'invalid image'},400);}
 const key=intakeKey(r.sha256);
 // A read-only early guard avoids orphan uploads for obviously stale targets.
 const [exists]=await sql.unsafe("select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.entity_id=$1::uuid and e.kind=$2 and e.atlas_id=$3 and e.path=$4 and e.publication_state='published' and d.content_md5=$5 and d.payload->>'photo' is null and (($2='settlement' and d.payload->>'wikidata'=$6) or ($2='summit' and d.payload->>'id'=$3 and d.payload->>'kind'='summit' and d.payload->>'source'='camptocamp' and d.payload->>'sourceUrl'=('https://api.camptocamp.org/waypoints/'||$7) and coalesce(nullif(d.payload->'media','null'::jsonb),'[]'::jsonb)='[]'::jsonb) or ($2 in ('refuge','bivouac') and d.payload->>'kind'=$2 and d.payload->>'id'=$8 and d.payload#>>'{geo,sourceUrl}'=$9 and coalesce(nullif(d.payload->'media','null'::jsonb),'[]'::jsonb)='[]'::jsonb)) and not exists(select 1 from cima_atlas_v2_private.entity_assets where entity_id=e.entity_id)",[r.entity_id,r.kind,r.atlas_id,r.path,r.content_md5,r.wikidata??null,r.waypoint_id??null,r.native_id??null,r.native_source_url??null]);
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
  if(!e||e.kind!==r.kind||e.atlas_id!==r.atlas_id||e.path!==r.path||e.publication_state!=='published'||e.content_md5!==r.content_md5||!targetIdentityMatches(r,e.payload)||e.base_md5!==r.base_content_md5)return {state:'skipped',reason:'target changed'};
  const [head]=await tx.unsafe("select active_sha,stage_id from cima_atlas_v2_private.release_head where singleton for share");
  if(!head||head.stage_id)return {state:'skipped',reason:'release staged'};
  const [pending]=await tx.unsafe("select 1 from cima_atlas_v2_private.publication_queue where entity_id=$1::uuid and state='ready_for_shadow' limit 1",[r.entity_id]);
  if(pending)return {state:'skipped',reason:'existing pending publication'};
  const [existing]=await tx.unsafe("select 1 from cima_atlas_v2_private.entity_assets where entity_id=$1::uuid limit 1",[r.entity_id]);
  if(existing)return {state:'skipped',reason:'existing media'};
  // A NULL public_path is an existing published dossier overlay. Cumulative active
  // releases carry unchanged members forward; the original exported request must
  // still have its exact historical membership (same request, entity and path).
  const [active]=await tx.unsafe("select m.public_path,q.request_id,q.revision_id,q.base_content_md5,q.editorial_snapshot from cima_atlas_v2_private.release_members m left join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id and q.entity_id=m.entity_id and q.state='exported' and exists(select 1 from cima_atlas_v2_private.release_members original where original.export_sha256=q.export_sha256 and original.request_id=q.request_id and original.entity_id=q.entity_id and original.public_path is not distinct from m.public_path) where m.export_sha256=$1 and m.entity_id=$2::uuid",[head.active_sha,r.entity_id]);
  if(active&&(!active.request_id||(active.public_path!==null&&active.public_path!==e.path)))return {state:'skipped',reason:'invalid active membership'};
  // An unsubmitted CMS text edit or another editorial change must NEVER be published with this photo.
  if((e.head_revision??null)!==(active?.revision_id??null)||(active&&active.base_content_md5!==e.base_md5))return {state:'skipped',reason:'unpublished CMS revision or changed base'};
  const [same]=await tx.unsafe("select cima_atlas_v2_private.editorial_snapshot($1::uuid)=$2::text::jsonb as same",[r.entity_id,JSON.stringify(active?.editorial_snapshot??{track:null,photos:[],relations:[]})]);
  if(!same?.same)return {state:'skipped',reason:'other pending editorial changes'};
  const [obj]=await tx.unsafe("select 1 from storage.objects where bucket_id='atlas-media-private' and name=$1 and metadata->>'mimetype'=$2 and (metadata->>'size')::bigint=$3",[key,r.mime,r.bytes]);
  if(!obj)throw Error('missing storage object');
  const metadata={bucket,stored_bytes:r.bytes,mime:r.mime,hash_status:'server_verified',source_id:r.source_id};
  await tx.unsafe("insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values($1,'photo',$2,$3::text::jsonb) on conflict(storage_key) do nothing",[key,r.sha256,JSON.stringify(metadata)]);
  const [a]=await tx.unsafe("select asset_id from cima_atlas_v2_private.assets where storage_key=$1 and sha256=$2 and asset_kind='photo' and metadata->>'bucket'=$3 and metadata->>'mime'=$4 and (metadata->>'stored_bytes')::bigint=$5",[key,r.sha256,bucket,r.mime,r.bytes]);
  if(!a)throw Error('asset mismatch');
  const resized=new URL(r.image_url).pathname.includes('/thumb/');
  // Approval caption is private evidence, not the public photographic caption.
  const editorial={original_name:r.photo_title??r.filename,author:r.author,license:r.license,caption:'',attribution_evidence:r.caption,source_id:r.source_id,source_url:r.source_url,license_url:r.license_url,changes:resized?'Immagine ridimensionata (anteprima Wikimedia).':null,created_at:new Date().toISOString(),intake:r.provider==='camptocamp'?'verified_camptocamp_oidc':'verified_commons_oidc',publication_state:'candidate'};
  await tx.unsafe("insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position,editorial_metadata) values($1::uuid,$2::uuid,$3,0,$4::text::jsonb)",[r.entity_id,a.asset_id,r.role,JSON.stringify(editorial)]);
  // Existing triggers freeze projection specs and editorial snapshot. No fabricated user identity.
  const [q]=await tx.unsafe("insert into cima_atlas_v2_private.publication_queue(entity_id,revision_id,base_content_md5,state,requested_by) values($1::uuid,$2::uuid,$3,'ready_for_shadow',null) returning request_id",[r.entity_id,e.head_revision,e.base_md5]);
  return {state:'queued',request_id:q.request_id};
 });
 return result(output,output.state==='queued'?200:409);
}
