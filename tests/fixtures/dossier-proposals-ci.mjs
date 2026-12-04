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
  const get=(scope,token)=>rpc('cima_org_own_description_proposal',token,scope);
  const cta=p=>p.getByRole('button',{name:'Apri la bozza',exact:true});
  async function start(p){
   await cta(p).click();
   return p.getByRole('textbox',{name:'Testo della proposta',exact:true});
  }
  const save=p=>p.getByRole('button',{name:'Salva la bozza',exact:true}).click();
  async function responseError(response,status,code){
   assert.equal(response.status,status);
   assert.equal((await response.json()).code,code);
  }
  const guest=await pageFor(null,gymPath);
  await guest.page.getByText('Descrizione pubblicata prima della proposta',{exact:true}).waitFor();
  assert.equal(await cta(guest.page).count(),0);
  const denied=await get(gym,null);assert([401,403].includes(denied.status));
  assert.equal((await denied.json()).code,'42501');
  const admin=await pageFor('admin'); // login uses the real private route, unchanged
  const gymOwner=await pageFor('volunteer',gymPath);
  const editor=await pageFor('normal',caiPath);
  const managerText=await start(gymOwner.page);
  const editorText=await start(editor.page);
  const [gymBefore]=await (await get(gym,gymOwner.token)).json();
  const [caiBefore]=await (await get(cai,editor.token)).json();
  assert.deepEqual(Object.keys(gymBefore).sort(),['assignment','description','revision']);
  assert.equal(gymBefore.revision,0);assert.equal(caiBefore.revision,0);
  assert.deepEqual(await (await get(cai,gymOwner.token)).json(),[]);
  assert.deepEqual(await (await get(gym,editor.token)).json(),[]);
  await responseError(await rpc('cima_org_save_description_proposal',gymOwner.token,{
   ...cai,p_expected_assignment:caiBefore.assignment,p_expected_revision:0,p_description:'Scope adversarial witness',
  }),403,'42501');
  await responseError(await rpc('cima_cms_list_revisions',gymOwner.token,gym),403,'42501');
  const readAdmin=await get(gym,admin.token);
  assert.equal(readAdmin.status,200);assert.deepEqual(await readAdmin.json(),[]);
  const twin=await pageFor('volunteer',gymPath);
  const losingText=await start(twin.page);
  await managerText.fill('Private proposal on King Rock');
  await save(gymOwner.page);
  await gymOwner.page.getByText('Versione salvata 1',{exact:true}).waitFor();
  await editorText.fill('Private proposal on CAI Cuneo');
  await save(editor.page);
  await editor.page.getByText('Versione salvata 1',{exact:true}).waitFor();
  await losingText.fill('Losing local text stays in the form');
  const conflict=twin.page.waitForResponse(r=>new URL(r.url()).pathname==='/rest/v1/rpc/cima_org_save_description_proposal'&&r.request().method()==='POST');
  await save(twin.page);
  const stale=await conflict;assert.equal(stale.status(),409);assert.equal((await stale.json()).code,'PT409');
  await twin.page.getByRole('button',{name:'Carica la versione salvata',exact:true}).click();
  await twin.page.getByText('Versione salvata 1',{exact:true}).waitFor();
  assert.equal(await losingText.inputValue(),'Losing local text stays in the form');
  const [winner]=await (await get(gym,gymOwner.token)).json();
  assert.deepEqual(winner,{assignment:gymBefore.assignment,revision:1,description:'Private proposal on King Rock'});
  const publication=await rpc('cima_cms_description_public',null,gym);
  assert.deepEqual(await publication.json(),[{description:'Descrizione pubblicata prima della proposta'}]);
  await guest.page.reload();
  await guest.page.getByText('Descrizione pubblicata prima della proposta',{exact:true}).waitFor();
  assert.equal(await guest.page.getByText(winner.description,{exact:true}).count(),0);
  const revoke=await rpc('cima_org_revoke',admin.token,{p_assignment_id:gymBefore.assignment,p_reason:'Revocation-only fixture'});
  assert.equal(revoke.status,200);
  await managerText.fill('Attempt after authoritative revocation');
  await save(gymOwner.page);
  await gymOwner.page.getByText(/incarico non è più attivo/).waitFor();
  assert.equal(await managerText.count(),0);
  assert.deepEqual(await (await get(gym,gymOwner.token)).json(),[]);
  await responseError(await rpc('cima_org_save_description_proposal',gymOwner.token,{
   ...gym,p_expected_assignment:gymBefore.assignment,p_expected_revision:1,p_description:'Post-revocation witness',
  }),403,'42501');
  const [unaffected]=await (await get(cai,editor.token)).json();
  assert.equal(unaffected.description,'Private proposal on CAI Cuneo');
  console.log('PASS browser gym/CAI with GoTrue; scope denial, published content unchanged, PT409 preserves draft, revoked scope loses access');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
