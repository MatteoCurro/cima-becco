import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';

const repo='MatteoCurro/cima-becco', repoId='1474210281';
const branch='refs/heads/feat/atlas-data-v2-foundation';
const workflow=repo+'/.github/workflows/atlas-data-v2-foundation.yml@'+branch;
const permittedShas=new Set(['e7aeac44a557ec4bd774cebc542ae0a716080b1f','b6a4c5a9b5bc640a422a8e1f7b7b61d4be36bd8a']);
const baseline='df837a2e1cdaed70b12a41ab2d608b5899569ddc';
const audience='cimabecco-atlas-v2-candidate-transfer';
const issuer='https://token.actions.githubusercontent.com';
const expiration=Date.parse('2026-12-09T00:00:00Z');
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const bucket='atlas-tracks-private';
const storage=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,idle_timeout:15,connect_timeout:10});
const keys=['coordinates','geometry','segments','track','gpx','elevationProfile','tracks','routeGeometry'];
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async (bytes:Uint8Array,algorithm='SHA-256')=>hex(await crypto.subtle.digest(algorithm,bytes));
const utf8=new TextEncoder();
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const sourceBase='https://raw.githubusercontent.com/'+repo+'/'+baseline+'/';
const caiPath=(p:string)=>/^data\/osm2cai\/new-routes-(v1\.json|v2\.json\.gz|bulk-\d{3}-part-\d{2}\.json\.gz)$/.test(p);
const validPath=(p:string)=>!p.split('/').some(x=>x==='.'||x==='..'||!x)&&(
  caiPath(p)||
  /^public\/data\/routes(?:-manifest)?\.json$/.test(p)||
  /^public\/data\/routes-tiles\/it_\d+_\d+_\d+\.json$/.test(p)||
  /^public\/(?:data|gpx)\/[\w./-]+\.(?:gpx|fit|kml|tcx)(?:\.gz)?$/i.test(p)
);
async function authorized(req:Request){
  if(Date.now()>expiration)return false;
  const h=req.headers.get('authorization')??'';
  if(!h.startsWith('Bearer ')||h.length>16000)return false;
  try{
    const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256','ES256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','event_name']});
    return p.repository_id===repoId&&p.repository===repo&&p.ref===branch&&permittedShas.has(String(p.sha))&&p.workflow_ref===workflow&&p.event_name==='push';
  }catch{return false;}
}
async function source(path:string){
  const r=await fetch(sourceBase+path,{redirect:'error',signal:AbortSignal.timeout(35000)});
  if(!r.ok)throw Error('source unavailable '+r.status);
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes.length>32_000_000)throw Error('source limit');
  return bytes;
}
let manifestPromise:Promise<any>|undefined;
async function manifest(){
  if(!manifestPromise)manifestPromise=source('public/data/routes-manifest.json').then(x=>JSON.parse(new TextDecoder().decode(x))).catch(e=>{manifestPromise=undefined;throw e;});
  return manifestPromise;
}
async function ensureBucket(){
  const initial=await storage.getBucket(bucket);
  if(initial.data){if(initial.data.public)throw Error('bucket must remain private');return;}
  const made=await storage.createBucket(bucket,{public:false,fileSizeLimit:32_000_000,allowedMimeTypes:['application/gzip']});
  if(made.error){const retry=await storage.getBucket(bucket);if(!retry.data||retry.data.public)throw Error('private bucket unavailable');}
}
async function archive(path:string,raw:Uint8Array,sha256:string,blob:string){
  const key='atlas/source/sha256/'+sha256.slice(0,2)+'/'+sha256+'.gz';
  const packed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  await ensureBucket();
  const client=storage.from(bucket);
  const upload=await client.upload(key,packed,{contentType:'application/gzip',upsert:false,cacheControl:'3600'});
  if(upload.error){
    const test=await client.download(key);
    if(test.error||!test.data)throw Error('storage upload failed');
  }
  const remote=await client.download(key);
  if(remote.error||!remote.data)throw Error('storage verification download failed');
  const stored=new Uint8Array(await remote.data.arrayBuffer());
  const restored=new Uint8Array(await new Response(new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  if(restored.length!==raw.length||await hash(restored)!==sha256)throw Error('remote archive hash mismatch');
  const stored_sha256=await hash(stored);
  return {key,stored_bytes:stored.length,metadata:{bucket,encoding:'gzip',bytes:raw.length,stored_bytes:stored.length,stored_sha256,source_blob_sha:blob,source_commit:baseline,source_path:path,source_encoding:path.endsWith('.gz')?'gzip':'identity',verified:true}};
}
function nestedGeometry(v:any):boolean{
  return v!==null&&typeof v==='object'&&Object.entries(v).some(([k,w])=>keys.includes(k)||nestedGeometry(w));
}
let caiConfigPromise:Promise<any>|undefined;
async function caiConfig(){
  if(!caiConfigPromise)caiConfigPromise=(async()=>{
    const root='data/osm2cai/';
    const cfg=JSON.parse(new TextDecoder().decode(await source(root+'public-release-v1.json')));
    const idsBytes=await source(root+'confirmed-ids-v1.json');
    if(cfg.enabled!==true||await hash(idsBytes)!==cfg.idsSha256)throw Error('CAI source release hash mismatch');
    const ids=JSON.parse(new TextDecoder().decode(idsBytes));
    if(!Array.isArray(ids)||ids.length<15000||ids.some((v,i)=>!Number.isSafeInteger(v)||v<=0||i>0&&v<=ids[i-1]))throw Error('CAI source IDs invalid');
    const bulk=JSON.parse(new TextDecoder().decode(await source(root+'bulk-release-v1.json')));
    if(bulk.enabled!==true||!Array.isArray(bulk.batches)||bulk.batches.length>30)throw Error('CAI batch manifest invalid');
    const parts=new Map<string,{sha256?:string,count?:number}>([['new-routes-v1.json',{}],['new-routes-v2.json.gz',{sha256:'16b8f616ce973f8eaf80927bcac564a23e56635f4213df56ac1d92d88574411a',count:111}]]);
    for(const b of bulk.batches){
      if(!/^\d{3}$/.test(b.id)||b.count<400||b.count>1200||!Array.isArray(b.parts)||b.parts.length>40||b.parts.reduce((n,p)=>n+p.count,0)!==b.count)throw Error('CAI batch invalid');
      for(const p of b.parts){if(!/^new-routes-bulk-\d{3}-part-\d{2}\.json\.gz$/.test(p.file)||!p.file.startsWith('new-routes-bulk-'+b.id+'-part-')||parts.has(p.file)||p.count<1||p.count>100||!/^[a-f0-9]{64}$/.test(p.sha256))throw Error('CAI part invalid');parts.set(p.file,p);}
    }
    return {confirmed:new Set(ids),parts};
  })().catch(e=>{caiConfigPromise=undefined;throw e;});
  return caiConfigPromise;
}
async function buildRows(path:string,raw:Uint8Array,blob:string){
  const overlay=caiPath(path);
  if(!overlay&&!/^public\/data\/(?:routes\.json|routes-tiles\/it_\d+_\d+_\d+\.json)$/.test(path))return {rows:[],skipped:0};
  const m=await manifest();
  const tile=path.match(/routes-tiles\/(it_\d+_\d+)_\d+\.json$/)?.[1];
  if(tile&&!m.tiles.some((x:any)=>x.id===tile&&x.files.includes(path.slice('public/data/'.length))))throw Error('shard not in pinned manifest');
  let data=raw,cfg:any,part:any;
  if(overlay){
    cfg=await caiConfig();
    part=cfg.parts.get(path.split('/').at(-1));
    if(!part||part.sha256&&await hash(raw)!==part.sha256)throw Error('CAI overlay checksum mismatch');
    if(path.endsWith('.gz'))data=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if(data.length>12_000_000)throw Error('CAI overlay size limit');
  }
  const parsed=JSON.parse(new TextDecoder().decode(data));
  const arr=Array.isArray(parsed)?parsed:parsed.routes;
  if(!Array.isArray(arr)||part?.count!==undefined&&arr.length!==part.count)throw Error('invalid route source');
  const rows=new Map();let skipped=0;const seen=new Set();
  for(let i=0;i<arr.length;i++){
    const o=arr[i];
    if(overlay){
      const id=Number(/^osm-hiking-([1-9]\d*)$/.exec(o.slug)?.[1]);
      if(!cfg.confirmed.has(id)||seen.has(id)||o.activity!=='hike'||o.sourceUrl!=='https://www.openstreetmap.org/relation/'+id||o.officialDescriptionUrl!=='https://osm2cai.cai.it/api/v2/hiking-route-osm/'+id||!['T','E','EE'].includes(o.caiDifficulty)||o.distanceM<1000||!Array.isArray(o.coordinates)||o.coordinates.length<10||!o.coordinates.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&p[0]>=6.5&&p[0]<=18.6&&p[1]>=35.4&&p[1]<=47.2))throw Error('CAI overlay identity or geometry invalid');
      seen.add(id);
    }
    if(!/^osm-hiking-[1-9]\d*$/.test(o.slug)||['cycle','run','ferrata'].includes(o.activity))continue;
    if(tile?m.lookup[o.slug]!==tile:!!m.lookup[o.slug])continue;
    const payload={...o},external_fields:Record<string,unknown>={};
    const pointer=(Array.isArray(parsed)?'':'/routes')+'/'+i;
    for(const k of keys)if(Object.hasOwn(payload,k)){
      const v=payload[k];external_fields['/'+k]={source_path:path,source_blob_sha:blob,source_pointer:pointer+'/'+k,field_sha256:await hash(utf8.encode(JSON.stringify(v))),point_count:k==='coordinates'&&Array.isArray(v)?v.length:null,...(overlay&&path.endsWith('.gz')?{source_encoding:'gzip'}:{})};
      delete payload[k];
    }
    if(nestedGeometry(payload)||!external_fields['/coordinates']){skipped++;continue;}
    rows.set(o.slug,{atlas_id:o.slug,source_path:path,source_blob_sha:blob,source_pointer:pointer,payload,external_fields});
  }
  return {rows:[...rows.values()],skipped};
}
Deno.serve(async req=>{
  if(req.method!=='POST')return json({error:'method'},405);
  if(!await authorized(req))return json({error:'unauthorized'},401);
  try{
    const body=await req.text();
    if(body.length>4000)return json({error:'request size'},400);
    const e=JSON.parse(body);
    const p=e.source_path;
    if(typeof p!=='string'||!validPath(p)||!(/^[a-f0-9]{64}$/.test(e.sha256))||!(/^[a-f0-9]{40}$/.test(e.source_blob_sha))||!Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>32_000_000)return json({error:'invalid source manifest entry'},400);
    const raw=await source(p);
    const sha256=await hash(raw);
    const prefix=utf8.encode('blob '+raw.length+'\0');
    const gitBytes=new Uint8Array(prefix.length+raw.length);gitBytes.set(prefix);gitBytes.set(raw,prefix.length);
    const blob=await hash(gitBytes,'SHA-1');
    if(raw.length!==e.bytes||sha256!==e.sha256||blob!==e.source_blob_sha)return json({error:'pinned source hash mismatch'},409);
    const {rows,skipped}=await buildRows(p,raw,blob);
    const a=await archive(p,raw,sha256,blob);
    const kind=/\.gpx(?:\.gz)?$/i.test(p)?'gpx':/\.fit(?:\.gz)?$/i.test(p)?'fit':p.endsWith('routes-manifest.json')?'document':'geometry';
    const result=await sql.begin(async tx=>{
      await tx`select pg_advisory_xact_lock(45320261208)`;
      const [size]=await tx`select pg_database_size(current_database())::bigint as bytes`;
      if(Number(size.bytes)>=350000000)throw Error('candidate size budget reached');
      await tx`insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values (${a.key},${kind},${sha256},${tx.json(a.metadata)}) on conflict(storage_key) do nothing`;
      const [asset]=await tx`select asset_id,sha256,metadata from cima_atlas_v2_private.assets where storage_key=${a.key}`;
      if(!asset||asset.sha256!==sha256||asset.metadata.bucket!==bucket||asset.metadata.source_blob_sha!==blob||asset.metadata.verified!==true)throw Error('asset identity mismatch');
      let matched=0,inserted=0;
      for(let i=0;i<rows.length;i+=200){
        const batch=rows.slice(i,i+200);
        const [r]=await tx`
          with input as (select * from jsonb_to_recordset(${tx.json(batch)}::jsonb) as x(atlas_id text,source_path text,source_blob_sha text,source_pointer text,payload jsonb,external_fields jsonb)),
          matched as (select e.entity_id,i.* from input i join public.cima_atlas_entities e on e.kind='trail' and e.atlas_id=i.atlas_id),
          ins as (insert into cima_atlas_v2_private.entity_data(entity_id,run_id,source_path,source_blob_sha,source_pointer,payload,external_fields)
            select m.entity_id,r.run_id,m.source_path,m.source_blob_sha,m.source_pointer,m.payload,m.external_fields from matched m cross join cima_atlas_v2_private.seed_runs r where r.source_commit=${baseline} on conflict do nothing returning entity_id)
          select (select count(*) from matched)::int as matched,(select count(*) from ins)::int as inserted`;
        matched+=r.matched;inserted+=r.inserted;
        await tx`
          with input as (select * from jsonb_to_recordset(${tx.json(batch)}::jsonb) as x(atlas_id text,source_path text,source_blob_sha text,source_pointer text,payload jsonb,external_fields jsonb))
          update cima_atlas_v2_private.entity_data d set external_fields=d.external_fields||i.external_fields from input i,public.cima_atlas_entities e
          where e.entity_id=d.entity_id and e.kind='trail' and e.atlas_id=i.atlas_id
          and d.source_blob_sha=i.source_blob_sha and d.source_path=i.source_path and d.source_pointer=i.source_pointer
          and d.external_fields->'/coordinates'->>'field_sha256' is null`;
      }
      await tx`insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position) select d.entity_id,${asset.asset_id}::uuid,'source_geometry_archive',0 from cima_atlas_v2_private.entity_data d join public.cima_atlas_entities e using(entity_id) where e.kind='trail' and d.source_blob_sha=${blob} on conflict do nothing`;
      return {matched,inserted};
    });
    return json({verified:true,stored_bytes:a.stored_bytes,skipped,...result});
  }catch(e){console.error('atlas candidate transfer failed:',e instanceof Error?e.message.slice(0,250):'unknown');return json({error:'candidate transfer failed'},500);}
});
