/** Disposable runner only: no endpoint or connection override to any remote service. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const api='http://127.0.0.1:54321';
const site='http://127.0.0.1:38007';
const fixture=process.env.CMS_FIXTURE_FILE;
const seed=process.argv.includes('--seed');
const checkOnly=process.argv.includes('--check-env');
const service=process.env.CMS_LOCAL_SERVICE_KEY;
const anonKey=process.env.CMS_LOCAL_ANON_KEY;
const roles=['admin','normal','volunteer','unverified'];
const target='it-gym-0001';
const restTarget='org:cai:sezione:9212006';
assert(fixture && path.isAbsolute(fixture), 'Required: absolute CMS_FIXTURE_FILE');
assert(anonKey, 'Required: CMS_LOCAL_ANON_KEY');
if(seed) assert(service, 'Required in seed only: CMS_LOCAL_SERVICE_KEY');
else assert(!service, 'Forbidden in Chromium: CMS_LOCAL_SERVICE_KEY');
async function assertFixtureTargetsDoNotCollide(){
 const catalog=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms;
 const cai=JSON.parse(await readFile('public/data/atlas/cai-organizations-v1.json','utf8')).entities;
 assert(Array.isArray(catalog));
 assert(catalog.some(x=>x.id===target&&x.slug==='king-rock-verona'));
 assert(cai.some(x=>x.organizationId===restTarget&&x.slug==='cai-cuneo'));
}
if (seed) await assertFixtureTargetsDoNotCollide();
if(checkOnly) {
 console.log(seed ? 'PASS env: local fixture + anon + service (seed), no request'
  : 'PASS env: local fixture + anon only (Chromium), no request');
 process.exit(0);
}
const rpcUrl=name=>api+'/rest/v1/rpc/'+name;
const rpc=(name,key,data)=>fetch(rpcUrl(name),{method:'POST',
  headers:{apikey:anonKey,authorization:'Bearer '+(key??anonKey),'content-type':'application/json'},
  body:JSON.stringify(data)});

if(seed){
 const accounts={};
 for(const role of roles){
  const email=role+'-editorial@example.test';
  const password=randomBytes(24).toString('base64url');
  const res=await fetch(api+'/auth/v1/admin/users',{method:'POST',
    headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},
    body:JSON.stringify({email,password,email_confirm:role!=='unverified',user_metadata:{username:role+'-editorial'}})});
  assert([200,201].includes(res.status),'Local GoTrue seed failed for '+role+' ('+res.status+')');
  const {id}=await res.json();
  assert.match(id,/^[a-f0-9-]{36}$/);
  accounts[role]={id,email,password};
 }
 const names=execFileSync('docker',['ps','--filter','name=supabase_db_', '--format','{{.Names}}'],{encoding:'utf8'}).trim().split('\n');
 assert.equal(names.length,1,'Expected single disposable Supabase DB container');
 assert.match(names[0],/^supabase_db_/);
 execFileSync('docker',['exec','-i',names[0],'psql','-U','postgres','-X','-v','ON_ERROR_STOP=1'],{input:`
  insert into public.cima_admins(user_id) values ('${accounts.admin.id}');
  insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values
    ('gym','it-gym-0001','${accounts.volunteer.id}','manager'),
    ('cai','org:cai:sezione:9212006','${accounts.normal.id}','editor');
  insert into cima_cms_private.revisions(id,kind,atlas_id,revision_no,content)
    values ('73000000-0000-4000-8000-000000000001','gym','it-gym-0001',1,'{"description":"Descrizione pubblicata prima della proposta"}');
  insert into cima_cms_private.entries(kind,atlas_id,revision_id)
    values ('gym','it-gym-0001','73000000-0000-4000-8000-000000000001');
  insert into cima_cms_private.description_publication(kind,atlas_id,publication_version,published_revision_id)
    values ('gym','it-gym-0001',1,'73000000-0000-4000-8000-000000000001');
  `});
 await writeFile(fixture,JSON.stringify(accounts),{mode:0o600});
 console.log('PASS GoTrue created confirmed and pending local accounts with separate permissions');
} else {
 const accounts=JSON.parse(await readFile(fixture,'utf8'));
 const base=path.resolve('dist');
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,site);
   const file=path.resolve(base,'.'+url.pathname);
   if(file!==base && !file.startsWith(base+path.sep))throw Error('Not found');
   const actual=(await stat(file)).isDirectory()?path.join(file,'index.html'):file;
   const body=await readFile(actual);
   const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'}[path.extname(actual)]??'application/octet-stream';
   res.writeHead(200,{'content-type':type});res.end(body);
  }catch{res.writeHead(404);res.end('Not found');}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(38007,'127.0.0.1',ok);});
 let browser;
 try{
  browser=await chromium.launch();
  async function pageFor(role,pathname='/amministrazione/'){
   const context=await browser.newContext({serviceWorkers:'block'});
   await context.route('**/*',r=>[site,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
   const page=await context.newPage();
   page.setDefaultTimeout(15000);
   const result=await page.goto(site+pathname,{waitUntil:'domcontentloaded'});
   assert.equal(result.status(),200);
   if(pathname==='/amministrazione/') assert.match(await result.text(),/name="robots" content="noindex,nofollow"/);
   let token;
   if(role){
    await page.getByRole('button',{name:pathname==='/amministrazione/'?'Accedi':'Accedi a Cima Becco',exact:true}).click();
    const modal=page.getByRole('dialog');
    await modal.getByLabel('Email address').fill(accounts[role].email);
    await modal.getByLabel('Password',{exact:true}).fill(accounts[role].password);
    const auth=page.waitForResponse(r=>r.url().startsWith(api+'/auth/v1/token')&&r.request().method()==='POST');
    await modal.getByRole('button',{name:'Accedi',exact:true}).click();
    const login=await auth;
    if(role==='unverified'){
     assert(!login.ok(),'Unconfirmed fixture should not obtain a session');
     const rejected=await login.json();
     assert.equal(rejected.code??rejected.error_code,'email_not_confirmed');
     return {page,context};
    }
    assert.equal(login.status(),200,'Local Auth sign-in failed for '+role);
    const value=await login.json();
    token=value.access_token;
    accounts[role].token=token;
   }
   return {page,context,token};
  }
  const gymPath='/palestre/king-rock-verona/', caiPath='/sezioni-cai/cai-cuneo/';
  const gym={p_kind:'gym',p_atlas_id:target};const cai={p_kind:'cai',p_atlas_id:restTarget};
  const gymText='Testo palestra approvato nella prova isolata';
  const caiText='Testo CAI respinto nella prova isolata';
  const noteText='Nota interna sintetica, non pubblicabile';
  const guest=await pageFor(null,gymPath);
  await guest.page.getByText('Descrizione pubblicata prima della proposta',{exact:true}).waitFor();
  const manager=await pageFor('volunteer',gymPath);
  const editor=await pageFor('normal',caiPath);
  const admin=await pageFor('admin');
  const section=admin.page.getByRole('region',{name:'Proposte di descrizione',exact:true});
  async function send(page,text) {
   await page.getByRole('button',{name:'Apri la bozza',exact:true}).click();
   await page.getByRole('textbox',{name:'Testo della proposta',exact:true}).fill(text);
   await page.getByRole('button',{name:'Salva la bozza',exact:true}).click();
   await page.getByRole('button',{name:'Invia la proposta alla redazione',exact:true}).click();
   await page.getByRole('button',{name:'Conferma invio alla redazione',exact:true}).click();
   await page.getByText('Ultimo invio, versione 1: In revisione.',{exact:true}).waitFor();
  }
  async function queue(scope,token){
   return rpc('cima_admin_description_proposals',token,scope);
  }
  async function status(scope,token){
   const response=await rpc('cima_org_description_submission_status',token,scope);
   assert.equal(response.status,200);return response.json();
  }
  async function review(kind,name,text,reject) {
   await admin.page.getByLabel('Tipo di scheda').selectOption(kind);
   await admin.page.getByLabel('Cerca per nome').fill(name);
   await admin.page.getByRole('button',{name:'Cerca',exact:true}).click();
   await admin.page.getByRole('button',{name,exact:true}).click();
   await section.getByRole('button',{name:'Esamina proposta 1',exact:true}).click();
   await section.getByText(text,{exact:true}).waitFor();
   if(reject)await section.getByLabel('Decisione sulla proposta').selectOption('reject');
   await section.getByLabel('Nota amministrativa privata').fill(noteText);
   await section.getByRole('checkbox').check();
   await section.getByRole('button',{name:'Conferma decisione sulla proposta',exact:true}).click();
   await section.getByText(reject?'Proposta respinta.':'Adottata come revisione privata. Nessuna pubblicazione.',{exact:true}).waitFor();
  }
  await send(manager.page,gymText);
  await send(editor.page,caiText);
  assert.deepEqual(await status(gym,editor.token),[]);
  assert.deepEqual(await status(cai,manager.token),[]);
  for(const token of [null,manager.token]){
   const blocked=await queue(gym,token);
   assert([401,403].includes(blocked.status));
   assert.equal((await blocked.json()).code,'42501');
  }
  const [draft]=await(await rpc('cima_org_own_description_proposal',manager.token,gym)).json();
  const duplicate=await rpc('cima_org_submit_description_proposal',manager.token,{...gym,p_assignment:draft.assignment,p_revision:draft.revision});
  assert.equal(duplicate.status,200);
  assert.deepEqual(await duplicate.json(),[{revision:1,status:'submitted',current_assignment:true}]);
  const pending=await(await queue(gym,admin.token)).json();
  assert.equal(pending.length,1);
  assert.equal(pending[0].description,gymText);
  const stale=await rpc('cima_admin_review_description_proposal',admin.token,{...gym,p_submission:pending[0].id,
    p_decision:'adopt',p_expected_revision_id:null,p_note:'Stale decision fixture'});
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).code,'PT409');
  await review('gym','King Rock',gymText,false);
  await guest.page.reload();
  await guest.page.getByText('Descrizione pubblicata prima della proposta',{exact:true}).waitFor();
  assert.equal(await guest.page.getByText(gymText,{exact:true}).count(),0);
  assert.deepEqual(await status(gym,manager.token),[{revision:1,status:'adopted',current_assignment:true}]);
  await manager.page.reload();
  await manager.page.getByText(/Adottata nel CMS, non pubblicata automaticamente/).waitFor();
  assert.equal(await manager.page.getByText(noteText,{exact:true}).count(),0);
  const publicSection=admin.page.getByRole('region',{name:'Pubblicazione descrizione',exact:true});
  await publicSection.getByRole('button',{name:'Pubblica',exact:true}).click();
  await publicSection.getByRole('button',{name:'Conferma pubblicazione',exact:true}).click();
  await publicSection.getByText('Descrizione pubblicata.',{exact:true}).waitFor();
  await guest.page.reload();
  await guest.page.getByText(gymText,{exact:true}).waitFor();
  await admin.page.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
  await review('cai','CAI CUNEO',caiText,true);
  await editor.page.reload();
  await editor.page.getByText('Ultimo invio, versione 1: Respinta.',{exact:true}).waitFor();
  assert.equal(await editor.page.getByText(noteText,{exact:true}).count(),0);
  assert.deepEqual(await status(cai,editor.token),[{revision:1,status:'rejected',current_assignment:true}]);
  assert.deepEqual(await(await rpc('cima_cms_description_public',null,cai)).json(),[]);
  console.log('PASS GoTrue and real admin: dedup, author-only status, scoped review, stale 409, adoption private, explicit publish, rejection, no private notes');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
