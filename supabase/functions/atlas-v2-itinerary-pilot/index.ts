// One-shot private intake only; checked-in template fails closed until pinned at deployment.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const allowed=new Set([135883,306303,364635,468494,498165,498552,507915,535940,554646,587686,664398,792117,839487,914535,940346,1021426,1125548,1139537,1205799,1549567,1564846,1952942,230993,264840,312884,449493,545596,545598,636625,688872,693115,781724,806127,827387,847575,906804,924207,974502,974508,1033730,1069687,1128831,1219736,1242815,1260663,1260817,1402548,1428768,1457029,1463560,1482644,1522729,1554285,1554554,1556708,1567916,1648037,1804340,1953184,139529,167728,231644,276316,292613,293553,302720,305253,305255,307402,310792,373107,373113,380440,380718,424657,424843,425481,449978,456621,468105,498275,528233,528472,533916,536873,553276,564686,567676,572677,574947,591628,618872,630755,657675,663731,664176,664449,671407,671441,687464]);
const repo='MatteoCurro/cima-becco', ref='refs/heads/feat/atlas-v2-itinerary-pilot';
const workflow=repo+'/.github/workflows/atlas-v2-itinerary-pilot.yml@'+ref;
const permittedSha='__PINNED_COMMIT__';
const issuer='https://token.actions.githubusercontent.com', audience='cimabecco-itinerary-pilot-20261209';
const expires=Date.parse('2026-12-09T15:00:00Z');
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const bucket='atlas-tracks-private';
const storage=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,idle_timeout:15,connect_timeout:10});
const encode=new TextEncoder(),hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async (b:Uint8Array)=>hex(await crypto.subtle.digest('SHA-256',b));
const json=(x:unknown,s=200)=>Response.json(x,{status:s,headers:{'Cache-Control':'no-store'}});
async function auth(req:Request){
 if(Date.now()>expires||!(/^[a-f0-9]{40}$/.test(permittedSha)))return false;
 const h=req.headers.get('authorization')??'';
 if(!h.startsWith('Bearer ')||h.length>16000)return false;
 try{const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256','ES256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','event_name']});return p.repository_id==='1474210281'&&p.repository===repo&&p.ref===ref&&p.sha===permittedSha&&p.workflow_ref===workflow&&p.event_name==='push';}catch{return false;}
}
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
function checkedGeometry(d:any){
 const v=d?.geometry?.geom_detail;const g=typeof v==='string'?JSON.parse(v):v;
 if(!g||!['LineString','MultiLineString'].includes(g.type))throw Error('missing line');
 const parts=g.type==='LineString'?[g.coordinates]:g.coordinates;
 if(!Array.isArray(parts)||!parts.length)throw Error('missing parts');
 const toWgs=(p:any)=>{
  if(!Array.isArray(p)||p.length<2||!finite(p[0])||!finite(p[1]))throw Error('invalid coordinate');
  const lon=p[0]/6378137*180/Math.PI,lat=(2*Math.atan(Math.exp(p[1]/6378137))-Math.PI/2)*180/Math.PI;
  if(lon<5||lon>19||lat<35||lat>49)throw Error('coordinate bounds');
  return [lon,lat];
 };
 const distance=(a:number[],b:number[])=>{const r=Math.PI/180,dy=(b[1]-a[1])*r,dx=(b[0]-a[0])*r,q=Math.sin(dy/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dx/2)**2;return 6371008.8*2*Math.asin(Math.sqrt(Math.min(1,q)))};
 let points=0,length=0,maxStep=0,maxGap=0,previous:number[]|null=null;
 for(const part of parts){if(!Array.isArray(part)||part.length<2)throw Error('short part');const p=part.map(toWgs);points+=p.length;if(previous)maxGap=Math.max(maxGap,distance(previous,p[0]));for(let i=1;i<p.length;i++){const m=distance(p[i-1],p[i]);length+=m;maxStep=Math.max(maxStep,m)}previous=p[p.length-1];}
 if(points<8||points>50000||length<=0||maxStep>500||maxGap>50)throw Error('geometry quality hold');
 return {point_count:points,part_count:parts.length,length_m:Math.round(length),max_step_m:Math.round(maxStep*10)/10,max_gap_m:Math.round(maxGap*10)/10,geometry_gate:'line_candidate',crs:'EPSG:3857',source_pointer:'/geometry/geom_detail',method:'haversine-check-v1'};
}
async function archive(raw:Uint8Array,sha:string,geo:any){
 const key='atlas/source/sha256/'+sha.slice(0,2)+'/'+sha+'.gz';
 const b=await storage.getBucket(bucket);if(b.error||!b.data||b.data.public)throw Error('private bucket required');
 const packed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 const client=storage.from(bucket);await client.upload(key,packed,{contentType:'application/gzip',upsert:false,cacheControl:'3600'});
 const remote=await client.download(key);if(remote.error||!remote.data)throw Error('archive readback');
 const stored=new Uint8Array(await remote.data.arrayBuffer());
 const restored=new Uint8Array(await new Response(new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
 if(restored.length!==raw.length||await hash(restored)!==sha)throw Error('archive checksum');
 return {key,metadata:{bucket,encoding:'gzip',bytes:raw.length,stored_bytes:stored.length,stored_sha256:await hash(stored),verified:true,...geo}};
}
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method'},405);
 if(!await auth(req))return json({error:'unauthorized'},401);
 try{
 const body=await req.text();if(body.length>250000)return json({error:'size'},413);
 const e=JSON.parse(body),id=e.id;if(!Number.isSafeInteger(id)||!allowed.has(id)||typeof e.raw!=='string'||!(/^[a-f0-9]{64}$/.test(e.sha256)))return json({error:'manifest'},400);
 const raw=encode.encode(e.raw);if(raw.length>150000||await hash(raw)!==e.sha256)return json({error:'checksum'},409);
 const d=JSON.parse(e.raw);if(d.document_id!==id||d.type!=='r'||!Array.isArray(d.activities)||d.activities.length!==1||d.activities[0]!=='hiking'||!['italy_geometry','italy_reference_point'].includes(e.scope))return json({error:'type or scope'},400);
 if(d.license?.id!=='CC-BY-SA-3.0'||typeof d.license.attribution_url!=='string'||!d.license.attribution_url.startsWith('https://www.camptocamp.org/'))return json({error:'source rights'},400);
 const loc=Array.isArray(d.locales)?d.locales:[];if(loc.some((x:any)=>/\b(mtb|vtt|mountain\s*bik\w*|bici|vélo|velo|e-bike|bike)\b/i.test([x.title_prefix,x.title].filter(Boolean).join(' ')))||!loc.some((x:any)=>typeof x.description==='string'&&x.description.trim())||!finite(d.height_diff_up)||d.height_diff_up<=0||typeof d.hiking_rating!=='string')return json({error:'editorial gate'},400);
 const l=loc.find((x:any)=>x.lang==='it'&&x.title)||loc.find((x:any)=>x.title);if(!l)return json({error:'missing title'},400);
 const title=[l.title_prefix,l.title].filter((x:any)=>typeof x==='string'&&x.trim()).join(' — ').slice(0,280);
 const geo=checkedGeometry(d),a=await archive(raw,e.sha256,geo);
 const facts={language:l.lang??null,languages:loc.map((x:any)=>x.lang).filter((x:any)=>typeof x==='string'),reported:{height_diff_up:d.height_diff_up,height_diff_down:d.height_diff_down??null,elevation_min:d.elevation_min??null,elevation_max:d.elevation_max??null,route_length:d.route_length??null,hiking_rating:d.hiking_rating,durations:d.durations??null},geometry:{...geo},description_present:true};
 const matched=Array.isArray(e.matches)?e.matches.slice(0,10).filter((x:any)=>typeof x.trail_id==='string'&&/^osm-hiking-[1-9]\d*$/.test(x.trail_id)):[];if(!['no_strong_overlap_review','shared_segment_review'].includes(e.crosswalk_status))return json({error:'crosswalk status'},400);
 const result=await sql.begin(async tx=>{
   await tx.unsafe("select pg_advisory_xact_lock(45320261209)");
   const [size]=await tx.unsafe("select pg_database_size(current_database())::bigint as bytes");if(Number(size.bytes)>=350000000)throw Error('DB budget');
   await tx.unsafe("insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values($1,'geometry',$2,$3::text::jsonb) on conflict(storage_key) do nothing",[a.key,e.sha256,JSON.stringify(a.metadata)]);
   const [asset]=await tx.unsafe("select asset_id,sha256,metadata from cima_atlas_v2_private.assets where storage_key=$1",[a.key]);
   if(!asset||asset.sha256!==e.sha256||asset.metadata.verified!==true||asset.metadata.source_pointer!=='/geometry/geom_detail')throw Error('asset mismatch');
   const url='https://api.camptocamp.org/routes/'+id;
   const locator='supabase://'+bucket+'/'+a.key;
   await tx.unsafe("insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status) values('camptocamp','route',$1,$2,$3,$4,$5,$6::timestamptz,$7,'review',$8::text::jsonb,'held') on conflict(provider,document_kind,external_id,content_sha256) do nothing",[String(id),String(d.version),e.sha256,url,locator,e.retrieved_at,e.scope,JSON.stringify(d.license)]);
   const [s]=await tx.unsafe("select source_id,archive_locator from cima_atlas_v2_private.source_documents where provider='camptocamp' and document_kind='route' and external_id=$1 and content_sha256=$2",[String(id),e.sha256]);
   if(!s||s.archive_locator!==locator)throw Error('source conflict');
   const slugs=matched.map((x:any)=>x.trail_id);
   const canonical=slugs.length?await tx.unsafe("select e.entity_id,e.atlas_id,d.source_blob_sha,d.external_fields#>>'{/coordinates,field_sha256}' as geometry_hash from public.cima_atlas_entities e join cima_atlas_v2_private.entity_data d using(entity_id) where e.kind='trail' and e.atlas_id in (select jsonb_array_elements_text($1::text::jsonb))",[JSON.stringify(slugs)]):[];
   const evidence={status:e.crosswalk_status,repository_matches:matched,canonical_identity_matches:canonical,canonical_geometry_comparison:'not_yet_verified',snapshot:'checkpoint06',publicationAllowed:false};
   await tx.unsafe("insert into cima_atlas_v2_private.itinerary_intake(source_id,track_asset_id,display_name,activities,facts,match_evidence) values($1::uuid,$2::uuid,$3,array['hiking'],$4::text::jsonb,$5::text::jsonb) on conflict(source_id) do nothing",[s.source_id,asset.asset_id,title,JSON.stringify(facts),JSON.stringify(evidence)]);
   const [i]=await tx.unsafe("select track_asset_id,review_state from cima_atlas_v2_private.itinerary_intake where source_id=$1::uuid",[s.source_id]);if(!i||i.track_asset_id!==asset.asset_id)throw Error('intake mismatch');
   return {id,held:true,verified:true,point_count:geo.point_count,stored_bytes:a.metadata.stored_bytes,canonical_matches:canonical.length};
 });
 return json(result);
 }catch(e){console.error('pilot intake failed',e instanceof Error?e.message.slice(0,180):'unknown');return json({error:'private pilot failed'},500)}
});
