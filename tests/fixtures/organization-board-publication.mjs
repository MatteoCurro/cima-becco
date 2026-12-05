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
const richQa=process.env.BOARD_QA_RICH==='1';
const richOff='http://127.0.0.1:5497';
const gym={kind:'gym',id:'it-gym-0135',path:'/palestre/boulder-center-corvara/',owner:'00000000-0000-4000-8000-0000000000a1'};
const cai={kind:'cai',id:'org:cai:sezione:9212006',path:'/sezioni-cai/cai-cuneo/',owner:'00000000-0000-4000-8000-0000000000b2'};
const admin='00000000-0000-4000-8000-0000000000ad', editor='00000000-0000-4000-8000-0000000000e1';
const boardCapability='cima_org_board_draft_assignment', boardSave='cima_org_save_board_draft';
const boardList='cima_org_list_board_drafts', boardGet='cima_org_get_board_draft', boardUpdate='cima_org_update_board_draft';
const boardCalls=[], unexpected=[];
let lost=false,browser,testedRichDraftId=null;
const boardState='cima_org_board_publication_state', boardChange='cima_org_set_board_publication', boardPublic='cima_org_read_published_board';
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
const readPublic=async(p,user=null)=>(await runAs(user,q=>q('select public.cima_org_read_published_board($1,$2) as result',
 [p.p_kind??p.kind,p.p_atlas_id??p.id])))[0].result;
const state=async(user,p)=>(await runAs(user,q=>q('select public.cima_org_board_publication_state($1,$2,$3,$4) as result',
 [...args(p),p.p_draft_id])))[0].result;
const change=async(user,p)=>(await runAs(user,q=>q('select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',
 [...args(p),p.p_draft_id,p.p_expected_revision,p.p_expected_published_revision,p.p_expected_publication_generation,p.p_action])))[0].result;
