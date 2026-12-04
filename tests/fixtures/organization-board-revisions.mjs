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
const boardList='cima_org_list_board_drafts', boardGet='cima_org_get_board_draft', boardUpdate='cima_org_update_board_draft';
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
const args=p=>[p.p_kind,p.p_atlas_id,p.p_expected_assignment];
const list=async(user,p)=>(await runAs(user,q=>q('select public.cima_org_list_board_drafts($1,$2,$3,$4) as result',
 [...args(p),p.p_before_id??null])))[0].result;
const get=async(user,p)=>(await runAs(user,q=>q('select public.cima_org_get_board_draft($1,$2,$3,$4) as result',
 [...args(p),p.p_draft_id])))[0].result;
const update=async(user,p)=>(await runAs(user,q=>q('select public.cima_org_update_board_draft($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) as result',
 [...args(p),p.p_draft_id,p.p_expected_revision,p.p_attempt_id,JSON.stringify(p.p_post),JSON.stringify(p.p_sessions),p.p_for_review])))[0].result;
const attempt=i=>'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0');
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
  if(method==='POST'&&[boardCapability,boardSave,boardList,boardGet,boardUpdate].includes(name)){
   assert.equal(req.headers().authorization,'Bearer test-'+user);
   const payload=req.postDataJSON();
   boardCalls.push({user,name,payload});
   try{
    if(name===boardCapability)return unavailable?respond(404,{code:'PGRST202'}):respond(200,await capability(user,payload.p_kind,payload.p_atlas_id));
    if(name===boardList)return respond(200,await list(user,payload));
    if(name===boardGet)return respond(200,await get(user,payload));
    const receipt=await (name===boardUpdate?update:execute)(user,payload);
    if(name===boardUpdate&&payload.p_for_review&&!lost){
     lost=true;
     return respond(503,{code:'fixture_lost_committed_response'});
    }
    return respond(200,receipt);
   }catch(e){return respond(e.code==='42501'?403:e.code==='PT409'?409:e.code==='PT404'?404:400,{code:e.code});}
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
   '20261204154000_cima_org_description_proposals_v1','20261204172000_cima_org_private_board_v1','20261204174500_cima_org_private_board_revisions_v1'])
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
 const listing=page=>page.getByRole('heading',{name:'Le mie bozze',exact:true});
 const resume=(page,name)=>page.getByRole('button',{name:'Continua '+name,exact:true}).click();
 await listing(p).waitFor();
 await open(p);await p.getByRole('combobox',{name:'Contenuto',exact:true}).selectOption('course');
 await title(p).fill('Corso privato atomico');await body(p).fill('Dati sintetici iniziali.');
 await p.getByRole('combobox',{name:'Tipo di corso',exact:true}).selectOption('indoor');
 await p.getByLabel('Nome del luogo',{exact:true}).fill('Palestra di prova');
 await p.getByLabel('Posti disponibili',{exact:true}).fill('0');
 await p.getByLabel('Inizio',{exact:true}).fill('2027-01-21T18:00');
 await p.getByLabel('Fine',{exact:true}).fill('2027-01-21T19:30');
 await send(p);await saved(p).waitFor();

 // A second tab opens the same version before the first tab changes it.
 const stalePage=await dossier(gym.owner,on,gym.path,/Boulder Center Corvara/i);
 await resume(stalePage.p,'Corso privato atomico');
 assert.equal(await body(stalePage.p).inputValue(),'Dati sintetici iniziali.');
 await resume(p,'Corso privato atomico');
 assert.equal(await p.getByLabel('Inizio',{exact:true}).inputValue(),'2027-01-21T18:00');
 await body(p).fill('Candidato privato per verifica interna.');
 await p.getByRole('button',{name:'Salva e segna pronta',exact:true}).click();
 await p.getByText(/Salvataggio non confermato/).waitFor();
 assert.equal(await saved(p).count(),0);
 await p.getByRole('button',{name:'Riprova il salvataggio',exact:true}).click();
 await p.getByText(/Versione 2/).first().waitFor();
 await p.getByText(/Pronta per verifica interna/).first().waitFor();
 assert.equal(await p.getByRole('button',{name:/Pubblica|Invia/}).count(),0);
 const readyAttempt=boardCalls.find(call=>call.name===boardUpdate&&call.user===gym.owner&&call.payload.p_for_review).payload;
 assert.equal(await update(gym.owner,readyAttempt),2);
 await assert.rejects(update(gym.owner,{...readyAttempt,p_post:{...readyAttempt.p_post,body:'Payload diverso'}}),e=>e.code==='PT409');
 assert.equal((await get(gym.owner,readyAttempt)).post.body,'Candidato privato per verifica interna.');

 await body(stalePage.p).fill('Testo locale non sovrascritto.');
 await stalePage.p.getByRole('button',{name:'Salva modifiche',exact:true}).click();
 await stalePage.p.getByRole('button',{name:'Carica la versione corrente',exact:true}).waitFor();
 assert.equal(await body(stalePage.p).inputValue(),'Testo locale non sovrascritto.');
 await stalePage.p.getByRole('button',{name:'Carica la versione corrente',exact:true}).click();
 await stalePage.p.getByText(/Versione 2/).first().waitFor();
 assert.equal(await body(stalePage.p).inputValue(),'Candidato privato per verifica interna.');
 await body(stalePage.p).fill('Seconda modifica privata.');
 await stalePage.p.getByRole('button',{name:'Salva modifiche',exact:true}).click();
 await stalePage.p.getByText(/Versione 3/).first().waitFor();
 assert.equal(await stalePage.p.getByText(/Pronta per verifica interna/).count(),0);
 await gymPage.c.close();await stalePage.c.close();

 const caiPage=await dossier(cai.owner,on,cai.path,/Cuneo/i);
 await open(caiPage.p);await title(caiPage.p).fill('Notizia privata');await body(caiPage.p).fill('Bozza testuale sintetica.');
 await send(caiPage.p);await saved(caiPage.p).waitFor();
 await resume(caiPage.p,'Notizia privata');
 assert.equal(await body(caiPage.p).inputValue(),'Bozza testuale sintetica.');
 await body(caiPage.p).fill('Testo CAI aggiornato privatamente.');
 await caiPage.p.getByRole('button',{name:'Salva modifiche',exact:true}).click();
 await caiPage.p.getByText(/Versione 2/).first().waitFor();await caiPage.c.close();

 const writes=boardCalls.filter(call=>call.name===boardUpdate);
 const retried=writes.filter(call=>call.user===gym.owner&&call.payload.p_for_review);
 assert.equal(retried.length,2);assert.deepEqual(retried[0],retried[1]);
 const gymArgs=retried[0].payload;
 const caiArgs=writes.find(call=>call.user===cai.owner).payload;
 const rejected=(promise,code)=>assert.rejects(promise,e=>e.code===code);
 await rejected(update(gym.owner,gymArgs),'PT409'); // Superseded attempt cannot overwrite v3.
 await rejected(update(gym.owner,{...gymArgs,p_expected_revision:3,p_attempt_id:attempt(7001),
   p_sessions:[{...gymArgs.p_sessions[0],ends_at:gymArgs.p_sessions[0].starts_at}]}),'23514');
 const current=await get(gym.owner,gymArgs);
 assert.equal(current.revision,3); assert.equal(current.review_ready,false);
 assert.equal(current.post.body,'Seconda modifica privata.');
 assert.equal(current.sessions.length,1);
 assert.equal(current.sessions[0].timezone,'Europe/Rome');
 assert.equal(Date.parse(current.sessions[0].starts_at),Date.parse('2027-01-21T17:00:00Z'));

 await rejected(list(gym.owner,caiArgs),'42501');
 await rejected(get(gym.owner,{...gymArgs,p_draft_id:caiArgs.p_draft_id}),'PT404');
 await rejected(get(gym.owner,{...gymArgs,p_draft_id:attempt(7002)}),'PT404');
 await rejected(update(gym.owner,{...gymArgs,p_draft_id:caiArgs.p_draft_id}),'PT404');
 await rejected(list(gym.owner,{...gymArgs,p_before_id:caiArgs.p_draft_id}),'PT404');
 await rejected(get(null,gymArgs),'42501');

 // Seed additional same-scope drafts through real create RPC, then exercise its keyset.
 for(let i=0;i<11;i++)await execute(cai.owner,{...caiArgs,p_attempt_id:attempt(7100+i),
   p_post:{post_type:'news',title:'Fixture pagina '+i,body:'Solo prova locale.'},p_sessions:[]});
 const first=await list(cai.owner,caiArgs);
 const second=await list(cai.owner,{...caiArgs,p_before_id:first.at(-1).id});
 assert.equal(first.length,10);assert.equal(second.length,2);
 assert.equal(new Set([...first,...second].map(x=>x.id)).size,12);

 await q('update public.cima_org_assignments set revoked_at=now() where user_id=$1',[gym.owner]);
 await rejected(update(gym.owner,gymArgs),'42501');
 await rejected(list(gym.owner,gymArgs),'42501');
 await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym',$1,$2,'manager')",[gym.id,gym.owner]);
 const newScope={...gymArgs,p_expected_assignment:await capability(gym.owner,gym.kind,gym.id)};
 assert.deepEqual(await list(gym.owner,newScope),[]);
 await rejected(get(gym.owner,newScope),'PT404');
 await rejected(update(gym.owner,gymArgs),'PT409');
 const stored=await q('select status,body from cima_cms_private.org_board_posts where id=$1',[gymArgs.p_draft_id]);
 assert.deepEqual(stored,[{status:'draft',body:'Seconda modifica privata.'}]);
 assert.deepEqual(unexpected,[]);
 console.log('PASS gym and CAI real routes: OFF, reopen and revise, private ready marker, atomic retry/CAS and rollback, paginated scope and revocation.');
}finally{await browser?.close();await db.close();}
