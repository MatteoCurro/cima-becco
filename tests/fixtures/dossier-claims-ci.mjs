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
  async function own(scope,token){
   const filters=new URLSearchParams({select:'id,status',kind:'eq.'+scope.p_kind,atlas_id:'eq.'+scope.p_atlas_id});
   const response=await fetch(api+'/rest/v1/cima_org_claims?'+filters,{
    headers:{apikey:anonKey,authorization:'Bearer '+token},
   });
   assert.equal(response.status,200);
   return response.json();
  }
  const gymPath='/palestre/king-rock-verona/', caiPath='/sezioni-cai/cai-cuneo/';
  const gym={p_kind:'gym',p_atlas_id:target};const cai={p_kind:'cai',p_atlas_id:restTarget};
  const gymNote='Synthetic proof provided in King Rock';
  const caiNote='Synthetic proof provided in CAI Cuneo';
  const privateNote='Admin-only review outcome fixture';
  const region=p=>p.getByRole('region',{name:'Richiesta di gestione',exact:true});
  async function send(page,text){
   const cta=region(page).getByRole('button',{name:'Chiedi la gestione',exact:true});
   await cta.waitFor();
   assert.equal(await cta.count(),1);
   await cta.click();
   const field=region(page).getByRole('textbox',{name:/Prova di delega/});
   assert.equal(await field.count(),1);
   await field.fill(text);
   await region(page).getByRole('button',{name:'Invia richiesta',exact:true}).click();
   await region(page).getByText(/Richiesta in verifica/).waitFor();
  }
  const guest=await pageFor(null,gymPath);
  await guest.page.getByRole('heading',{name:'King Rock',exact:true}).waitFor();
  assert.equal(await region(guest.page).count(),0);
  const guestDenied=await rpc('cima_org_request_claim',null,{...gym,p_evidence_note:gymNote});
  assert([401,403].includes(guestDenied.status));
  assert.equal((await guestDenied.json()).code,'42501');
  await guest.context.close();
  const blocked=await pageFor('unverified',gymPath);
  assert.equal(await region(blocked.page).count(),0);
  await blocked.context.close();

  const volunteer=await pageFor('volunteer',gymPath);
  await send(volunteer.page,gymNote);
  const [submittedGym]=await own(gym,volunteer.token);
  assert.equal(submittedGym.status,'requested');
  assert.deepEqual(await own(cai,volunteer.token),[]);
  await volunteer.page.reload();
  await region(volunteer.page).getByText(/Richiesta in verifica/).waitFor();
  assert.equal(await region(volunteer.page).getByRole('button',{name:'Chiedi la gestione',exact:true}).count(),0);
  const duplicate=await rpc('cima_org_request_claim',volunteer.token,{...gym,p_evidence_note:gymNote});
  assert.equal(duplicate.status,409);
  assert.equal((await duplicate.json()).code,'23505');
  await volunteer.page.goto(site+caiPath,{waitUntil:'domcontentloaded'});
  await send(volunteer.page,caiNote);
  const [submittedCai]=await own(cai,volunteer.token);
  assert.equal(submittedCai.status,'requested');
  assert.notEqual(submittedCai.id,submittedGym.id);
  const peer=await pageFor('normal',gymPath);
  await region(peer.page).getByRole('button',{name:'Chiedi la gestione'}).waitFor();
  assert.equal(await region(peer.page).getByText(/Richiesta in verifica/).count(),0);
  assert.deepEqual(await own(gym,peer.token),[]);assert.deepEqual(await own(cai,peer.token),[]);
  const indexReads=[];
  peer.page.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===api&&['/rest/v1/cima_org_targets','/rest/v1/cima_org_claims','/rest/v1/rpc/cima_org_request_claim'].includes(u.pathname)) indexReads.push(u.pathname);
  });
  await peer.page.goto(site+'/palestre/');
  await peer.page.getByLabel('Cerca palestra o città').fill('King Rock');
  await peer.page.getByRole('link',{name:/King Rock/}).waitFor();
  assert.deepEqual(indexReads,[]);
  await peer.context.close();
  console.log('PASS dossier request with genuine Auth login, no anonymous/unconfirmed request, duplicate blocked, two scoped targets and no index read');

  const admin=await pageFor('admin');
  async function openReview(kind,label,evidence){
   await admin.page.getByLabel('Tipo di scheda').selectOption(kind);
   await admin.page.getByLabel('Cerca per nome').fill(label);
   await admin.page.getByRole('button',{name:'Cerca',exact:true}).click();
   await admin.page.getByRole('button',{name:label,exact:true}).click();
   const r=admin.page.getByRole('region',{name:'Gestione incarichi',exact:true});
   await r.getByText(evidence,{exact:true}).waitFor();
   return r;
  }
  const gp=await openReview('gym','King Rock',gymNote);
  assert.equal(await gp.getByText(caiNote,{exact:true}).count(),0);
  await gp.getByRole('button',{name:'Esamina richiesta'}).click();
  await gp.getByLabel('Esito').selectOption('rejected');
  await gp.getByLabel('Motivo della decisione').fill(privateNote);
  await gp.getByRole('button',{name:'Conferma esito'}).click();
  await gp.getByText('Richiesta respinta.').waitFor();
  await admin.page.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
  const cp=await openReview('cai','CAI CUNEO',caiNote);
  assert.equal(await cp.getByText(gymNote,{exact:true}).count(),0);
  await cp.getByRole('button',{name:'Esamina richiesta'}).click();
  await cp.getByLabel('Motivo della decisione').fill(privateNote);
  await cp.getByRole('button',{name:'Conferma esito'}).click();
  await cp.getByText('Richiesta approvata.').waitFor();

  await volunteer.page.reload();
  await region(volunteer.page).getByText(/Richiesta approvata/).waitFor();
  assert.equal(await region(volunteer.page).getByText(privateNote,{exact:true}).count(),0);
  assert.equal(await region(volunteer.page).getByText(caiNote,{exact:true}).count(),0);
  assert.equal(await region(volunteer.page).getByRole('button',{name:/Modifica|Gestisci/}).count(),0);
  await volunteer.page.goto(site+gymPath,{waitUntil:'domcontentloaded'});
  await region(volunteer.page).getByText('Richiesta non approvata.').waitFor();
  assert.equal(await region(volunteer.page).getByText(privateNote,{exact:true}).count(),0);
  assert.deepEqual(await own(gym,volunteer.token),[{id:submittedGym.id,status:'rejected'}]);
  assert.deepEqual(await own(cai,volunteer.token),[{id:submittedCai.id,status:'approved'}]);
  console.log('PASS admin review on selected dossiers and requester-only state with no decision note or false edit button');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
