// One-shot V9 archival and bounded private import. Source ZIP and workflow commit pinned.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import {unzipSync} from 'npm:fflate@0.8.2';
import postgres from 'npm:postgres@3.4.5';
import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
const repo='MatteoCurro/cima-becco', ref='refs/heads/feat/atlas-v2-coverage-history', commit='__PINNED_COMMIT__';
const issuer='https://token.actions.githubusercontent.com',audience='cimabecco-history-v9-20261209';
const workflow=repo+'/.github/workflows/atlas-v2-history-intake.yml@'+ref;
const expiry=Date.parse('2026-12-09T15:00:00Z');
const archiveHash='72a0ae9895383a76737deb86c2eaff9d9220855195e3ddca1332fc244d5edcd7';
const registryHash='cf9a2bf7e053438fac395e121cb2474545570653d035634d4521ffb75499d40c';
const reverseHash='5fb441d1f210c454f61f562773e50a0def5de9599e6f341dc19d7805b281dea2';
const bucket='atlas-tracks-private',archiveUrl='https://github.com/'+repo+'/actions/runs/48112174345/artifacts/16192143480';
const jwks=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'));
const store=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}}).storage;
const sql=postgres(Deno.env.get('SUPABASE_DB_URL')!,{prepare:false,max:1,idle_timeout:15,connect_timeout:10});
const enc=new TextEncoder(),dec=new TextDecoder();
const hash=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
async function auth(req:Request){
 if(Date.now()>expiry||!(/^[a-f0-9]{40}$/.test(commit)))return false;
 const h=req.headers.get('authorization')??'';if(!h.startsWith('Bearer ')||h.length>16000)return false;
 try{const {payload:p}=await jwtVerify(h.slice(7),jwks,{issuer,audience,algorithms:['RS256','ES256'],requiredClaims:['exp','iat','sub','repository_id','ref','sha','workflow_ref','event_name']});return p.repository_id==='1474210281'&&p.repository===repo&&p.ref===ref&&p.sha===commit&&p.workflow_ref===workflow&&p.event_name==='push'}catch{return false}
}
const validUrl=(v:unknown)=>typeof v==='string'&&/^https:\/\/[^@\s]+$/.test(v);
Deno.serve(async req=>{
 if(req.method!=='POST')return json({error:'method'},405);
 if(!await auth(req))return json({error:'unauthorized'},401);
 try{
 const raw=new Uint8Array(await req.arrayBuffer());
 if(raw.length>3000000||await hash(raw)!==archiveHash)return json({error:'archive checksum'},409);
 const files=unzipSync(raw),registryBytes=files['person-reference-registry.json'],reverseBytes=files['atlas-reverse-candidates-v6.json'];
 if(!registryBytes||!reverseBytes||await hash(registryBytes)!==registryHash||await hash(reverseBytes)!==reverseHash)throw Error('registry checksum');
 const d=JSON.parse(dec.decode(registryBytes)),v=JSON.parse(dec.decode(reverseBytes));
 if(d.publicationAllowed!==false||v.publicationAllowed!==false||d.people.length!==485||d.events.length!==2853||d.evidenceReferences.length!==10383)throw Error('unexpected scope');
 const b=await store.getBucket(bucket);if(b.error||!b.data||b.data.public)throw Error('private bucket required');
 const key='atlas/source/sha256/'+archiveHash.slice(0,2)+'/'+archiveHash+'.gz';
 const packed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 const storage=store.from(bucket);await storage.upload(key,packed,{contentType:'application/gzip',upsert:false,cacheControl:'3600'});
 const remote=await storage.download(key);if(remote.error||!remote.data)throw Error('archive readback');
 const stored=new Uint8Array(await remote.data.arrayBuffer());
 const restored=new Uint8Array(await new Response(new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
 if(restored.length!==raw.length||await hash(restored)!==archiveHash)throw Error('archive readback checksum');
 const locator='supabase://'+bucket+'/'+key;
 const metadata={bucket,encoding:'gzip',inner_format:'zip',bytes:raw.length,stored_bytes:stored.length,stored_sha256:await hash(stored),verified:true,artifact_id:16192143480,registry_sha256:registryHash,reverse_sha256:reverseHash};
 const rows:any[]=[],links:any[]=[],people=new Map<string,string>(),events=new Map<string,string>(),eventIndex=new Map<string,number>(),evidenceIds=new Map<string,string[]>(),refs=new Map<string,any[]>();
 for(const [i,e] of d.events.entries())eventIndex.set(e.id,i);
 for(const e of d.eventEvidence){const a=evidenceIds.get(e.event_id)??[];a.push(e.evidence_id);evidenceIds.set(e.event_id,a)}
 for(const e of d.evidenceReferences){const a=refs.get(e.evidenceId)??[];a.push(e);refs.set(e.evidenceId,a)}
 for(const [i,p] of d.people.entries()){
 if(!/^person:Q[1-9]\d*$/.test(p.id))continue;
 const qid=p.id.slice(7),id='wikidata:'+qid;
 if(!p.identifiers.some((x:any)=>x.scheme==='wikidata'&&x.value===qid)||typeof p.name!=='string'||!p.name.trim()||p.name.length>280)throw Error('invalid person identity');
 const pointer='/people/'+i,sourceSha=await hash(enc.encode(JSON.stringify(p)));
 people.set(p.id,id);
 rows.push({kind:'person',id,external_id:p.id,name:p.name,path:'/alpinisti/wikidata-'+qid.toLowerCase()+'/',pointer,sha:sourceSha,url:'https://www.wikidata.org/wiki/'+qid,payload:{...p,kind:'person',sourceUrl:'https://www.wikidata.org/wiki/'+qid,identityStatus:'candidate',publicationAllowed:false}});
 }
 for(const [target,items] of Object.entries(v.targets) as [string,any[]][]){
 for(const r of items){
 const rel=r.relation;
 if(r.kind==='person'&&rel.status==='exact_qid_P635_candidate'){
 if(!people.has(r.entityId)||rel.target.kind!=='municipality'||rel.atlasId!==target)throw Error('birthplace mismatch');
 links.push({from:people.get(r.entityId),from_kind:'person',to:target,to_kind:'municipality',type:'born_in',evidence:{...rel,method:'existing_v9_exact_identity_candidate',publication_state:'candidate'}});
 }
 if(r.kind!=='event'||rel.status!=='exact_atlas_summit_qid_candidate')continue;
 const i=eventIndex.get(r.entityId);if(i===undefined||rel.target.kind!=='summit'||rel.atlasId!==target||events.has(r.entityId))throw Error('summit mismatch');
 const e=d.events[i],id='alpinismo:'+e.id,ids=evidenceIds.get(e.id)??[],references=ids.flatMap(x=>refs.get(x)??[]);
 if(!ids.length||!references.length||e.publication_allowed!==0)throw Error('missing event evidence');
 const url=references.find(x=>validUrl(x.url))?.url??archiveUrl;
 const label=(rel.target.name+' — ascensione'+(e.date_start?' ('+e.date_start+')':'')).slice(0,280);
 const path='/ascensioni/'+e.id.replace(/[^A-Za-z0-9_-]/g,'-')+'/';
 events.set(e.id,id);
 rows.push({kind:'first_ascent',id,external_id:e.id,name:label,path,pointer:'/events/'+i,sha:await hash(enc.encode(JSON.stringify(e))),url,payload:{...e,name:label,dateReported:e.date_start??null,datePrecision:e.date_precision??null,subjectName:rel.target.name,historicalSource:url,evidenceReferences:references,publicationAllowed:false}});
 links.push({from:id,from_kind:'first_ascent',to:target,to_kind:'summit',type:'ascension_of',evidence:{...rel,method:'subject_identity_candidate_not_event_equivalence',publication_state:'candidate'}});
 }
 }
 for(const l of [...d.linksV3,...d.snapshotLinks])if(people.has(l.person_id)&&events.has(l.event_id))links.push({from:people.get(l.person_id),from_kind:'person',to:events.get(l.event_id),to_kind:'first_ascent',type:'participant_in',evidence:{...l,method:'existing_v9_attribution_candidate',publication_state:'candidate'}});
 if(people.size!==213||events.size!==60||rows.length!==273||links.filter(x=>x.type==='born_in').length!==23||links.filter(x=>x.type==='participant_in').length!==9)throw Error('candidate counts changed');
 const result=await sql.begin(async tx=>{
 await tx.unsafe("select pg_advisory_xact_lock(45320261210)");
 const [size]=await tx.unsafe("select pg_database_size(current_database())::bigint as bytes");if(Number(size.bytes)>=350000000)throw Error('DB budget');
 await tx.unsafe("insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata) values($1,'document',$2,$3::text::jsonb) on conflict(storage_key) do nothing",[key,archiveHash,JSON.stringify(metadata)]);
 const [a]=await tx.unsafe("select asset_id,sha256 from cima_atlas_v2_private.assets where storage_key=$1",[key]);if(!a||a.sha256!==archiveHash)throw Error('asset mismatch');
 await tx.unsafe("insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status) values('alpinismo-v9','archive','artifact:16192143480','16192143480',$1,$2,$3,now(),'alpine_history_candidate','review',$4::text::jsonb,'held') on conflict(provider,document_kind,external_id,content_sha256) do nothing",[archiveHash,archiveUrl,locator,JSON.stringify({publicationAllowed:false,upstreamArtifact:d.sourceArtifact,registry_sha256:registryHash})]);
 await tx.unsafe("create temporary table history_batch on commit drop as select * from jsonb_to_recordset($1::text::jsonb) as r(kind text,id text,external_id text,name text,path text,pointer text,sha text,url text,payload jsonb)",[JSON.stringify(rows)]);
 await tx.unsafe("insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status) select 'alpinismo-v9',kind,external_id,'16192143480',sha,url,$1||'#zip/person-reference-registry.json'||pointer,now(),'alpine_history_candidate','review',jsonb_build_object('archive_sha256',$2::text,'hash_scheme','json_record_serialized_v1','publicationAllowed',false),'held' from history_batch on conflict(provider,document_kind,external_id,content_sha256) do nothing",[locator,archiveHash]);
 await tx.unsafe("insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) select s.source_id,r.kind,r.id,r.name,r.path,'draft' from history_batch r join cima_atlas_v2_private.source_documents s on s.provider='alpinismo-v9' and s.document_kind=r.kind and s.external_id=r.external_id and s.content_sha256=r.sha on conflict(kind,atlas_id) do nothing");
 await tx.unsafe("insert into cima_atlas_v2_private.entity_data(entity_id,payload,origin,origin_source_id) select e.entity_id,r.payload,'external',s.source_id from history_batch r join public.cima_atlas_entities e on e.kind=r.kind and e.atlas_id=r.id join cima_atlas_v2_private.source_documents s on s.provider='alpinismo-v9' and s.document_kind=r.kind and s.external_id=r.external_id and s.content_sha256=r.sha on conflict(entity_id) do nothing");
 await tx.unsafe("insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence) select e.entity_id,s.source_id,'identity',jsonb_build_object('method','v9_registry_identity_candidate','publicationAllowed',false) from history_batch r join public.cima_atlas_entities e on e.kind=r.kind and e.atlas_id=r.id join cima_atlas_v2_private.source_documents s on s.provider='alpinismo-v9' and s.document_kind=r.kind and s.external_id=r.external_id and s.content_sha256=r.sha on conflict do nothing");
 await tx.unsafe("insert into cima_cms_private.targets(kind,atlas_id) select kind,id from history_batch on conflict(kind,atlas_id) do nothing");
 const [valid]=await tx.unsafe("select count(*)::int as n from history_batch r join public.cima_atlas_entities e on e.kind=r.kind and e.atlas_id=r.id and e.publication_state='draft' and e.path=r.path join cima_atlas_v2_private.entity_data d using(entity_id) join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id and s.provider='alpinismo-v9' and s.document_kind=r.kind and s.external_id=r.external_id and s.content_sha256=r.sha where d.payload=r.payload");
 if(valid.n!==273)throw Error('canonical collision or missing draft');
 await tx.unsafe("create temporary table history_links on commit drop as select * from jsonb_to_recordset($1::text::jsonb) as r(\"from\" text,from_kind text,\"to\" text,to_kind text,type text,evidence jsonb)",[JSON.stringify(links)]);
 const [endpoints]=await tx.unsafe("select count(*)::int as n from history_links l join public.cima_atlas_entities f on f.kind=l.from_kind and f.atlas_id=l.\"from\" join public.cima_atlas_entities t on t.kind=l.to_kind and t.atlas_id=l.\"to\"");
 if(endpoints.n!==links.length)throw Error('historical endpoints missing');
 await tx.unsafe("insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) select f.entity_id,t.entity_id,l.type,l.evidence from history_links l join public.cima_atlas_entities f on f.kind=l.from_kind and f.atlas_id=l.\"from\" join public.cima_atlas_entities t on t.kind=l.to_kind and t.atlas_id=l.\"to\" on conflict do nothing");
 return {archive_verified:true,people:213,events:60,relation_candidates:links.length,stored_bytes:stored.length,publicationAllowed:false};
 });return json(result);
 }catch(e){console.error('historical intake failed',e instanceof Error?e.message.slice(0,180):'unknown');return json({error:'historical intake failed'},500)}
});
