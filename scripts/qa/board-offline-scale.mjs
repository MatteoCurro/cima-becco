/** Offline SQL probe. PGlite import points to an existing local installation; no I/O beyond repo and that module. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=new URL('../../',import.meta.url),e=process.env.QA_PGLITE_MODULE;
assert(e&&isAbsolute(e),'Set QA_PGLITE_MODULE to an existing local PGlite index.js');
const {PGlite}=await import(pathToFileURL(e));
const db=new PGlite(),q=async(sql,args)=>(await db.query(sql,args)).rows;
const load=async file=>readFile(fileURLToPath(new URL(file,root)),'utf8');
const use=async name=>{const sql=await load('supabase/migrations/'+name+'.sql');await db.exec(sql);return sql;};
const roleQ=async(role,uid,job)=>{
 await db.exec('begin');
 try{await db.exec('set local role '+role);if(uid)await q("select set_config('request.jwt.claim.sub',$1,true)",[uid]);return await job();}
 finally{await db.exec('rollback');}
};
const owner='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
const gym='it-gym-0135',cai='org:cai:sezione:9212006';
const sampleText='Testo sintetico per misurare la dimensione della risposta; non è un contenuto pubblicato. '.repeat(8).trim();
const targetSet=[];
function body(sql,name){
 const at=sql.indexOf('create function '+name+'(');assert(at>=0,name);
 const head=sql.slice(at);
 return head.match(/\bas \$\$\s*([^]*?)\$\$;/i)[1].trim().replace(/;$/,'');
}
const extract=(sql,re)=>{const hit=sql.match(re);assert(hit?.[1]);return hit[1].trim();};
const med=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
async function explain(stmt,args){
 return (await q('explain (analyze,buffers,format json) '+stmt,args))[0]['QUERY PLAN'][0];
}
function nodes(node){
 const entry={node:node['Node Type'],rows:node['Actual Rows'],loops:node['Actual Loops']};
 if(node['Relation Name'])entry.relation=node['Relation Name'];
 if(node['Index Name'])entry.index=node['Index Name'];
 if(node['Rows Removed by Filter']!==undefined)entry.filtered=node['Rows Removed by Filter'];
 return [entry,...(node.Plans??[]).flatMap(nodes)];
}
async function bench({name,sql,args,inner,innerArgs,actor,role='anon',jsonScalar=false,validate},scenario){
 const job=()=>q(sql,args);
 await roleQ(role,actor,job);
 const out=await roleQ(role,actor,job), value=jsonScalar?out[0].result:out;
 await validate?.(value);
 const plans=[];
 await roleQ(role,actor,async()=>{for(let i=0;i<9;i++)plans.push(await explain(sql,args));});
 const p=plans.at(-1),ii=inner?await explain(inner,innerArgs??args):null;
 const buffers=s=>({hits:s.Plan['Shared Hit Blocks'],reads:s.Plan['Shared Read Blocks']});
 console.log(JSON.stringify({scenario,name,rows:value.length,bytes:Buffer.byteLength(JSON.stringify(value)),
  functionMedianMs:med(plans.map(x=>x['Execution Time'])),rpcBuffers:buffers(p),
  inner:ii?{buffers:buffers(ii),nodes:nodes(ii.Plan)}:null}));
 return value;
}
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql stable set search_path='' as $f$
   select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
 grant usage on schema auth to anon,authenticated;`);
 for(const m of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
  '20261203210700_cima_cms_editorial_v1'])await use(m);
 const gallery=await use('20261204133000_cima_gym_gallery_presentation_v1');
 const desc=await use('20261204152000_cima_cms_description_publication_v1');
 const acl=await use('20261204154000_cima_org_description_proposals_v1');
 await use('20261204172000_cima_org_private_board_v1');
 const revisions=await use('20261204174500_cima_org_private_board_revisions_v1');
 const gyms=JSON.parse(await load('public/data/atlas/climbing-gyms-v1.json')).gyms;
 const cais=JSON.parse(await load('public/data/atlas/cai-organizations-v1.json')).entities;
 for(const x of gyms)targetSet.push({id:x.id,kind:'gym',slug:x.slug,assets:(x.media??[]).filter(m=>m.kind==='photo'&&m.subjectVerified&&m.reuseAllowed&&m.url?.startsWith('/media/gyms/'))
   .map(m=>m.url.split('/').at(-1)).filter(x=>/^[a-z0-9]+(-[a-z0-9]+)*\.(webp|jpe?g|png)$/.test(x))});
 for(const x of cais)if(x.quality.publishable&&['G1','G2'].includes(x.quality.gate))targetSet.push({id:x.organizationId,kind:'cai',slug:x.slug,assets:[]});
 assert.equal(gyms.length,264);assert.equal(targetSet.filter(x=>x.kind==='cai').length,160);
 assert(targetSet.some(x=>x.id===gym)&&targetSet.some(x=>x.id===cai));
 await q(`insert into public.cima_org_targets(kind,atlas_id,slug,display_name)
 select x.kind,x.id,x.slug,x.slug from jsonb_to_recordset($1::jsonb) x(kind text,id text,slug text)`,[JSON.stringify(targetSet)]);
 await q(`insert into cima_gallery_private.revisions(atlas_id,cover_id,ordered_ids,hidden_ids)
 select x.id, x.assets[1],x.assets,'{}' from jsonb_to_recordset($1::jsonb) x(id text,assets text[])
 cross join generate_series(1,20) where cardinality(x.assets)>0`,[JSON.stringify(targetSet)]);
 await q(`insert into cima_cms_private.revisions(kind,atlas_id,revision_no,content)
 select kind,atlas_id,n,jsonb_build_object('description',$1::text) from public.cima_org_targets cross join generate_series(1,20) n`,[sampleText]);
 await db.exec(`insert into cima_cms_private.description_publication(kind,atlas_id,publication_version,published_revision_id)
 select kind,atlas_id,1,id from cima_cms_private.revisions where revision_no=20;`);
 await q("insert into auth.users select u, 'qa-'||u||'@example.test',now(),false from unnest($1::uuid[]) u",[[owner,other]]);
 const assign=(await q("insert into public.cima_org_assignments(id,kind,atlas_id,user_id,role) values(md5('bench-manager')::uuid,'gym',$1,$2,'manager'),(md5('bench-editor')::uuid,'gym',$1,$3,'editor') returning id",[gym,owner,other])).map(x=>x.id);
 async function seed(which){
  return db.exec(`insert into cima_cms_private.org_board_posts(id,kind,atlas_id,assignment_id,attempt_id,request_hash,post_type,title,body,created_at)
  select md5('bench-post:'||a.id||':'||n)::uuid,a.kind,a.atlas_id,a.id,md5('bench-attempt:'||a.id||':'||n)::uuid,decode(repeat('00',32),'hex'),'news','Bozza sintetica '||n,'Testo sintetico',
   timestamptz '2026-01-01' + n * interval '1 minute'
  from public.cima_org_assignments a cross join generate_series(1,${which===0?125:1}) n
  where a.user_id ${which===0?"in ('"+owner+"','"+other+"')":"not in ('"+owner+"','"+other+"')"};`);
 }
 await seed(0);
 const photoGym=targetSet.find(x=>x.assets.length).id;
 const galleryInner=body(gallery,'public.cima_gym_gallery_public').replaceAll('p_atlas_id','$1::text');
 const descInner=body(desc,'public.cima_cms_description_public').replaceAll('p_kind','$1::text').replaceAll('p_atlas_id','$2::text');
 const listInner=extract(revisions,/from \(\s*(select b\.id,b\.title,b\.post_type,[^]*?limit 10)\s*\) p/)
  .replaceAll('p_kind','$1::text').replaceAll('p_atlas_id','$2::text').replaceAll('v_assignment','$3::uuid')
  .replaceAll('p_before_id','$4::uuid').replaceAll('v_before','$5::timestamptz');
 const cursorInner=extract(revisions,/(select b\.created_at into v_before from cima_cms_private\.org_board_posts b[^;]*);/)
  .replace(' into v_before','').replaceAll('p_kind','$1::text').replaceAll('p_atlas_id','$2::text').replaceAll('v_assignment','$3::uuid').replaceAll('p_before_id','$4::uuid');
 const aclInner=body(acl,'cima_cms_private.description_assignment').replaceAll('p_kind','$1::text').replaceAll('p_atlas_id','$2::text');
 const galleryRows=targetSet.filter(x=>x.assets.length).length;
 console.log(JSON.stringify({postgres:(await q('select version() as version'))[0].version,gyms:264,cai:160,
  galleriesWithApprovedAssets:galleryRows,galleryHistoryRows:20*galleryRows,descriptionHistoryRows:20*targetSet.length}));
 for(const scenario of ['baseline_2_accounts','10000_accounts_only','10000_accounts_with_off_scope_grants_and_drafts']){
  if(scenario==='10000_accounts_only')await db.exec(`insert into auth.users
    select md5('qa-board-scale:'||g)::uuid,'qa-'||g||'@example.test',now(),false from generate_series(1,9998) g;`);
  if(scenario.endsWith('grants_and_drafts')){
   await q(`insert into public.cima_org_assignments(id,kind,atlas_id,user_id,role)
    select md5('bench-other-assignment:'||u.id)::uuid,'cai',$1,u.id,'editor' from auth.users u where u.id not in ($2,$3)`,[cai,owner,other]);await seed(1);
  }
  await db.exec('analyze');
  for(const [name,id,n] of [['gallery_index',null,galleryRows],['gallery_dossier',photoGym,1]])await bench(
   {name,sql:'select * from public.cima_gym_gallery_public($1)',args:[id],inner:galleryInner,validate:r=>assert.equal(r.length,n)},scenario);
  await bench({name:'description_dossier',sql:'select * from public.cima_cms_description_public($1,$2)',
   args:['cai',cai],inner:descInner,validate:r=>assert.equal(r[0].description,sampleText)},scenario);
  const listSql='select public.cima_org_list_board_drafts($1,$2,$3,$4) as result';
  const first=(await roleQ('authenticated',owner,()=>q(listSql,['gym',gym,assign[0],null])))[0].result;
  assert.equal(first.length,10);
  const cursor=first.at(-1).id, when=(await q('select created_at from cima_cms_private.org_board_posts where id=$1',[cursor]))[0].created_at;
  await bench({name:'drafts_second_page_owner',sql:listSql,args:['gym',gym,assign[0],cursor],role:'authenticated',
   actor:owner,jsonScalar:true,inner:listInner,innerArgs:['gym',gym,assign[0],cursor,when],
   validate:r=>{assert.equal(r.length,10);assert(r.every(x=>!first.some(y=>y.id===x.id)));}},scenario);
  if(scenario.endsWith('grants_and_drafts')){
   const snapshot=async()=>{
    const result=[];
    for(const mode of ['force_generic_plan','force_custom_plan'])await roleQ('authenticated',owner,async()=>{
     await db.exec('set local plan_cache_mode='+mode);
     const args=['gym',gym,assign[0],cursor];
     await explain(listSql,args);
     const p=await explain(listSql,args);
     result.push([mode,p.Plan['Shared Hit Blocks']]);
    });
    return Object.fromEntries(result);
   };
   const list=async(at)=> (await roleQ('authenticated',owner,()=>q(listSql,['gym',gym,assign[0],at])))[0].result;
   const chain=async()=>{let all=[], last=null,sizes=[];for(let i=0;i<20;i++){const rows=await list(last);sizes.push(rows.length);all.push(...rows);if(!rows.length)break;last=rows.at(-1).id;}return {all,sizes};};
   const denial=async()=>{for(const forbidden of [cursor,'ffffffff-ffff-4fff-8fff-ffffffffffff']){
    await assert.rejects(roleQ('authenticated',other,()=>q(listSql,['gym',gym,assign[1],forbidden])),e=>e.code==='PT404'&&e.message==='draft not found');
   }};
   // Time ties spanning a page boundary. Keep this data identical across both function versions.
   await q("update cima_cms_private.org_board_posts set created_at='2026-01-01 02:10:00Z' where assignment_id=$1 and split_part(title,' ',3)::int between 105 and 116",[assign[0]]);
   const before=await chain(), oldBuffers=await snapshot();await denial();
   assert.equal(new Set(before.all.map(x=>x.id)).size,125);
   await use('20261204181500_cima_org_board_draft_keyset_plan_v1');
   const after=await chain(), newBuffers=await snapshot();await denial();
   assert.deepEqual(after,before);
   assert(after.sizes.every(n=>n<=10)&&after.sizes.at(-1)===0);
   console.log(JSON.stringify({comparison:{oldBuffers,newBuffers,sizes:after.sizes,total:after.all.length}}));
   for(const mode of ['force_generic_plan','force_custom_plan'])await roleQ('authenticated',owner,async()=>{
    await db.exec('set local plan_cache_mode='+mode);
    const p=await explain(listSql,['gym',gym,assign[0],cursor]);
    console.log(JSON.stringify({scenario,mode,bufferHits:p.Plan['Shared Hit Blocks']}));
   });
  }
  await assert.rejects(roleQ('authenticated',other,()=>q(listSql,['gym',gym,assign[0],cursor])),e=>e.code==='PT409'||e.code==='42501');
  await assert.rejects(roleQ('authenticated',other,()=>q(listSql,['gym',gym,assign[1],cursor])),e=>e.code==='PT404');
  await db.exec('begin');
  try{
   await q("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
   const a=await explain(aclInner,['gym',gym]);
   console.log(JSON.stringify({scenario,subplan:'assignment',buffers:a.Plan['Shared Hit Blocks'],nodes:nodes(a.Plan)}));
   if(scenario.endsWith('grants_and_drafts')){
    await db.exec('set local plan_cache_mode=force_generic_plan');
    const parts=[
     ['acl',aclInner,["'gym'","'"+gym+"'"]],
     ['cursor',cursorInner,["'gym'","'"+gym+"'","'"+assign[0]+"'","'"+cursor+"'"]],
     ['list',listInner,["'gym'","'"+gym+"'","'"+assign[0]+"'","'"+cursor+"'","'"+new Date(when).toISOString()+"'"]],
    ];
    for(const [name,sql,args] of parts){
     await db.exec('prepare board_bench_'+name+' as '+sql);
     const p=await explain('execute board_bench_'+name+'('+args.join(',')+')',[]);
     console.log(JSON.stringify({scenario,genericSubplan:name,buffers:p.Plan['Shared Hit Blocks'],nodes:nodes(p.Plan)}));
     await db.exec('deallocate board_bench_'+name);
    }
    await db.exec('set local plan_cache_mode=auto');
   }
   const c=await explain(cursorInner,['gym',gym,assign[0],cursor]);
   console.log(JSON.stringify({scenario,subplan:'cursor_lookup',buffers:c.Plan['Shared Hit Blocks'],nodes:nodes(c.Plan)}));
  }finally{await db.exec('rollback');}
  console.log(JSON.stringify({scenario,ownPage:10,foreignAssignmentAndForeignCursor:'denied',
   identities:(await q('select count(*)::int as n from auth.users'))[0].n}));
 }
}finally{await db.close();}
