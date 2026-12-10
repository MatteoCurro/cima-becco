// Private source transfer, no public writes. Template deliberately fails closed
// until deployed with the exact reviewed workflow commit and expiry.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const repo='MatteoCurro/cima-becco',ref='refs/heads/feat/atlas-v2-c2c-parallel-alpine-20261210';
const workflow=repo+'/.github/workflows/atlas-v2-c2c-private-transfer.yml@'+ref;
const permittedSha='__PINNED_COMMIT__',expires=Date.parse('__PINNED_EXPIRY__');
const issuer='https://token.actions.githubusercontent.com',audience='cimabecco-c2c-private-import-alpine-v1';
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
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
function verifyLine(d:any){
 try{
  const v=d?.geometry?.geom_detail,g=typeof v==='string'?JSON.parse(v):v;
  if(!g||!['LineString','MultiLineString'].includes(g.type))return null;
  const parts=g.type==='LineString'?[g.coordinates]:g.coordinates;
  if(!Array.isArray(parts)||!parts.length)return null;
  const toWgs=(p:any)=>{
   if(!Array.isArray(p)||p.length<2||!finite(p[0])||!finite(p[1]))throw Error('coordinate');
   const lon=p[0]/6378137*180/Math.PI,lat=(2*Math.atan(Math.exp(p[1]/6378137))-Math.PI/2)*180/Math.PI;
   if(lon<5||lon>19||lat<35||lat>49)throw Error('bounds');return [lon,lat];
  };
  const dist=(a:number[],b:number[])=>{const r=Math.PI/180,dy=(b[1]-a[1])*r,dx=(b[0]-a[0])*r,q=Math.sin(dy/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dx/2)**2;return 6371008.8*2*Math.asin(Math.sqrt(Math.min(1,q)))};
  let points=0,length=0,maxStep=0,maxGap=0,prev:number[]|null=null;
  for(const part of parts){if(!Array.isArray(part)||part.length<2)return null;const p=part.map(toWgs);points+=p.length;if(prev)maxGap=Math.max(maxGap,dist(prev,p[0]));for(let i=1;i<p.length;i++){const m=dist(p[i-1],p[i]);length+=m;maxStep=Math.max(maxStep,m)}prev=p[p.length-1];}
  if(points<8||points>50000||length<=0||maxStep>505||maxGap>51)return null;
  return {points,parts:parts.length};
 }catch{return null;}
}
async function verifiedDocument(row:any,allowed:Set<string>){
 const n=row?.normalized,raw=row?.raw;
 if(!n||typeof raw!=='string'||!allowed.has(identity(n))||!isSha(n.sha256))throw Error('manifest membership');
 const bytes=enc.encode(raw);
 if(bytes.length>2000000||await hash(bytes)!==n.sha256)throw Error('source checksum or size');
 const d=JSON.parse(raw);
 if(String(d.document_id)!==n.external_id||d.type!==(n.document_kind==='route'?'r':'w')||d.license?.id!=='CC-BY-SA-3.0')throw Error('source identity/rights');
 if(!Array.isArray(d.locales)||!n.languages||typeof n.languages!=='object')throw Error('locale contract');
 for(const [field,meta] of Object.entries(n.languages) as [string,any][]){
  const l=d.locales[meta.source_locale_index];
  if(!l||l.lang!==meta.original_language||typeof l[field]!=='string'||!l[field].trim()||meta.status!==(l.lang==='it'?'italian_available':'translation_pending'))throw Error('locale provenance');
 }
 if(n.italian_title){
  const meta=n.languages.title,l=d.locales[meta?.source_locale_index];
  const title=[l?.title_prefix,l?.title].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim()).join(' — ').slice(0,280);
  if(l?.lang!=='it'||title!==n.italian_title)throw Error('title provenance');
 }
 if(n.geometry?.gate==='line_candidate'){
  const checked=verifyLine(d);
  if(!checked||checked.points!==n.geometry.points)n.geometry={gate:'receiver_geometry_review'};
 }
 n.rights=d.license;
 const key='atlas/source/sha256/'+n.sha256.slice(0,2)+'/'+n.sha256+'.gz';
 n.archive_metadata=await archive(key,bytes,n.sha256,true);
 return n;
}
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method'},405);
 if(!await authorized(req))return json({error:'unauthorized'},401);
 try{
  if(Number(req.headers.get('content-length')??0)>12000000)return json({error:'size'},413);
  const rawBody=await req.text();if(rawBody.length>12000000)return json({error:'size'},413);
  const e=JSON.parse(rawBody);
  if(!['begin','ingest','seal'].includes(e.action)||typeof e.manifest!=='string'||e.manifest.length>1000000)throw Error('manifest');
  const m=JSON.parse(e.manifest);
  if(m.schema!=='c2c-private-source-v1'||m.archive_run!==48242891291||!Number.isInteger(m.start)||m.start<0||!Number.isInteger(m.size)||m.size<1||m.size>6000||!Array.isArray(m.items)||m.items.length<1||m.items.length>m.size)throw Error('manifest scope');
  if(m.items.some((x:any)=>!['route','waypoint'].includes(x.document_kind)||!isId(x.external_id)||!isSha(x.sha256)))throw Error('manifest identity');
  if(m.family!=='alpine_route'||m.start!==0||m.size!==6000||m.items.length!==2534||m.items.some((x:any)=>x.document_kind!=='route'))throw Error('alpine lane scope');
  const allowed=new Set<string>(m.items.map(identity));if(allowed.size!==m.items.length)throw Error('duplicate manifest item');
  const manifestBytes=enc.encode(e.manifest),manifestSha=await hash(manifestBytes);
  const manifestKey='atlas/import/manifests/sha256/'+manifestSha+'.json.gz';
  const locator='supabase://'+bucket+'/'+manifestKey;
  const b=await storage.getBucket(bucket);if(b.error||!b.data||b.data.public)throw Error('private bucket required');
  if(e.action==='begin'){
   const [budget]=await sql.unsafe("select pg_database_size(current_database())::bigint as db_bytes,coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id='atlas-tracks-private' and metadata->>'size' ~ '^[0-9]+$'),0)::bigint as storage_bytes");
   if(Number(budget.db_bytes)>=350000000||Number(budget.storage_bytes)>=800000000)throw Error('budget gate');
   await archive(manifestKey,manifestBytes,manifestSha,true);
  }else{
   const [exists]=await sql.unsafe("select exists(select 1 from storage.objects where bucket_id='atlas-tracks-private' and name=$1) as present",[manifestKey]);
   if(!exists.present)throw Error('manifest not archived');
  }
  const [batch]=await sql.unsafe("select cima_atlas_v2_private.begin_c2c_import_batch($1,$2,$3) as batch",[m.schema,manifestSha,locator]);
  if(e.action==='begin')return json({batch:batch.batch});
  if(e.action==='seal'){
   const [result]=await sql.unsafe("select cima_atlas_v2_private.seal_c2c_import_batch($1::uuid,$2) as result",[batch.batch,m.items.length]);
   return json(result.result);
  }
  if(!Array.isArray(e.rows)||e.rows.length<1||e.rows.length>5||new Set(e.rows.map((r:any)=>identity(r.normalized))).size!==e.rows.length)throw Error('chunk bounds');
  const normalized: Record<string,unknown>[]=[];
  for(const row of e.rows){if(row.normalized?.family!=='alpine_route')throw Error('category mismatch');normalized.push(await verifiedDocument(row,allowed));}
  const result=await sql.begin(async tx=>{
   const [size]=await tx.unsafe("select pg_database_size(current_database())::bigint as bytes");
   if(Number(size.bytes)>=350000000)throw Error('DB budget');
   const items=[];
   for(const n of normalized){const [x]=await tx.unsafe("select cima_atlas_v2_private.ingest_c2c_source($1::uuid,$2::text::jsonb) as result",[batch.batch,JSON.stringify(n)]);items.push(x.result.item_id);}
   return items;
  });
  return json({batch:batch.batch,count:result.length,items:result});
 }catch(e){console.error('private C2C transfer rejected',e instanceof Error?e.message.slice(0,200):'unknown');return json({error:'private transfer failed'},400);}
});
