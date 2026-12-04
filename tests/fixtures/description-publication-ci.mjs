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
 assert(catalog.some(x=>x.id===target&&x.slug==='king-rock-verona'&&x.description));
 assert(cai.some(x=>x.organizationId===restTarget&&x.slug==='cai-cuneo'&&x.description));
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
   const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'}[path.extname(actual)]??'application/octet-stream';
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
   let token;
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
    token=value.access_token;
    accounts[role].token=token;
   }
   return {page,context,token};
  }
  async function check(name,token,data,want=200,code){
   const response=await rpc(name,token,data), payload=await response.json();
   if(want==='denied') assert([401,403].includes(response.status),name+' denied status');
   else assert.equal(response.status,want,name+' HTTP status (code '+(payload?.code??'none')+')');
   if(code) assert.equal(payload.code,code,name+' code');
   return payload;
  }
  const gym={p_kind:'gym',p_atlas_id:target};const cai={p_kind:'cai',p_atlas_id:restTarget};
  const pub='cima_cms_description_public', set='cima_cms_description_publication_set', get='cima_cms_description_publication_get';
  const trigger=(scope,id,version,action='publish')=>({...scope,p_action:action,p_expected_revision_id:id,p_expected_publication_version:version});
  const dataGym=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms.find(x=>x.id===target);
  const dataCai=JSON.parse(await readFile('public/data/atlas/cai-organizations-v1.json','utf8')).entities.find(x=>x.organizationId===restTarget);
  const v1='Descrizione editoriale <em>testo, non HTML</em>';
  const v2='Seconda descrizione editoriale di prova';
  const caiText='Descrizione CAI editoriale di prova';
  assert.deepEqual(await check(pub,null,gym),[]);
  assert.deepEqual(await check(pub,null,cai),[]);
  await check(set,null,trigger(gym,null,0),'denied','42501');
  await check(get,null,gym,'denied','42501');
  const manager=await pageFor('manager');
  await manager.page.getByText('Accesso riservato agli amministratori.').waitFor();
  await check(set,manager.token,trigger(gym,null,0),'denied','42501');
  await check(get,manager.token,gym,'denied','42501');
  await manager.context.close();
  const ordinary=await pageFor('normal');
  await ordinary.page.getByText('Accesso riservato agli amministratori.').waitFor();
  await check(set,ordinary.token,trigger(gym,null,0),'denied','42501');
  await ordinary.context.close();

  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',r=>[site,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  const visitor=await context.newPage();
  const reads=[];
  visitor.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===api&&u.pathname===rpcUrl(pub).slice(api.length)&&req.method()==='POST') reads.push(req.postDataJSON());
  });
  async function publicDossier(path,scope,expected,notExpected){
   const before=reads.length;
   const visitRead=visitor.waitForRequest(req=>{
    const url=new URL(req.url());
    return url.origin===api&&url.pathname===rpcUrl(pub).slice(api.length)&&req.method()==='POST';
   });
   const response=await visitor.goto(site+path,{waitUntil:'domcontentloaded'});
   assert.equal(response.status(),200);
   const html=await response.text();
   assert.match(html,/rel="canonical"/);
   assert(!html.includes(v2)&&!html.includes(caiText));
   const summary=visitor.locator('.cbv1-dossier__summary');
   await summary.getByText(expected,{exact:true}).waitFor();
   if (notExpected) assert.equal(await summary.getByText(notExpected,{exact:true}).count(),0);
   await visitRead;
   assert.equal(reads.length-before,1);
   assert.deepEqual(reads.at(-1),scope);
   assert.equal(await summary.locator('em').count(),0);
  }
  const gymPath='/palestre/'+dataGym.slug+'/';const caiPath='/sezioni-cai/'+dataCai.slug+'/';
  await publicDossier(gymPath,gym,dataGym.description);
  await publicDossier(caiPath,cai,dataCai.description);

  const admin=await pageFor('admin');
  const [first]=await check('cima_cms_save_revision',admin.token,{...gym,p_expected_revision_id:null,
   p_content:{description:v1,contact_email:'private-field@example.test'}});
  async function open(kind,label){
   await admin.page.getByLabel('Tipo di scheda').selectOption(kind);
   await admin.page.getByLabel('Cerca per nome').fill(label);
   await admin.page.getByRole('button',{name:'Cerca',exact:true}).click();
   await admin.page.getByRole('button',{name:label,exact:true}).click();
   await admin.page.getByRole('textbox',{name:'Descrizione',exact:true}).waitFor();
   return admin.page.getByRole('region',{name:'Pubblicazione descrizione'});
  }
  async function decide(panel,action,scope,before){
   await panel.getByRole('button',{name:action==='publish'?'Pubblica':'Ritira',exact:true}).click();
   assert.deepEqual(await check(pub,null,scope),before);
   await panel.getByRole('button',{name:action==='publish'?'Conferma pubblicazione':'Conferma ritiro'}).click();
   await panel.getByText(action==='publish'?'Descrizione pubblicata.':'Descrizione ritirata.',{exact:false}).waitFor();
  }
  const panel=await open('gym',dataGym.name);
  assert.deepEqual(await check(pub,null,gym),[]);
  await decide(panel,'publish',gym,[]);
  assert.deepEqual(await check(pub,null,gym),[{description:v1}]);
  await publicDossier(gymPath,gym,v1,dataGym.description);
  await admin.page.getByRole('textbox',{name:'Descrizione',exact:true}).fill(v2);
  await admin.page.getByRole('button',{name:'Salva nuova revisione'}).click();
  await admin.page.getByText('Revisione corrente: 2',{exact:true}).waitFor();
  assert.deepEqual(await check(pub,null,gym),[{description:v1}]);
  const [second]=await check('cima_cms_get_entry',admin.token,gym);
  await check(set,admin.token,trigger(gym,first.revision_id,1,'withdraw'),409,'PT409');
  await check(set,admin.token,trigger(gym,second.revision_id,0),409,'PT409');
  assert.deepEqual(await check(pub,null,gym),[{description:v1}]);
  await decide(panel,'publish',gym,[{description:v1}]);
  await publicDossier(gymPath,gym,v2,v1);
  await admin.page.getByRole('button',{name:/Revisione 1 ·/}).click();
  await admin.page.getByRole('checkbox').check();
  await admin.page.getByRole('button',{name:'Ripristina questa revisione'}).click();
  await admin.page.getByText('Revisione corrente: 3',{exact:true}).waitFor();
  assert.deepEqual(await check(pub,null,gym),[{description:v2}]);
  console.log('PASS gym: protected explicit publish, plain text, draft/restore private, dual stale CAS HTTP 409');
  await decide(panel,'withdraw',gym,[{description:v2}]);
  assert.deepEqual(await check(pub,null,gym),[]);
  await publicDossier(gymPath,gym,dataGym.description,v2);
  assert.equal((await check('cima_cms_list_revisions',admin.token,gym)).length,3);
  assert.deepEqual(await check(pub,null,cai),[]);

  await admin.page.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
  const cPanel=await open('cai',dataCai.displayName);
  await admin.page.getByRole('textbox',{name:'Descrizione',exact:true}).fill(caiText);
  await admin.page.getByRole('button',{name:'Salva nuova revisione'}).click();
  await admin.page.getByText('Revisione corrente: 1',{exact:true}).waitFor();
  await decide(cPanel,'publish',cai,[]);
  await publicDossier(caiPath,cai,caiText,dataCai.description);
  assert.deepEqual(await check(pub,null,gym),[]);
  await visitor.route('**/rest/v1/rpc/'+pub,r=>r.abort());
  await publicDossier(caiPath,cai,dataCai.description,caiText);
  await visitor.unroute('**/rest/v1/rpc/'+pub);
  const before=reads.length;
  await visitor.goto(site+'/palestre/');
  await visitor.getByLabel('Cerca palestra o città').fill('King Rock');
  await visitor.getByRole('link',{name:/King Rock/}).waitFor();
  assert.equal(reads.length,before);
  await context.close();
  console.log('PASS CAI and gym anonymous: publication isolation, withdraw restores base, failed API falls back, index sends no per-item RPC, canonical HTML unchanged');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
