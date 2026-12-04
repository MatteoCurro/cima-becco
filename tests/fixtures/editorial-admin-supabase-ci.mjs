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
const roles=['admin','normal','manager'];
const target='it-gym-0099';
assert(fixture && path.isAbsolute(fixture), 'Required: absolute CMS_FIXTURE_FILE');
assert(anonKey, 'Required: CMS_LOCAL_ANON_KEY');
if(seed) assert(service, 'Required in seed only: CMS_LOCAL_SERVICE_KEY');
else assert(!service, 'Forbidden in Chromium: CMS_LOCAL_SERVICE_KEY');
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
    body:JSON.stringify({email,password,email_confirm:true,user_metadata:{username:role+'-editorial'}})});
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
  insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','${target}','palestra-smoke','Palestra Smoke');
  insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym','${target}','${accounts.manager.id}','manager');
  `});
 await writeFile(fixture,JSON.stringify(accounts),{mode:0o600});
 console.log('PASS GoTrue created and verified disposable users; scoped manager distinct from site admin');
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
   const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json'}[path.extname(actual)]??'application/octet-stream';
   res.writeHead(200,{'content-type':type});res.end(body);
  }catch{res.writeHead(404);res.end('Not found');}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(38007,'127.0.0.1',ok);});
 let browser;
 try{
  browser=await chromium.launch();
  async function pageFor(role){
   const context=await browser.newContext({serviceWorkers:'block'});
   await context.route('**/*',r=>[site,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
   const page=await context.newPage();
   page.setDefaultTimeout(15000);
   const result=await page.goto(site+'/amministrazione/',{waitUntil:'domcontentloaded'});
   assert.equal(result.status(),200);
   assert.match(await result.text(),/name="robots" content="noindex,nofollow"/);
   if(role){
    await page.getByRole('button',{name:'Accedi',exact:true}).click();
    const modal=page.getByRole('dialog');
    await modal.getByLabel('Email address').fill(accounts[role].email);
    await modal.getByLabel('Password',{exact:true}).fill(accounts[role].password);
    const auth=page.waitForResponse(r=>r.url().startsWith(api+'/auth/v1/token')&&r.request().method()==='POST');
    await modal.getByRole('button',{name:'Accedi',exact:true}).click();
    const login=await auth;
    assert.equal(login.status(),200,'Local Auth sign-in failed for '+role);
    const value=await login.json();
    accounts[role].token=value.access_token;
   }
   return {page,context};
  }
  const guest=await pageFor(null);
  await guest.page.getByText('Accedi con il tuo account per verificare i permessi.').waitFor();
  assert.equal(await guest.page.getByText('Contenuti dell’Atlante').count(),0);
  await guest.context.close();
  for(const role of ['normal','manager']){
   const {page,context}=await pageFor(role);
   await page.getByText('Accesso riservato agli amministratori.').waitFor();
   assert.equal(await page.getByText('Contenuti dell’Atlante').count(),0);
   await context.close();
  }
  const creds={p_kind:'gym',p_atlas_id:target}; 
  for(const role of [null,'normal','manager']){
   for(const [name,data] of [
     ['cima_cms_get_entry',creds],['cima_cms_list_revisions',creds],
     ['cima_cms_save_revision',{...creds,p_expected_revision_id:null,p_content:{description:'Unauthorized'}}],
     ['cima_cms_restore_revision',{...creds,p_expected_revision_id:null,p_revision_id:'4bda95dc-a13d-433d-b1ab-5189d83b6c71'}]]){
    const res=await rpc(name,role?accounts[role].token:null,data);
    assert([401,403].includes(res.status),role+' '+name+': '+res.status);
    assert.equal((await res.json()).code,'42501');
   }
  }
  console.log('PASS real Auth password login and PostgREST denial for guest, normal and verified scoped manager');
  const {page:p}=await pageFor('admin');
  async function open(pg){
   await pg.getByLabel('Tipo di scheda').selectOption('gym');
   await pg.getByLabel('Cerca per nome').fill('Palestra Smoke');
   await pg.getByRole('button',{name:'Cerca',exact:true}).click();
   await pg.getByRole('button',{name:'Palestra Smoke'}).click();
   await pg.getByLabel('Descrizione').waitFor();
  }
  await open(p);
  await p.getByLabel('Descrizione').fill('Prima descrizione QA');
  await p.getByRole('button',{name:'Salva nuova revisione'}).click();
  await p.getByText('Revisione corrente: 1').waitFor();
  const {page:stale}=await pageFor('admin');
  await open(stale);
  await p.getByLabel('Descrizione').fill('Seconda descrizione QA');
  await p.getByRole('button',{name:'Salva nuova revisione'}).click();
  await p.getByText('Revisione corrente: 2').waitFor();
  await stale.getByLabel('Descrizione').fill('Testo locale da preservare');
  const conflict=stale.waitForResponse(r=>r.url()===rpcUrl('cima_cms_save_revision'));
  await stale.getByRole('button',{name:'Salva nuova revisione'}).click();
  const refused=await conflict;
  assert.equal((await refused.json()).code,'40001');
  await stale.getByText('La scheda è stata aggiornata da un’altra sessione.',{exact:false}).waitFor();
  assert.equal(await stale.getByLabel('Descrizione').inputValue(),'Testo locale da preservare');
  await p.getByRole('button',{name:/Revisione 1/}).click();
  await p.getByRole('region',{name:'Confronto revisioni'}).getByText('Prima descrizione QA').waitFor();
  await p.getByRole('region',{name:'Confronto revisioni'}).getByText('Seconda descrizione QA').waitFor();
  assert(await p.getByRole('button',{name:'Ripristina questa revisione'}).isDisabled());
  await p.getByRole('checkbox').check();
  await p.getByRole('button',{name:'Ripristina questa revisione'}).click();
  await p.getByText('Revisione corrente: 3').waitFor();
  assert.equal(await p.getByLabel('Descrizione').inputValue(),'Prima descrizione QA');
  const history=await rpc('cima_cms_list_revisions',accounts.admin.token,creds);
  assert.equal(history.status,200);
  const [v3,v2,v1,...unexpected]=await history.json();
  assert.deepEqual([v3.revision_no,v2.revision_no,v1.revision_no],[3,2,1]);
  assert.equal(v3.restored_from_id,v1.id);
  assert.equal(v3.content.description,v1.content.description);
  assert.equal(unexpected.length,0);
  console.log('PASS real PostgREST: create v1/v2, compare, stale 40001 with local draft retained, authorized restore as v3');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
