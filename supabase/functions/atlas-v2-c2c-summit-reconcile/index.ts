// Private source transfer, no public writes. Template deliberately fails closed
// until deployed with the exact reviewed workflow commit and expiry.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const repo='MatteoCurro/cima-becco',ref='refs/heads/feat/atlas-v2-c2c-summit-crosswalk-20261210';
const workflow=repo+'/.github/workflows/atlas-v2-c2c-summit-reconcile.yml@'+ref;
const permittedSha='__PINNED_COMMIT__',expires=Date.parse('__PINNED_EXPIRY__');
const issuer='https://token.actions.githubusercontent.com',audience='cimabecco-c2c-summit-reconcile-v1';
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const bucket='atlas-tracks-private';
const storage=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:2,idle_timeout:15,connect_timeout:10});
const enc=new TextEncoder(),hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async(b:Uint8Array)=>hex(await crypto.subtle.digest('SHA-256',b));
const json=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{'Cache-Control':'no-store'}});
const isSha=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const isId=(v:unknown)=>typeof v==='string'&&/^[1-9][0-9]*$/.test(v)&&Number.isSafeInteger(Number(v));
const identity=(n:any)=>n.document_kind+':'+n.external_id+':'+n.sha256;
async function authorized(req:Request){
 if(!Number.isFinite(expires)||Date.now()>expires||!(/^[a-f0-9]{40}$/.test(permittedSha)))return false;
 const h=req.headers.get('authorization')??'';
 if(!h.startsWith('Bearer ')||h.length>16000)return false;
 try{const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256','ES256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','event_name']});return p.repository_id==='1474210281'&&p.repository===repo&&p.ref===ref&&p.sha===permittedSha&&p.workflow_ref===workflow&&['push','workflow_dispatch'].includes(String(p.event_name));}catch{return false;}
}
async function archive(key:string,raw:Uint8Array,sha:string,compress:boolean){
 const client=storage.from(bucket);
 const bytes=compress?new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()):raw;
 // Existing object may be a previous retry. Never overwrite it; verify bytes.
 await client.upload(key,bytes,{contentType:compress?'application/gzip':'application/json',upsert:false,cacheControl:'3600'});
 const remote=await client.download(key);
 if(remote.error||!remote.data)throw Error('archive readback');
 const stored=new Uint8Array(await remote.data.arrayBuffer());
 const restored=compress?new Uint8Array(await new Response(new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):stored;
 if(restored.length!==raw.length||await hash(restored)!==sha)throw Error('archive checksum');
 return {verified:true,bucket,encoding:compress?'gzip':'identity',bytes:raw.length,stored_bytes:stored.length,stored_sha256:await hash(stored)};
}

const sourceBatch='37ec5c6c-84c0-4ccf-b282-e6d804aa7041';
const expectedManifest='f66e196c30f4b5e1f714d3cf798b77433255a132472eed160f07fc777a0dcd94';
const baseline='0c5d5dc5394c4e66c938abda91e2bd58331289cc';
const mapping='summit-full-catalog-crosswalk-v1';
const key='atlas/import/manifests/sha256/'+expectedManifest+'.json.gz';
const locator='supabase://'+bucket+'/'+key;
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method'},405);
 if(!await authorized(req))return json({error:'unauthorized'},401);
 try{
  if(Number(req.headers.get('content-length')??0)>3500000)throw Error('size');
  const body=await req.text();if(body.length>3500000)throw Error('size');
  const e=JSON.parse(body);
  if(!['begin','apply','seal'].includes(e.action)||typeof e.manifest!=='string')throw Error('action');
  const bytes=enc.encode(e.manifest);if(await hash(bytes)!==expectedManifest)throw Error('unpinned crosswalk');
  const m=JSON.parse(e.manifest);
  if(m.schema!=='c2c-summit-crosswalk-v1'||m.source_batch!==sourceBatch||m.baseline!==baseline||m.source!==5074||m.canonical!==86||m.legacy!==24518||m.rows?.length!==5074)throw Error('scope');
  const selected=m.rows.filter((r:any)=>['canonical_match_candidate','new_candidate'].includes(r.decision));
  const allow=new Map<string,any>(selected.map((r:any)=>[String(r.external_id),r]));
  if(selected.length!==825||allow.size!==825||selected.filter((r:any)=>r.decision==='new_candidate').length!==800||selected.some((r:any)=>!isId(r.external_id)||!isSha(r.sha256)))throw Error('selection');
  const b=await storage.getBucket(bucket);if(b.error||!b.data||b.data.public)throw Error('private bucket required');
  if(e.action==='begin'){
   const [q]=await sql.unsafe("select (select state from cima_atlas_v2_private.import_batches where import_batch_id=$1::uuid) as source_state, (select count(*) from cima_atlas_v2_private.import_batch_items where import_batch_id=$1::uuid)::int as source_count,pg_database_size(current_database())::bigint as db_bytes",[sourceBatch]);
   if(q.source_state!=='sealed'||Number(q.source_count)!==5074||Number(q.db_bytes)>=350000000)throw Error('source or budget gate');
   await archive(key,bytes,expectedManifest,true);
  }else{
   const [q]=await sql.unsafe("select exists(select 1 from storage.objects where bucket_id='atlas-tracks-private' and name=$1) as present",[key]);if(!q.present)throw Error('manifest missing');
  }
  const [brow]=await sql.unsafe("select cima_atlas_v2_private.begin_c2c_import_batch($1,$2,$3) as batch",[mapping,expectedManifest,locator]);
  const batch=brow.batch;
  if(e.action==='begin')return json({batch});
  if(e.action==='seal'){
   const [r]=await sql.unsafe("select cima_atlas_v2_private.seal_c2c_import_batch($1::uuid,825) as result",[batch]);return json(r.result);
  }
  if(!Array.isArray(e.ids)||e.ids.length<1||e.ids.length>20||new Set(e.ids).size!==e.ids.length||e.ids.some((id:any)=>typeof id!=='string'||!allow.has(id)))throw Error('selection chunk');
  const result=await sql.begin(async tx=>{
   await tx.unsafe("select pg_advisory_xact_lock(45320261209)");
   const [budget]=await tx.unsafe("select pg_database_size(current_database())::bigint as bytes");if(Number(budget.bytes)>=350000000)throw Error('DB budget');
   const [base]=await tx.unsafe("select count(*)::int as n from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='summit' and d.origin<>'external'");if(Number(base.n)!==86)throw Error('canonical baseline changed');
   const results=[];
   for(const id of e.ids){
    const row=allow.get(id);
    const [c]=await tx.unsafe("select c.item_id,c.italian_title,c.latitude,c.longitude,c.normalized_facts->>'elevation' as elevation,s.territorial_scope from cima_atlas_v2_private.import_candidates c join cima_atlas_v2_private.import_batch_items i using(item_id) join cima_atlas_v2_private.source_documents s using(source_id) where i.import_batch_id=$1::uuid and s.external_id=$2 and s.document_kind='waypoint' and s.content_sha256=$3 and c.family='summit'",[sourceBatch,id,row.sha256]);
    if(!c||!c.italian_title||c.territorial_scope!=='italy_reference_point'||c.latitude==null||c.longitude==null||!Number.isFinite(Number(c.elevation))||Number(c.elevation)<=0||Number(c.elevation)>=5000)throw Error('source candidate changed');
    let match=null,evidence:any={status:'review',method:'full legacy and canonical crosswalk; current state conflict',crosswalk_sha256:expectedManifest,baseline,source_batch:sourceBatch};
    if(row.decision==='canonical_match_candidate'){
     const [t]=await tx.unsafe("select e.entity_id, (d.payload#>>'{geo,point,lat}')::double precision as lat,(d.payload#>>'{geo,point,lng}')::double precision as lon,(d.payload#>>'{facts,elevationM,value}')::double precision as elev from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='summit' and e.atlas_id=$1",[row.canonical_atlas_id]);
     const distance=t?111195*Math.hypot(Number(c.latitude)-Number(t.lat),(Number(c.longitude)-Number(t.lon))*Math.cos(Number(c.latitude)*Math.PI/180)):Infinity;
     if(t&&t.lat!=null&&t.lon!=null&&t.elev!=null&&distance<=100&&Math.abs(Number(c.elevation)-Number(t.elev))<=10){match=t.entity_id;evidence={...evidence,status:'verified_equivalence',canonical_entity_id:match,method:'unique bidirectional documented name or locale, coordinates <=100m and altitude difference <=10m, full catalog crosswalk',distance_m:distance,elevation_delta_m:Math.abs(Number(c.elevation)-Number(t.elev))};}
    }else if(Number(row.nearest_catalog_m)>=1000&&Number(row.nearest_source_m)>=250){
     // Recheck the live canonical catalog; do not allow a new external row
     // from another process to create a nearby duplicate. Previously created
     // C2C rows have the same source identity and are idempotent.
     const [clash]=await tx.unsafe("select exists(select 1 from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='summit' and e.atlas_id<>$1 and 111195*sqrt(power(coalesce((d.payload#>>'{geo,point,lat}')::double precision,(d.payload->>'lat')::double precision)-$2::double precision,2)+power((coalesce((d.payload#>>'{geo,point,lng}')::double precision,(d.payload->>'lon')::double precision)-$3::double precision)*cos(radians($2::double precision)),2)) < case when d.origin='external' then 250 else 1000 end) as present",['c2c:waypoint:'+id,c.latitude,c.longitude]);
     if(!clash.present)evidence={...evidence,status:'verified_no_equivalence',catalog_checked:true,method:'all 24518 legacy peaks, 86 canonical summits and 5074 source summits; aliases and distance review; no nearby legacy/canonical point within 1km, no peer within 250m, no shared normalized name within 15km',nearest_catalog_m:row.nearest_catalog_m,nearest_source_m:row.nearest_source_m};
    }
    const [r]=await tx.unsafe("select cima_atlas_v2_private.promote_c2c_candidate($1::uuid,$2::uuid,'summit',$3::uuid,$4::text::jsonb) as result",[batch,c.item_id,match,JSON.stringify(evidence)]);
    results.push({external_id:id,decision:r.result.decision});
   }
   return results;
  });
  return json({batch,results:result});
 }catch(e){console.error('summit reconciliation rejected',e instanceof Error?e.message.slice(0,200):'unknown');return json({error:'summit reconciliation failed'},400);}
});