async function pageFor(user){
 const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 if(user)await c.addInitScript(id=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
  access_token:'test-'+id,refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id,email:'fake@example.test',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}}})),user);
 await c.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()), method=req.method();
  if([on,off,...(richQa?[richOff]:[])].includes(url.origin))return method==='GET'?r.continue():r.abort();
  if(url.origin!==api)return r.abort();
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
  const respond=(status,json)=>r.fulfill({status,headers,json});
  if(method==='OPTIONS')return r.fulfill({status:204,headers});
  const name=url.pathname.split('/').pop();
  if(method==='GET'&&url.pathname==='/auth/v1/user')return respond(user?200:401,user?{id:user,email:'fake@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{},is_anonymous:false}:{});
  if(method==='GET'&&name==='cima_org_targets'){
   const target=[gym,cai].find(x=>'eq.'+x.id===url.searchParams.get('atlas_id')&&'eq.'+x.kind===url.searchParams.get('kind'));
   return respond(200,target?{kind:target.kind,atlas_id:target.id,slug:target.path.split('/')[2],display_name:target===gym?'Boulder Center Corvara':'CAI Cuneo',active:true}:null);
  }
  if(method==='GET'&&name==='cima_org_claims')return respond(200,null);
  if(method==='POST'&&name==='cima_org_own_description_proposal'){
   const p=req.postDataJSON();
   try{return respond(200,(await runAs(user,q=>q('select * from public.cima_org_own_description_proposal($1,$2)',[p.p_kind,p.p_atlas_id]))));}catch(e){return respond(403,{code:e.code});}
  }
  if(method==='GET'&&['profiles','saved_items'].includes(name))return respond(200,[]);
  if(method==='POST'&&[boardCapability,boardSave,boardList,boardGet,boardUpdate,boardState,boardChange,boardPublic].includes(name)){
   assert.equal(req.headers().authorization,user?'Bearer test-'+user:'Bearer local-fixture-public');
   const payload=req.postDataJSON();
   boardCalls.push({user,name,payload});
   try{
    if(name===boardCapability)return respond(200,await capability(user,payload.p_kind,payload.p_atlas_id));
    if(name===boardList)return respond(200,await list(user,payload));
    if(name===boardGet)return respond(200,await get(user,payload));
    if(name===boardPublic)return respond(200,await readPublic(payload,user));
    if(name===boardState)return respond(200,await state(user,payload));
    const receipt=await (name===boardUpdate?update:name===boardChange?change:execute)(user,payload);
    if(name===boardChange&&payload.p_action==='publish'&&!lost){
     lost=true;
     return respond(503,{code:'fixture_lost_committed_response'});
    }
    return respond(200,receipt);
   }catch(e){return respond(e.code==='42501'?403:e.code==='PT409'?409:e.code==='PT404'?404:400,{code:e.code});}
  }
  if(method==='POST'&&name==='cima_org_is_admin')return respond(200,user===admin);
  if(method==='POST'&&name==='cima_org_description_submission_status')return respond(200,[]);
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
   '20261204154000_cima_org_description_proposals_v1','20261204172000_cima_org_private_board_v1','20261204174500_cima_org_private_board_revisions_v1',
   '20261204181000_cima_org_board_publication_v1',...(richQa?['20261205004000_cima_org_board_news_body_v1']:[])])
  await db.exec(await readFile('supabase/migrations/'+m+'.sql','utf8'));
 const operations=name=>readFile('supabase/operations/org_board_'+name+'.sql','utf8').then(sql=>db.exec(sql));
 const boardPermit=async()=>(await q("select has_function_privilege('authenticated','public.cima_org_board_draft_assignment(text,text)','execute') as allowed"))[0].allowed;
 assert.equal(await boardPermit(),false);
 await operations('private_open');
 assert.equal(await boardPermit(),true);
 for(const id of [gym.owner,cai.owner,editor,admin])await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.test']);
 await q('insert into public.cima_admins(user_id) values($1)',[admin]);
 for(const x of [gym,cai,{kind:'cai',id:g0.organizationId,owner:cai.owner}]){
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$3)',[x.kind,x.id,x.id===gym.id?'gym-qa':x.id===cai.id?'cai-qa':'g0-qa']);
  await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,$4)",[x.kind,x.id,x.owner,x.id===g0.organizationId?'editor':'manager']);
 }
 await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('cai',$1,$2,'editor')",[cai.id,editor]);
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
 const managePath=t=>'/gestione/?'+new URLSearchParams({tipo:t.kind,scheda:t.id});
 async function workspace(user,target,heading){
  const x=await dossier(user,on,target.path,heading);
  const a=x.p.getByRole('link',{name:'Gestisci scheda',exact:true});
  await a.waitFor();
  assert.equal(await canSee(x.p).count(),0);
  await a.click();
  await x.p.waitForURL(u=>u.pathname==='/gestione/');
  assert.equal(new URL(x.p.url()).search,managePath(target).split('/gestione/')[1]);
  await canSee(x.p).waitFor();
  assert.equal(await x.p.getByRole('link',{name:'Visualizza scheda',exact:true}).getAttribute('href'),target.path);
  return x;
 }
 const open=p=>p.getByRole('button',{name:'Nuova bozza',exact:true}).click();
 const send=p=>p.getByRole('button',{name:'Salva bozza privata',exact:true}).click();

 const publicRegion=p=>p.getByRole('region',{name:'Bacheca dell’organizzazione',exact:true});
 const resume=(p,name)=>p.getByRole('button',{name:'Continua '+name,exact:true}).click();
 const ready=p=>p.getByRole('button',{name:'Salva e segna pronta',exact:true}).click();
 const publish=async p=>{
  await p.getByRole('button',{name:'Pubblica',exact:true}).click();
  await p.getByRole('button',{name:'Conferma pubblicazione',exact:true}).click();
  await p.getByText('Versione pubblicata nel dossier.',{exact:true}).waitFor();
 };
 const withdraw=async p=>{
  await p.getByRole('button',{name:'Ritira',exact:true}).click();
  await p.getByRole('button',{name:'Conferma ritiro',exact:true}).click();
  await p.getByText('Pubblicazione ritirata dal dossier.',{exact:true}).waitFor();
 };
 const absent=async x=>{
  assert.equal(await canSee(x.p).count(),0);
  assert.equal(await publicRegion(x.p).count(),0);
  await x.c.close();
 };
 const offGym=await dossier(gym.owner,off,gym.path,/Boulder Center Corvara/i);
 await absent(offGym);
 const offCai=await dossier(cai.owner,off,cai.path,/Cuneo/i);
 await absent(offCai);
 assert.deepEqual(boardCalls,[]);
 const index=await dossier(gym.owner,on,'/palestre/',/Palestre/i);
 await absent(index);
 const g0Page=await dossier(cai.owner,on,'/sezioni-cai/'+g0.slug+'/',/./);
 await absent(g0Page);
 assert.deepEqual(boardCalls,[]);
 assert.deepEqual(await readPublic(gym),[]);
 assert.deepEqual(await readPublic(cai),[]);

 const offWorkspace=await dossier(gym.owner,off,managePath(gym),/Gestisci scheda/i);
 await offWorkspace.p.getByRole('link',{name:'Visualizza scheda'}).waitFor();await absent(offWorkspace);
 const outsider=await dossier(cai.owner,on,managePath(gym),/Gestisci scheda/i);
 await outsider.p.getByText('Non risulta un incarico attivo per questa scheda.',{exact:true}).waitFor();await absent(outsider);
 const anonWorkspace=await dossier(null,on,managePath(gym),/Gestisci scheda/i);
 await anonWorkspace.p.getByText('Accedi con l’account a cui è stata affidata la scheda.',{exact:true}).waitFor();await absent(anonWorkspace);
 const gymPage=await workspace(gym.owner,gym,/Boulder Center Corvara/i); const p=gymPage.p;
 await open(p);await p.getByRole('combobox',{name:'Contenuto',exact:true}).selectOption('course');
 await title(p).fill('Corso privato atomico');await body(p).fill('Prima versione pubblicabile di prova.');
 await p.getByRole('combobox',{name:'Tipo di corso',exact:true}).selectOption('indoor');
 await p.getByLabel('Nome del luogo',{exact:true}).fill('Palestra di prova');
 await p.getByLabel('Punto di ritrovo',{exact:true}).fill('Ritrovo privato sintetico');
 await p.getByLabel('Posti disponibili',{exact:true}).fill('0');
 await p.getByLabel('Inizio',{exact:true}).fill('2027-01-21T18:00');
 await p.getByLabel('Fine',{exact:true}).fill('2027-01-21T19:30');
 await send(p);await saved(p).waitFor();
 await resume(p,'Corso privato atomico');await ready(p);
 await p.getByText(/Versione 2/).first().waitFor();
 const gymDraft=boardCalls.findLast(call=>call.name===boardUpdate&&call.user===gym.owner).payload;
 const publishArgs={...gymDraft,p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'};
 assert.equal((await state(gym.owner,gymDraft)).enabled,false);
 assert.equal(await p.getByRole('button',{name:'Pubblica',exact:true}).count(),0);
 await unauthorized(change(gym.owner,publishArgs));
 await operations('public_open');
 await p.reload();
 await resume(p,'Corso privato atomico');
 assert.deepEqual(await readPublic(gym),[]);  // Ready remains private.
 const anonGym=await dossier(null,on,gym.path,/Boulder Center Corvara/i);
 assert.equal(await publicRegion(anonGym.p).count(),0);
 await publish(p); // First publish deliberately loses the write response; reread confirms it.
 assert.equal(await publicRegion(p).count(),0);
 await anonGym.p.reload();
 await publicRegion(anonGym.p).getByRole('heading',{name:'Corso privato atomico',exact:true}).waitFor();
 await publicRegion(anonGym.p).getByText(/Prima versione pubblicabile/).waitFor();
 assert.equal(await publicRegion(anonGym.p).getByText(/Ritrovo privato sintetico/).count(),0);
 const [old]=await readPublic(gym);
 assert.equal(old.places_available,0);
 assert.equal(old.sessions.length,1);
 assert.equal(old.sessions[0].timezone,'Europe/Rome');
 assert.notEqual(old.id,gymDraft.p_draft_id);
 for(const hidden of ['author','user_id','assignment_id','draft_id','attempt_id','meeting_point','location_street_address']){
  assert(!Object.hasOwn(old,hidden),hidden);
 }

 await withdraw(p);
 const withdrawn=await state(gym.owner,gymDraft);
 assert.equal(withdrawn.draft_revision,2);
 assert.equal(withdrawn.publication_generation,2);
 assert.equal(withdrawn.published_revision,null);
 await assert.rejects(change(gym.owner,publishArgs),e=>e.code==='PT409');
 assert.deepEqual(await readPublic(gym),[]);
 await publish(p);
 assert.equal((await readPublic(gym))[0].id,old.id);

 await body(p).fill('Seconda versione resta privata finché non pubblicata.');
 await ready(p);await p.getByText(/Versione 3/).first().waitFor();
 assert.equal((await readPublic(gym))[0].body,'Prima versione pubblicabile di prova.');
 await anonGym.p.reload();
 await publicRegion(anonGym.p).getByText(/Prima versione pubblicabile/).waitFor();
 assert.equal(await publicRegion(anonGym.p).getByText(/Seconda versione/).count(),0);
 await assert.rejects(change(gym.owner,publishArgs),e=>e.code==='PT409');
 await publish(p);
 await anonGym.p.reload();
 await publicRegion(anonGym.p).getByText(/Seconda versione resta privata/).waitFor();
 const [latest]=await readPublic(gym);
 assert.equal(latest.body,'Seconda versione resta privata finché non pubblicata.');
 assert.equal(latest.id,old.id);
 await withdraw(p);
 assert.deepEqual(await readPublic(gym),[]);
 const nextRead=anonGym.p.waitForResponse(r=>r.url().endsWith('/rpc/'+boardPublic));
 await anonGym.p.reload();
 assert.deepEqual(await (await nextRead).json(),[]);
 assert.equal(await publicRegion(anonGym.p).count(),0);
 await anonGym.c.close();

 const caiPage=await workspace(cai.owner,cai,/Cuneo/i);const cp=caiPage.p;
 await open(cp);await title(cp).fill('Notizia privata CAI');await body(cp).fill('Notizia sintetica di verifica per il dossier.');
 await send(cp);await saved(cp).waitFor();await resume(cp,'Notizia privata CAI');await ready(cp);
 await cp.getByText(/Versione 2/).first().waitFor();await publish(cp);
 const anonCai=await dossier(null,on,cai.path,/Cuneo/i);
 await publicRegion(anonCai.p).getByRole('heading',{name:'Notizia privata CAI',exact:true}).waitFor();
 const [news]=await readPublic(cai);
 assert.equal(news.post_type,'news');assert.equal(news.hero_media_id,null);assert.deepEqual(news.sessions,[]);
 if(richQa){
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  const noChunk=new Set();
  cp.on('request',r=>{if(/OrganizationNewsBodyEditor/.test(new URL(r.url()).pathname))noChunk.add(r.url());});
  assert.equal(await button(cp,'Inizia con il testo formattato').count(),0,'legacy news must not be converted');
  await button(cp,'Torna alle bozze senza salvare').click();
  await open(cp);
  await title(cp).fill('Notizia formattata fixture');
  await button(cp,'Inizia con il testo formattato').click();
  const rich=cp.getByRole('textbox',{name:'Testo della notizia',exact:true});await rich.waitFor();
  assert(noChunk.size>0,'rich editor not loaded on demand');
  await button(cp,'Titolo').click();await button(cp,'Grassetto').click();
  const copy='Apertura serale di prova';
  await rich.pressSequentially(copy);
  await rich.locator('h2 strong').waitFor();
  await send(cp);await saved(cp).waitFor();
  const submitted=boardCalls.findLast(call=>call.name===boardSave&&call.user===cai.owner).payload;
  assert.equal(submitted.p_post.body_v1.version,1);assert.equal(submitted.p_post.body_v1.body.content[0].type,'heading');
  assert.equal(submitted.p_post.body_v1.body.content[0].content[0].marks[0].type,'bold');
  await resume(cp,'Notizia formattata fixture');
  await cp.getByRole('region',{name:'Anteprima del testo'}).locator('h2 strong').waitFor();
  assert.equal((await readPublic(cai)).length,1,'draft is not public');
  await ready(cp);await cp.getByText(/Versione 2/).first().waitFor();
  const richUpdate=boardCalls.findLast(call=>call.name===boardUpdate&&call.user===cai.owner).payload;
  testedRichDraftId=richUpdate.p_draft_id;
  assert.deepEqual((await get(cai.owner,richUpdate)).post.body_v1,richUpdate.p_post.body_v1);
  assert.equal((await get(cai.owner,richUpdate)).post.body,copy);
  await publish(cp);
  await anonCai.p.reload();
  await publicRegion(anonCai.p).locator('h2 strong').first().waitFor();
  assert.equal(await publicRegion(anonCai.p).locator('h2 strong').first().textContent(),copy);
  const configOff=await dossier(cai.owner,richOff,managePath(cai),/Gestisci scheda/i);
  await canSee(configOff.p).waitFor();await resume(configOff.p,'Notizia formattata fixture');
  assert.equal(await button(configOff.p,'Salva modifiche').isDisabled(),true);
  assert.equal(await body(configOff.p).count(),0);
  assert.equal(await configOff.p.getByRole('textbox',{name:'Testo della notizia'}).count(),0);
  await configOff.p.getByText(/L’editor non è attivo/).waitFor();
  await configOff.p.getByRole('region',{name:'Anteprima del testo'}).locator('h2 strong').waitFor();
  await configOff.c.close();
  await button(cp,'Modifica testo formattato').click();
  await rich.locator('h2 strong').waitFor();
  assert.equal(await rich.locator('h2 strong').textContent(),copy);
  await withdraw(cp);
  console.log('PASS real rich news UI → SQL → CAS revision 2 → public and reopened formatting; OFF read-only and old format unmodified');
 }
 await anonCai.c.close();
 await caiPage.c.close();

 const editorAssignment=await capability(editor,cai.kind,cai.id);
 const editorArgs={p_kind:cai.kind,p_atlas_id:cai.id,p_expected_assignment:editorAssignment,p_attempt_id:attempt(7100),
  p_post:{post_type:'news',title:'Solo redattore',body:'Bozza del redattore.'},p_sessions:[]};
 const editorDraft=await execute(editor,editorArgs);
 const editorPublish={...editorArgs,p_draft_id:editorDraft,p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'};
 await update(editor,{...editorPublish,p_attempt_id:attempt(7101),p_expected_revision:1,p_for_review:true});
 assert.equal((await state(editor,editorPublish)).can_publish,false);
 await unauthorized(change(editor,editorPublish));
 await unauthorized(change(admin,publishArgs));
 await unauthorized(change(cai.owner,publishArgs));
 assert.equal((await readPublic(cai)).length,1);

 // An eligible stored gallery ID can appear, and its later deactivation redacts only the image.
 const heroDraftArgs={p_kind:gym.kind,p_atlas_id:gym.id,p_expected_assignment:gymDraft.p_expected_assignment,
  p_attempt_id:attempt(7102),p_post:{post_type:'news',title:'Asset sintetico',body:'Prova locale.',hero_media_id:'cover-qa.webp'},p_sessions:[]};
 const heroDraft=await execute(gym.owner,heroDraftArgs);
 const {hero_media_id:unused,...heroEdit}=heroDraftArgs.p_post;
 const heroCommand={...heroDraftArgs,p_draft_id:heroDraft,p_expected_revision:2,p_expected_published_revision:null,p_expected_publication_generation:0,p_action:'publish'};
 await update(gym.owner,{...heroCommand,p_attempt_id:attempt(7103),p_post:heroEdit,p_expected_revision:1,p_for_review:true});
 await change(gym.owner,heroCommand);
 assert.equal((await readPublic(gym))[0].hero_media_id,'cover-qa.webp');
 await q("update cima_gallery_private.inventory set active=false where (atlas_id,media_id)=($1,'cover-qa.webp')",[gym.id]);
 assert.equal((await readPublic(gym))[0].hero_media_id,null);
 await change(gym.owner,{...heroCommand,p_action:'withdraw',p_expected_published_revision:2,p_expected_publication_generation:1});
 assert.deepEqual(await readPublic(gym),[]);

 await publish(p);  // Explicit republish, enough to observe assignment revocation.
 const lastGymChange=boardCalls.findLast(call=>call.name===boardChange&&call.user===gym.owner).payload;
 await q('update public.cima_org_assignments set revoked_at=now() where user_id=$1',[gym.owner]);
 assert.deepEqual(await readPublic(gym),[]);
 await unauthorized(change(gym.owner,{...lastGymChange,p_action:'withdraw',p_expected_published_revision:3}));
 await body(p).fill('Nuovo testo dopo revoca, da non salvare.');
 await ready(p);
 await p.getByText('L’incarico non è più confermato per questa scheda.',{exact:true}).waitFor();
 assert.equal(await body(p).count(),0);
 assert.equal((await q('select count(*)::int as n from cima_cms_private.org_board_publications where draft_id=$1',[gymDraft.p_draft_id]))[0].n,6);
 await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym',$1,$2,'manager')",[gym.id,gym.owner]);
 assert.deepEqual(await readPublic(gym),[]);
 await assert.rejects(change(gym.owner,lastGymChange),e=>e.code==='PT409');
 await gymPage.c.close();
 await q("update public.cima_org_assignments set valid_from=now()-interval '2 days',valid_until=now()-interval '1 day' where user_id=$1",[cai.owner]);
 assert.deepEqual(await readPublic(cai),[]);
 assert.equal((await q("select count(*)::int as n from cima_cms_private.org_board_publications where kind='cai' and ($1::uuid is null or draft_id<>$1)",[testedRichDraftId]))[0].n,1);

 await operations('close');
 assert.equal(await boardPermit(),false);
 assert.deepEqual(await readPublic(gym),[]);
 assert.deepEqual(unexpected,[]);
 console.log('PASS gym and CAI real routes: double OFF, private ready, explicit snapshot/republication/withdrawal, hidden upon revocation; editor/admin/cross-target denied.');
}finally{await browser?.close();await db.close();}
