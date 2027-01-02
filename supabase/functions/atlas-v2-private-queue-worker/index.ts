// Private shadow worker. No public deploy, no unrestricted database API.
// Candidate acceptance uses an exact expiring commit; after integration only
// owner-controlled main/manual workflow can export queued private revisions.
import {commonsPhotoIntake} from './commons_photo_intake.ts';
import {buildStageMembersFromProof,jsonArrayParameter} from './stage_members.ts';
import {decodeStagePack,StagePackSizeError,MAX_STAGE_GZIP_BYTES,matchesStageFingerprint,exactStageIdentityMap,matchesLockedIdentityKeys} from './stage_store_contract.mjs';
import {resolveRouteSource} from './route_source.ts';
import {archiveKey,proofKey,deriveStageProof,validStoredStageProof,MAX_STAGE_PROOF_BYTES,MAX_STAGE_PROOF_GZIP_BYTES} from './stage_proof_contract.mjs';
import {routeSourceHeader} from './route_source_contract.mjs';
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const repo='MatteoCurro/cima-becco',repoId='1474210281',branch='refs/heads/feat/atlas-v2-coverage-history';
const pin='__PINNED_COMMIT__',expiry=Date.parse('2026-12-09T15:30:00Z');
const immutableSubject='repo:MatteoCurro@2512798/cima-becco@1474210281';
const legacySubject='repo:'+repo;
const validSubject=(p:any,context:string)=>[legacySubject+':'+context,immutableSubject+':'+context].includes(String(p.sub));
const issuer='https://token.actions.githubusercontent.com',audience='cimabecco-atlas-private-queue-v1';
const workflow=repo+'/.github/workflows/atlas-v2-private-queue-worker.yml@';
const deployWorkflow=repo+'/.github/workflows/deploy.yml@';
const baseline='76b6fd8f1d468e1c94fd63352e5fc26799666edd';
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,idle_timeout:15,connect_timeout:10});
const storage=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
const bucket='atlas-tracks-private',uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const digest=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
async function authorize(req:Request){
 const h=req.headers.get('authorization')??'';
 if(!h.startsWith('Bearer ')||h.length>16000)return null;
 try{
  const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','workflow_sha','event_name']});
  if(p.repository!==repo||p.repository_id!==repoId||p.workflow_sha!==p.sha||![workflow+p.ref,deployWorkflow+p.ref].includes(String(p.workflow_ref)))return null;
  if(p.workflow_ref===workflow+p.ref&&p.ref===branch&&p.sha===pin&&/^[a-f0-9]{40}$/.test(pin)&&p.event_name==='push'&&Date.now()<expiry)return 'acceptance';
  if(p.ref==='refs/heads/main'&&((p.workflow_ref===workflow+p.ref&&p.event_name==='workflow_dispatch')||(p.workflow_ref===deployWorkflow+p.ref&&['push','schedule','workflow_dispatch'].includes(String(p.event_name))))&&(validSubject(p,'ref:refs/heads/main')||validSubject(p,'environment:github-pages')))return 'main';
  return null;
 }catch{return null;}
}
async function fingerprint(tx:any,includeIdentities=false){
 const [p]=await tx.unsafe("select count(*)::int as count,md5(coalesce(string_agg(e.entity_id::text||':'||e.kind||':'||e.atlas_id||':'||d.content_md5||':'||md5(d.external_fields::text)||':'||coalesce(d.source_path,'')||':'||coalesce(d.source_pointer,'')||':'||coalesce(d.source_blob_sha,''),',' order by e.entity_id),'')) as digest from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.publication_state='published' and not exists(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=e.entity_id and m.public_path is not null)");
 const [q]=await tx.unsafe("select count(*)::int as count,count(*) filter(where queue_state='ready_for_shadow')::int as pending,count(*) filter(where not snapshot_valid)::int as invalid,md5(coalesce(string_agg(request_id::text||':'||coalesce(revision_id::text,'')||':'||base_content_md5||':'||queue_state||':'||md5(queued_content::text)||':'||md5(queued_fields::text)||':'||coalesce(md5(specs::text),'missing')||':'||coalesce(md5(editorial_snapshot::text),'missing')||':'||snapshot_valid::text,',' order by request_id),'')) as digest"+(includeIdentities?",coalesce(jsonb_agg(jsonb_build_object('request_id',q.request_id,'entity_id',q.entity_id,'revision_id',q.revision_id,'base_content_md5',q.base_content_md5,'queue_state',q.queue_state,'kind',q.kind,'atlas_id',q.atlas_id,'path',q.path,'publication_state',case when q.kind='person' and exists(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=q.entity_id and m.public_path is not null) then 'draft' else q.publication_state end) order by q.request_id),'[]'::jsonb) as identities":"")+" from cima_atlas_v2_private.publication_queue_effective_v1 q");
 return {count:p.count,digest:p.digest,queued:q.pending,effective:q.count,invalid:q.invalid,queueDigest:q.digest,...(includeIdentities?{identities:q.identities}:{})};
}
const selectRequests="select jsonb_build_object('schema','cimabecco.atlas-publication-request.v1','request_id',q.request_id,'entity_id',q.entity_id,'revision_id',q.revision_id,'base_content_md5',q.base_content_md5,'queue_state',q.queue_state,'kind',q.kind,'atlas_id',q.atlas_id,'path',q.path,'historical_public_path',(select m.public_path from cima_atlas_v2_private.release_members m where m.entity_id=q.entity_id and m.public_path is not null order by m.export_sha256 limit 1),'active_route_public_path',case when q.kind in ('ski_tour','alpine_route','itinerary') and q.revision_id is not null then (select m.public_path from cima_atlas_v2_private.release_members m join cima_atlas_v2_private.release_head h on h.active_sha=m.export_sha256 where h.singleton and m.entity_id=q.entity_id and m.public_path is not null) else null end,'historical_summit_paths',case when q.kind='summit' and q.request_id=(select x.request_id from cima_atlas_v2_private.publication_queue_effective_v1 x where x.kind='summit' order by x.request_id limit 1) then (select coalesce(jsonb_agg(jsonb_build_object('entity_id',r.entity_id,'path',r.public_path)),'[]'::jsonb) from (select distinct m.entity_id,m.public_path from cima_atlas_v2_private.release_members m join public.cima_atlas_entities e using(entity_id) where e.kind='summit' and m.public_path is not null) r) else '[]'::jsonb end,'publication_state',case when q.kind='person' and exists(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=q.entity_id and m.public_path is not null) then 'draft' else q.publication_state end,'payload',q.payload,'external_fields',q.external_fields,'content_md5',q.content_md5,'source_path',q.source_path,'source_pointer',q.source_pointer,'source_blob_sha',q.source_blob_sha,'queued_content',q.queued_content,'queued_fields',q.queued_fields,'specs',q.specs,'editorial_snapshot',q.editorial_snapshot,'requested_at',q.requested_at) as bundle from cima_atlas_v2_private.publication_queue_effective_v1 q where q.request_id>$1::uuid order by q.request_id limit 100";
const selectRawIdentities="select q.request_id,q.entity_id,q.revision_id,q.base_content_md5,q.state as queue_state,e.kind,e.atlas_id,e.path from cima_atlas_v2_private.publication_queue q join public.cima_atlas_entities e using(entity_id) where q.request_id=any($1::uuid[]) order by q.request_id";
async function archiveStagePack(key:string,raw:Uint8Array,sha:string){
 const b=await storage.getBucket(bucket);if(b.error||b.data?.public!==false)return false;
 const store=storage.from(bucket);await store.upload(key,raw,{contentType:'application/gzip',upsert:false,cacheControl:'3600'});
 const check=await store.download(key);
 return !check.error&&Boolean(check.data)&&await digest(new Uint8Array(await check.data!.arrayBuffer()))===sha;
}
async function readPrivateStageObject(key:string,sha:string,limit:number){
 const b=await storage.getBucket(bucket);if(b.error||b.data?.public!==false)return null;
 const result=await storage.from(bucket).download(key);
 if(result.error||!result.data||result.data.size<1||result.data.size>limit)return null;
 const bytes=new Uint8Array(await result.data.arrayBuffer());
 return await digest(bytes)===sha?bytes:null;
}
async function verifyPrivateStageArchive(key:string,sha:string,size:number){
 const bytes=await readPrivateStageObject(key,sha,MAX_STAGE_GZIP_BYTES);
 return bytes!==null&&bytes.length===size;
}
async function writePrivateStageProof(key:string,bytes:Uint8Array,sha:string){
 const b=await storage.getBucket(bucket);if(b.error||b.data?.public!==false)return false;
 await storage.from(bucket).upload(key,bytes,{contentType:'application/gzip',upsert:false,cacheControl:'3600'});
 const saved=await readPrivateStageObject(key,sha,MAX_STAGE_PROOF_GZIP_BYTES);
 return saved!==null&&saved.length===bytes.length;
}
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method'},405);
 const intakeAction=new URL(req.url).searchParams.get('action');
 if(intakeAction==='commons-photo-list'||intakeAction==='commons-photo-ingest'){
  try{return await commonsPhotoIntake(req,sql,storage);}catch{console.error('Commons photo intake failed');return json({error:'intake failed'},500);}
 }
 const mode=await authorize(req);if(!mode)return json({error:'unauthorized'},401);
 try{
 const action=new URL(req.url).searchParams.get('action')??'';
 if(action==='fingerprint')return json(await fingerprint(sql));

 // Identity-only export for the canonical public relation read-model.
 // The SQL view is private. This endpoint requires trusted GitHub main OIDC.
 // Never export historical evidence JSON, drafts as public links or source media.
 if(action==='relations-fingerprint'&&mode==='main'){
  const [r]=await sql.unsafe("select count(*)::int as count,md5(coalesce(string_agg(from_entity_id::text||':'||to_entity_id::text||':'||relation_type||':'||coalesce(source_path,'')||':'||coalesce(target_path,'')||':'||review_state||':'||coalesce(evidence_method,'')||':'||coalesce(evidence_status,''),',' order by from_entity_id,to_entity_id,relation_type),'')) as digest from cima_atlas_v2_private.relation_reconciliation_v1");
  return json({schema:'cimabecco.atlas-relations-fingerprint.v1',count:r.count,digest:r.digest});
 }
 if(action==='relations-page'&&mode==='main'){
  const {cursor}=await req.json();
  if(!cursor||typeof cursor!=='object'||!uuid.test(cursor.from??'')||!uuid.test(cursor.to??'')||typeof cursor.type!=='string'||cursor.type.length>64)return json({error:'cursor'},400);
  const rows=await sql.unsafe("select v.from_entity_id as source_entity_id,v.to_entity_id as target_entity_id,v.relation_type,v.source_kind,v.target_kind,v.source_path,v.target_path,v.source_publication_state,v.target_publication_state,v.review_state,v.evidence_method,v.evidence_status,a.atlas_id as source_id,b.atlas_id as target_id from cima_atlas_v2_private.relation_reconciliation_v1 v join public.cima_atlas_entities a on a.entity_id=v.from_entity_id join public.cima_atlas_entities b on b.entity_id=v.to_entity_id where (v.from_entity_id,v.to_entity_id,v.relation_type)>($1::uuid,$2::uuid,$3::text) order by v.from_entity_id,v.to_entity_id,v.relation_type limit 500",[cursor.from,cursor.to,cursor.type]);
  return json({rows});
 }
 if(action==='release-state'&&mode==='main'){
  const [h]=await sql.unsafe("select active_sha,staged_sha,stage_id,stage_kind from cima_atlas_v2_private.release_head where singleton");
  const [q]=await sql.unsafe("select count(*)::int as pending from cima_atlas_v2_private.publication_queue where state='ready_for_shadow'");
  const rollback_removed=h.stage_id&&h.stage_kind==='rollback'?await sql.unsafe(
   "select m.public_path as path,e.kind,e.atlas_id as id from cima_atlas_v2_private.release_members m join public.cima_atlas_entities e using(entity_id) where m.export_sha256=$1 and m.public_path is not null and e.kind<>'person' and not exists(select 1 from cima_atlas_v2_private.release_members n where n.export_sha256=$2 and n.entity_id=m.entity_id and n.public_path is not null) order by m.public_path",
   [h.active_sha,h.staged_sha]):[];
  return json({...h,pending:q.pending,rollback_removed});
 }
 if(action==='release-pack'&&mode==='main'){
  const [h]=await sql.unsafe("select active_sha,staged_sha,stage_id from cima_atlas_v2_private.release_head where singleton");
  const target=h.stage_id?h.staged_sha:h.active_sha;
  if(!target)return json({sha256:null});
  const [r]=await sql.unsafe("select storage_key from cima_atlas_v2_private.publication_exports where sha256=$1",[target]);
  const result=await storage.from(bucket).download(r.storage_key);
  if(result.error||!result.data)return json({error:'release archive unavailable'},500);
  const bytes=new Uint8Array(await result.data.arrayBuffer());if(await digest(bytes)!==target)return json({error:'release hash mismatch'},500);
  return new Response(bytes,{headers:{'Content-Type':'application/gzip','X-Atlas-Release-Sha256':target,'Cache-Control':'no-store'}});
 }
 if(action==='activate'&&mode==='main'){
  // No activation from the private worker workflow. Re-verify deploy workflow identity.
  const h=req.headers.get('authorization')??'';
  const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256']});
  if(p.workflow_ref!==deployWorkflow+'refs/heads/main'||!validSubject(p,'environment:github-pages'))return json({error:'deploy environment required'},403);
  const {stage_id,sha256}=await req.json();
  if(!uuid.test(stage_id??'')||(sha256!==null&&!/^[a-f0-9]{64}$/.test(sha256??''))||!/^\d+$/.test(String(p.run_id??'')))return json({error:'invalid activation'},400);
  const [r]=await sql.unsafe("select cima_atlas_v2_private.activate_release($1::uuid,$2,$3) as result",[stage_id,sha256,String(p.run_id)]);
  return json(r.result);
 }
 if(action==='page'){
  const {cursor}=await req.json();if(typeof cursor!=='string'||!uuid.test(cursor))return json({error:'cursor'},400);
  const rows=await sql.unsafe("select e.entity_id,e.kind,e.atlas_id,e.path,e.publication_state,d.payload,d.external_fields,d.content_md5,d.source_path,d.source_pointer,d.source_blob_sha from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.publication_state='published' and not exists(select 1 from cima_atlas_v2_private.release_members m where m.entity_id=e.entity_id and m.public_path is not null) and e.entity_id>$1::uuid order by e.entity_id limit 500",[cursor]);
  return json({rows});
 }
 if(action==='requests'&&mode==='main'){
  const {cursor}=await req.json();if(typeof cursor!=='string'||!uuid.test(cursor))return json({error:'cursor'},400);
  const rows=await sql.unsafe(selectRequests,[cursor]);
  return json({requests:rows.map((r:any)=>r.bundle)});
 }
 if(action==='acceptance'&&mode==='acceptance'){
  const [r]=await sql.unsafe("select e.entity_id,e.kind,e.atlas_id,e.path,e.publication_state,d.payload,d.external_fields,d.content_md5,d.source_path,d.source_pointer,d.source_blob_sha,md5(d.content_md5||':'||d.external_fields::text) as base_content_md5,(select jsonb_agg(to_jsonb(s) order by s.field_key) from cima_cms_private.atlas_v2_field_specs(e.kind,e.atlas_id) s) as specs from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='trail' and e.atlas_id='osm-hiking-10410325' and e.publication_state='published'");
  if(!r)return json({error:'acceptance record unavailable'},409);
  return json({request:{...r,schema:'cimabecco.atlas-publication-request.v1',request_id:'12345678-0000-4000-8000-000000000001',revision_id:'12345678-0000-4000-8000-000000000002',queued_content:{},queued_fields:{'fact:operator':'CMS shadow acceptance only'}}});
 }
 if(action==='route-source'&&mode==='main'){
  const {request_id}=await req.json();
  if(typeof request_id!=='string'||!uuid.test(request_id))return json({error:'request'},400);
  const p=await resolveRouteSource(sql,request_id);
  if(!p)return json({error:'route source unavailable'},404);
  const f=await storage.from(bucket).download(p.key);
  if(f.error||!f.data)return json({error:'route source unavailable'},404);
  const bytes=new Uint8Array(await f.data.arrayBuffer());
  if(bytes.length!==p.stored_bytes||await digest(bytes)!==p.stored_sha256)return json({error:'route source integrity'},409);
  return new Response(bytes,{headers:{'Content-Type':'application/gzip','Cache-Control':'no-store','X-Atlas-Route-Source':routeSourceHeader(p)}});
 }
 if(action==='track'&&mode==='main'){
  const {sha256}=await req.json();if(typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))return json({error:'hash'},400);
  const [p]=await sql.unsafe("select editorial_snapshot#>>'{track,key}' as key,(editorial_snapshot#>>'{track,bytes}')::int as bytes from cima_atlas_v2_private.publication_queue_effective_v1 where snapshot_valid and editorial_snapshot#>>'{track,sha256}'=$1 limit 1",[sha256]);
  if(!p||p.key!=='editorial-gpx/sha256/'+sha256+'.gpx'||p.bytes>8388608)return json({error:'track unavailable'},404);
  const info=await storage.getBucket(bucket);if(info.error||info.data?.public!==false)return json({error:'archive unavailable'},500);
  const f=await storage.from(bucket).download(p.key);if(f.error||!f.data)return json({error:'track unavailable'},404);
  const bytes=new Uint8Array(await f.data.arrayBuffer());if(bytes.length!==p.bytes||await digest(bytes)!==sha256)return json({error:'track integrity'},409);
  return new Response(bytes,{headers:{'Content-Type':'application/gpx+xml','Cache-Control':'no-store'}});
 }
 if(action==='photo'&&mode==='main'){
  const {sha256,export_sha256}=await req.json();if(typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))return json({error:'hash'},400);
  const [p]=export_sha256?await sql.unsafe("select x->>'key' as key,x->>'mime' as mime,(x->>'bytes')::int as bytes from cima_atlas_v2_private.release_head h join cima_atlas_v2_private.release_members m on m.export_sha256=case when h.stage_id is null then h.active_sha else h.staged_sha end join cima_atlas_v2_private.publication_queue q on q.request_id=m.request_id cross join lateral jsonb_array_elements(q.editorial_snapshot->'photos') x where m.export_sha256=$2 and x->>'sha256'=$1 limit 1",[sha256,export_sha256]):await sql.unsafe("select x->>'key' as key,x->>'mime' as mime,(x->>'bytes')::int as bytes from cima_atlas_v2_private.publication_queue_effective_v1 q cross join lateral jsonb_array_elements(q.editorial_snapshot->'photos') x where q.snapshot_valid and x->>'sha256'=$1 limit 1",[sha256]);
  if(!p||!/^photos\/sha256\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(p.key)||!p.key.includes(sha256)||p.bytes>8388608)return json({error:'photo unavailable'},404);
  const bucketInfo=await storage.getBucket('atlas-media-private');if(bucketInfo.error||bucketInfo.data?.public!==false)return json({error:'archive unavailable'},500);
  const f=await storage.from('atlas-media-private').download(p.key);if(f.error||!f.data)return json({error:'photo unavailable'},404);
  const bytes=new Uint8Array(await f.data.arrayBuffer());if(bytes.length!==p.bytes||await digest(bytes)!==sha256)return json({error:'photo integrity'},409);
  return new Response(bytes,{headers:{'Content-Type':p.mime,'Cache-Control':'no-store'}});
 }
 // Trusted main OIDC only. The archive SHA remains the historic export
 // identity. Archive/proof objects are private, immutable and do not stage
 // anything; only the last action changes publication state under locks.
 if(action==='store-archive'&&mode==='main'){
  const n=Number(req.headers.get('content-length'));if(!Number.isInteger(n)||n<1||n>MAX_STAGE_GZIP_BYTES)return json({error:'size'},413);
  const raw=new Uint8Array(await req.arrayBuffer());if(raw.length!==n)return json({error:'size'},400);
  const sha=await digest(raw),key=archiveKey(sha);
  if(!await archiveStagePack(key,raw,sha))return json({error:'private archive integrity'},500);
  return json({sha256:sha,stored_bytes:n,archived:true,published:false});
 }
 if(action==='store-proof'&&mode==='main'){
  const {sha256:sha}=await req.json();
  if(typeof sha!=='string'||!/^[a-f0-9]{64}$/.test(sha))return json({error:'hash'},400);
  const raw=await readPrivateStageObject(archiveKey(sha),sha,MAX_STAGE_GZIP_BYTES);
  if(!raw)return json({error:'private archive integrity'},409);
  let proof:any;
  try{proof=deriveStageProof(await decodeStagePack(raw),sha,raw.length,baseline);}
  catch(e){return json({error:e instanceof StagePackSizeError?'size':'invalid candidate'},e instanceof StagePackSizeError?413:400);}
  const decoded=new TextEncoder().encode(JSON.stringify(proof));
  if(decoded.length>MAX_STAGE_PROOF_BYTES)return json({error:'proof size'},413);
  const bytes=new Uint8Array(await new Response(new Blob([decoded]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  if(bytes.length>MAX_STAGE_PROOF_GZIP_BYTES)return json({error:'proof size'},413);
  const proofSha=await digest(bytes);
  if(!await writePrivateStageProof(proofKey(sha),bytes,proofSha))return json({error:'private proof integrity'},409);
  return json({sha256:sha,proof_sha256:proofSha,proved:true,published:false});
 }
 if(action==='store-finalize'&&mode==='main'){
  const {sha256:sha,proof_sha256:proofSha}=await req.json();
  if(typeof sha!=='string'||!/^[a-f0-9]{64}$/.test(sha)||typeof proofSha!=='string'||!/^[a-f0-9]{64}$/.test(proofSha))return json({error:'hash'},400);
  const key=archiveKey(sha);
  let proof:any;
  try{
   const proofBytes=await readPrivateStageObject(proofKey(sha),proofSha,MAX_STAGE_PROOF_GZIP_BYTES);
   if(!proofBytes)return json({error:'private proof integrity'},409);
   proof=await decodeStagePack(proofBytes,MAX_STAGE_PROOF_BYTES);
  }catch{return json({error:'invalid proof'},409);}
  if(!validStoredStageProof(proof,sha,baseline))return json({error:'invalid proof'},409);
  // Reverify original archive bytes before finalization. Never parse full
  // datasets in this action. Existing immutable restore/rollback stays raw.
  if(!await verifyPrivateStageArchive(key,sha,proof.stored_bytes))return json({error:'private archive integrity'},409);
  const {requests,snapshot}=proof;
  const result=await sql.begin(async(tx:any)=>{
   await tx.unsafe('select pg_advisory_xact_lock(45320261211)');
   const [head]=await tx.unsafe('select stage_id,staged_sha,stage_kind from cima_atlas_v2_private.release_head where singleton for update');
   const verifyExport=async()=>{
    const [existing]=await tx.unsafe('select storage_key,baseline_commit,snapshot_digest,request_count,changed_files,stored_bytes from cima_atlas_v2_private.publication_exports where sha256=$1 for share',[sha]);
    if(!existing||existing.storage_key!==key||existing.baseline_commit!==baseline||existing.snapshot_digest!==snapshot.digest||
      Number(existing.request_count)!==proof.request_count||Number(existing.changed_files)!==proof.changed_file_count||Number(existing.stored_bytes)!==proof.stored_bytes)throw Error('Immutable export metadata differs');
   };
   if(head.stage_id){
    if(head.staged_sha!==sha||head.stage_kind!=='publish')throw Error('another release staged');
    // A previous response may have been lost after the atomic commit. Recover
    // only this already-staged publication and exact immutable membership.
    await verifyExport();
    const [actual]=await tx.unsafe("with wanted as (select * from jsonb_to_recordset($2::jsonb) as w(request_id uuid,entity_id uuid,public_path text)) select (select count(*)::int from cima_atlas_v2_private.release_members where export_sha256=$1) as count,(select count(*)::int from wanted w join cima_atlas_v2_private.release_members m on m.export_sha256=$1 and m.request_id=w.request_id and m.entity_id=w.entity_id and m.public_path is not distinct from w.public_path) as matched",[sha,jsonArrayParameter(tx,requests.map((q:any)=>({request_id:q.request_id,entity_id:q.entity_id,public_path:q.new_identity?q.public_path:null})))]);
    if(actual.count!==proof.request_count||actual.matched!==proof.request_count)throw Error('Staged membership differs');
    const [done]=await tx.unsafe("select count(*)::int as count from cima_atlas_v2_private.publication_queue where request_id=any($1::uuid[]) and state='exported' and export_sha256=$2",[requests.filter((q:any)=>q.queue_state==='ready_for_shadow').map((q:any)=>q.request_id),sha]);
    if(done.count!==snapshot.queued)throw Error('Staged queue differs');
    return {exported:snapshot.queued,changedFiles:proof.changed_file_count,sha256:sha,stage_id:head.stage_id,published:false};
   }
   const rawRows=await tx.unsafe(selectRawIdentities,[requests.map((q:any)=>q.request_id)]);
   const preliminary=exactStageIdentityMap(requests,rawRows);
   if(!preliminary)throw Error('stale queue');
   // One round trip; preserve the pre-existing sorted advisory-lock order.
   const lockKeys=[...rawRows].sort((a:any,b:any)=>(a.kind+':'+a.atlas_id).localeCompare(b.kind+':'+b.atlas_id)).map((q:any)=>q.kind+':'+q.atlas_id);
   await tx.unsafe("select pg_advisory_xact_lock(hashtextextended(k,5491)) from unnest($1::text[]) with ordinality as locks(k,ord) order by ord",[lockKeys]);
   // Single authoritative fingerprint and effective identity selection from
   // the same SQL view evaluation, after global + exact per-entity locks.
   const current=await fingerprint(tx,true);
   const effective=current.identities;
   if(!Array.isArray(effective)||!matchesStageFingerprint(current,snapshot,requests))throw Error('stale');
   const byId=exactStageIdentityMap(requests,effective);
   if(!byId||!matchesLockedIdentityKeys(preliminary,byId))throw Error('stale identity');
   const ready=effective.filter((r:any)=>r.queue_state==='ready_for_shadow');
   if(ready.length!==current.queued)throw Error('stale ready count');
   await tx.unsafe("insert into cima_atlas_v2_private.publication_exports(sha256,storage_key,baseline_commit,snapshot_digest,request_count,changed_files,stored_bytes) values($1,$2,$3,$4,$5,$6,$7) on conflict(sha256) do nothing",[sha,key,baseline,current.digest,effective.length,proof.changed_file_count,proof.stored_bytes]);
   await verifyExport();
   const members=await buildStageMembersFromProof(tx,requests,byId,proof.route_projection);
   const inserted=await tx.unsafe("insert into cima_atlas_v2_private.release_members(export_sha256,request_id,entity_id,public_path,draft_path) select $1,m.request_id,m.entity_id,m.public_path,m.draft_path from jsonb_to_recordset($2::jsonb) as m(request_id uuid,entity_id uuid,public_path text,draft_path text) returning request_id",[sha,jsonArrayParameter(tx,members)]);
   if(inserted.length!==members.length)throw Error('incomplete release members');
   const ids=ready.map((q:any)=>q.request_id);
   const updated=await tx.unsafe("update cima_atlas_v2_private.publication_queue set state='exported',finished_at=now(),export_sha256=$1 where request_id=any($2::uuid[]) and state='ready_for_shadow' returning request_id",[sha,ids]);
   if(updated.length!==ids.length)throw Error('stale');
   const [stage]=await tx.unsafe("update cima_atlas_v2_private.release_head set staged_sha=$1,stage_id=gen_random_uuid(),stage_kind='publish',staged_at=clock_timestamp() where singleton returning stage_id",[sha]);
   return {exported:updated.length,changedFiles:proof.changed_file_count,sha256:sha,stage_id:stage.stage_id,published:false};
  });return json(result);
 
}
 return json({error:'action unavailable'},400);
 }catch(e){const code=(e as {code?:unknown})?.code;console.error('atlas private queue worker failed',typeof code==='string'&&/^[0-9A-Z]{5}$/.test(code)?code:'internal');return json({error:'worker failed'},500);}
});

