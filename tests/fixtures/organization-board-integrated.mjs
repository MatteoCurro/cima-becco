/** Test via real dossier URLs; synthetic browser Auth/REST; actual PostgreSQL in memory. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const module=process.env.BOARD_QA_PGLITE;
assert(module?.startsWith('/'));
const {PGlite}=await import(pathToFileURL(module).href);
const db=new PGlite(), q=async(s,b)=>(await db.query(s,b)).rows;
const on='http://127.0.0.1:5495',off='http://127.0.0.1:5496', api='http://fixture.localhost:5412';
const gym={kind:'gym',id:'it-gym-0135',path:'/palestre/boulder-center-corvara/',owner:'00000000-0000-4000-8000-0000000000a1'};
const cai={kind:'cai',id:'org:cai:sezione:9212006',path:'/sezioni-cai/cai-cuneo/',owner:'00000000-0000-4000-8000-0000000000b2'};
const admin='00000000-0000-4000-8000-0000000000ad';
const boardCapability='cima_org_board_draft_assignment', boardSave='cima_org_save_board_draft';
const boardCalls=[], unexpected=[];
let lost=false, unavailable=false, browser;
const tabName='Bozze private della bacheca';
const title=p=>p.getByRole('textbox',{name:'Titolo',exact:true});
const body=p=>p.getByRole('textbox',{name:'Testo della bozza',exact:true});
const saved=p=>p.getByText('Bozza privata salvata. Nulla è stato pubblicato.',{exact:true});
const targets=await readFile('public/data/atlas/cai-organizations-v1.json','utf8').then(JSON.parse);
const profiles=await readFile('public/data/atlas/cai-national-source-profiles-v1.json','utf8').then(JSON.parse);
const g0=profiles.entities.find(x=>x.quality?.gate==='G0'&&x.quality.publishable&&!targets.entities.some(t=>t.organizationId===x.organizationId)&&/^cai-sezione-[0-9]+$/.test(x.slug));
assert(g0);
async function runAs(user,fn){
 return db.transaction(async tx=>{
  await tx.exec('set local role '+(user?'authenticated':'anon'));
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user||'']);
  return fn(async(s,a)=>(await tx.query(s,a)).rows);
 });
}
const capability=async(user,kind,id)=>(await runAs(user,q=>q('select public.cima_org_board_draft_assignment($1,$2) as id',[kind,id])))[0].id;
const execute=async(user,body)=>(await runAs(user,q=>q('select public.cima_org_save_board_draft($1,$2,$3,$4,$5::jsonb,$6::jsonb) as id',
 [body.p_kind,body.p_atlas_id,body.p_expected_assignment,body.p_attempt_id,JSON.stringify(body.p_post),JSON.stringify(body.p_sessions)])))[0].id;
async function pageFor(user){
 const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 if(user)await c.addInitScript(id=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
  access_token:'test-'+id,refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id,email:'fake@example.test',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}}})),user);
 await c.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()), method=req.method();
  if([on,off].includes(url.origin))return method==='GET'?r.continue():r.abort();
  if(url.origin!==api)return r.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
  const respond=(status,json)=>r.fulfill({status,headers,json});
  if(method==='OPTIONS')return r.fulfill({status:204,headers});
  const name=url.pathname.split('/').pop();
  if(method==='GET'&&['profiles','saved_items'].includes(name))return respond(200,[]);
  if(method==='POST'&&[boardCapability,boardSave].includes(name)){
   assert.equal(req.headers().authorization,'Bearer test-'+user);
   const payload=req.postDataJSON();
   boardCalls.push({user,name,payload});
   try{
    if(name===boardCapability)return unavailable?respond(404,{code:'PGRST202'}):respond(200,await capability(user,payload.p_kind,payload.p_atlas_id));
    const receipt=await execute(user,payload);
    if(payload.p_post.post_type==='course'&&!lost){
     lost=true;
     return respond(503,{code:'fixture_lost_committed_response'});
    }
    return respond(200,receipt);
   }catch(e){return respond(e.code==='42501'?403:e.code==='PT409'?409:400,{code:e.code});}
  }
  // Existing guarded independent UI can fetch state but never starts a write by itself.
  if(method==='POST'&&!['cima_gym_gallery_public','cima_cms_description_public',
       'cima_org_own_description_proposal','cima_org_own_claim_state','cima_org_get_own_claim'].includes(name))
   unexpected.push(name);
  return respond(404,{code:'fixture_other_module'});
 });
 const p=await c.newPage();p.setDefaultTimeout(20000);
 return {c,p};
}

try{
 await db.exec(`
   create role anon nologin; create role authenticated nologin; create schema auth;
   create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
   create function auth.uid() returns uuid language sql stable set search_path='' as $f$
     select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
   grant usage on schema auth to anon,authenticated;`);
 for(const m of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
   '20261203210700_cima_cms_editorial_v1','20261204133000_cima_gym_gallery_presentation_v1',
   '20261204154000_cima_org_description_proposals_v1','20261204172000_cima_org_private_board_v1'])
  await db.exec(await readFile('supabase/migrations/'+m+'.sql','utf8'));
 for(const id of [gym.owner,cai.owner,admin])await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.test']);
 await q('insert into public.cima_admins(user_id) values($1)',[admin]);
 for(const x of [gym,cai,{kind:'cai',id:g0.organizationId,owner:cai.owner}]){
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$3)',[x.kind,x.id,x.id===gym.id?'gym-qa':x.id===cai.id?'cai-qa':'g0-qa']);
  await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,$4)",[x.kind,x.id,x.owner,x.kind==='gym'?'manager':'editor']);
 }
 await q("insert into cima_gallery_private.inventory(atlas_id,media_id,base_order,asset_sha256) values ($1,'cover-qa.webp',0,repeat('a',64))",[gym.id]);
 const unauthorized=promise=>assert.rejects(promise,e=>e.code==='42501');
 for(const user of [null,admin,gym.owner]){
  await unauthorized(runAs(user,q=>q('select * from cima_cms_private.org_board_posts')));
 }
 assert.equal(await capability(admin,gym.kind,gym.id),null);
 assert.equal(await capability(gym.owner,cai.kind,cai.id),null);
 assert.equal(await capability(cai.owner,gym.kind,gym.id),null);
 await unauthorized(capability(null,gym.kind,gym.id));
 browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--disable-webgl','--disable-background-networking']});
 async function dossier(user,origin,target,heading){
  const x=await pageFor(user);
  const response=await x.p.goto(origin+target,{waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  if(heading)await x.p.getByRole('heading',{name:heading}).first().waitFor();
  return x;
 }
 const canSee=p=>p.getByRole('region',{name:tabName,exact:true});
 const open=p=>p.getByRole('button',{name:'Nuova bozza',exact:true}).click();
 const send=p=>p.getByRole('button',{name:'Salva bozza privata',exact:true}).click();
 const checkAbsent=async x=>{ assert.equal(await canSee(x.p).count(),0);await x.c.close(); };
 const waitCapability=p=>p.waitForResponse(r=>r.url().endsWith('/rpc/'+boardCapability)&&r.request().method()==='POST');

 const offGym=await dossier(gym.owner,off,gym.path,/Boulder Center Corvara/i);
 await checkAbsent(offGym);
 const offCai=await dossier(cai.owner,off,cai.path,/Cuneo/i);
 await checkAbsent(offCai);
 assert.deepEqual(boardCalls,[]);
 const visitor=await dossier(null,on,gym.path,/Boulder Center Corvara/i);
 await checkAbsent(visitor);
 assert.deepEqual(boardCalls,[]);
 const unlabeled=await pageFor(gym.owner);
 let ready=waitCapability(unlabeled.p); await unlabeled.p.goto(on+cai.path);assert.equal(await (await ready).json(),null);await checkAbsent(unlabeled);
 const missing=await pageFor(gym.owner);
 unavailable=true;ready=waitCapability(missing.p);await missing.p.goto(on+gym.path);assert.equal((await ready).status(),404);
 await checkAbsent(missing);unavailable=false;

 const beforeG0=boardCalls.length;
 const g0Page=await dossier(cai.owner,on,'/sezioni-cai/'+g0.slug+'/',/./);
 await checkAbsent(g0Page);
 assert.equal(boardCalls.length,beforeG0);
 const index=await dossier(gym.owner,on,'/palestre/',/Palestre/i);
 await checkAbsent(index);
 assert.equal(boardCalls.length,beforeG0);

 const gymPage=await dossier(gym.owner,on,gym.path,/Boulder Center Corvara/i);const p=gymPage.p;
 await open(p); await p.getByRole('combobox',{name:'Contenuto',exact:true}).selectOption('course');
 await title(p).fill('Corso privato atomico');await body(p).fill('Dati sintetici del corso.');
 await p.getByRole('combobox',{name:'Tipo di corso',exact:true}).selectOption('indoor');
 await p.getByLabel('Nome del luogo',{exact:true}).fill('Palestra di prova');
 await p.getByLabel('Posti disponibili',{exact:true}).fill('0');
 await p.getByLabel('Inizio',{exact:true}).fill('2027-01-21T18:00');
 await p.getByLabel('Fine',{exact:true}).fill('2027-01-21T19:30');
 await send(p);
 await p.getByText(/Salvataggio non confermato/).waitFor();
 assert.equal(await saved(p).count(),0);
 await p.getByRole('button',{name:'Riprova il salvataggio',exact:true}).click();await saved(p).waitFor();
 assert.equal(await p.getByRole('button',{name:/Pubblica/}).count(),0);
 await gymPage.c.close();

 const caiPage=await dossier(cai.owner,on,cai.path,/Cuneo/i);
 await open(caiPage.p);await title(caiPage.p).fill('Notizia privata');await body(caiPage.p).fill('Bozza testuale sintetica.');
 await send(caiPage.p);await saved(caiPage.p).waitFor();
 await caiPage.c.close();

 const attempts=boardCalls.filter(call=>call.name===boardSave);
 assert.equal(attempts.length,3);
 assert.deepEqual(attempts[0],attempts[1]);
 assert.equal(attempts[2].payload.p_atlas_id,cai.id);
 const payload=attempts[0].payload;
 const first=await execute(gym.owner,payload);
 assert.match(first,/^[a-f0-9-]{36}$/);
 assert.equal(first,(await q('select id from cima_cms_private.org_board_posts where atlas_id=$1',[gym.id]))[0].id);
 const rejects=(attempt,code,user=gym.owner)=>assert.rejects(execute(user,attempt),e=>e.code===code);
 await rejects({...payload,p_post:{...payload.p_post,title:'Payload diverso'}},'PT409');
 await rejects(payload,'42501',cai.owner);
 await rejects({...payload,p_kind:cai.kind,p_atlas_id:cai.id},'42501');
 await rejects({...payload,p_attempt_id:'00000000-0000-4000-8000-00000000f001',
   p_sessions:[{...payload.p_sessions[0],ends_at:payload.p_sessions[0].starts_at}]},'23514');
 const news={...attempts[2].payload,p_attempt_id:'00000000-0000-4000-8000-00000000f002'};
 await rejects({...news,p_post:{...news.p_post,hero_media_id:'cover-qa.webp'}},'22023',cai.owner);
 await rejects({...payload,p_attempt_id:'00000000-0000-4000-8000-00000000f003',
   p_post:{...payload.p_post,hero_url:'https://synthetic.example.test/no.jpg'}},'22023');
 // Same-target approved media can be referenced without any external URL.
 // Roll back the synthetic positive test, leaving only the two UI drafts.
 const rollback=new Error('fixture rollback after approved asset check');
 await assert.rejects(db.transaction(async tx=>{
  await tx.exec('set local role authenticated');
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[gym.owner]);
  const image={post_type:'news',title:'Prova ID approvato',body:'Solo fixture',hero_media_id:'cover-qa.webp'};
  const result=await tx.query('select public.cima_org_save_board_draft($1,$2,$3,$4,$5::jsonb,$6::jsonb) as id',
    [gym.kind,gym.id,payload.p_expected_assignment,'00000000-0000-4000-8000-00000000f004',JSON.stringify(image),'[]']);
  assert.match(result.rows[0].id,/^[a-f0-9-]{36}$/);
  throw rollback;
 }),e=>e===rollback);
 await rejects({...payload,p_attempt_id:'00000000-0000-4000-8000-00000000f005',
   p_post:{...payload.p_post,hero_media_id:'unknown-qa.webp'}},'22023');
 await q("update public.cima_org_assignments set revoked_at=now() where user_id=$1",[gym.owner]);
 await rejects(payload,'42501');
 await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym',$1,$2,'manager')",[gym.id,gym.owner]);
 await rejects(payload,'PT409');
 assert.deepEqual(await q("select post_type,status,places_available,fee_minor from cima_cms_private.org_board_posts order by post_type"),[
   {post_type:'course',status:'draft',places_available:0,fee_minor:null},
   {post_type:'news',status:'draft',places_available:null,fee_minor:null}]);
 const sessions=await q('select starts_at,ends_at,timezone from cima_cms_private.org_board_course_sessions');
 assert.equal(sessions.length,1);assert.equal(sessions[0].starts_at.toISOString(),'2027-01-21T17:00:00.000Z');
 assert.equal(sessions[0].ends_at-sessions[0].starts_at,90*60*1000);assert.equal(sessions[0].timezone,'Europe/Rome');
 assert.deepEqual(unexpected,[]);
 console.log('PASS gym and CAI real routes: OFF/build, scoped drafts, lost response replay, stale/foreign/revoked ACL, invalid session rollback, zero public rows.');
}finally{await browser?.close();await db.close();}
