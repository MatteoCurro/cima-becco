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
const target='it-gym-900001';
const restTarget='it-gym-900002';
const saveEndpoint='/rest/v1/rpc/cima_cms_save_revision';
function isSaveRequest(request){
 const url=new URL(request.url());
 return url.origin===api && url.pathname===saveEndpoint && request.method()==='POST';
}
if(process.argv.includes('--check-matcher')){
 const req=(url,method='POST')=>({url:()=>url,method:()=>method});
 assert(isSaveRequest(req(api+saveEndpoint)));
 assert(isSaveRequest(req(api+saveEndpoint+'?select=revision_id')));
 assert(!isSaveRequest(req(api+saveEndpoint,'OPTIONS')));
 assert(!isSaveRequest(req(api+saveEndpoint,'GET')));
 assert(!isSaveRequest(req(site+saveEndpoint)));
 assert(!isSaveRequest(req(api+saveEndpoint+'-other')));
 console.log('PASS stale RPC matcher: local origin, POST, exact pathname, query-independent');
 process.exit(0);
}
assert(fixture && path.isAbsolute(fixture), 'Required: absolute CMS_FIXTURE_FILE');
assert(anonKey, 'Required: CMS_LOCAL_ANON_KEY');
if(seed) assert(service, 'Required in seed only: CMS_LOCAL_SERVICE_KEY');
else assert(!service, 'Forbidden in Chromium: CMS_LOCAL_SERVICE_KEY');
async function assertFixtureTargetsDoNotCollide(){
 const catalog=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms;
 assert(Array.isArray(catalog));
 assert(!catalog.some(x=>x.id===target||x.id===restTarget||x.slug==='palestra-smoke'||x.slug==='palestra-api-probe'),
  'Reserved editorial smoke identity collides with this release catalogue');
 assert(catalog.some(x=>x.id==='it-gym-0001'&&x.slug==='king-rock-verona'),
  'Missing expected King Rock gallery target');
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
  insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','${target}','palestra-smoke','Palestra Smoke'),
        ('gym','${restTarget}','palestra-api-probe','Palestra API Probe');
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
  const {page:p,token:adminToken}=await pageFor('admin');
  // Exercise the real transport independently from stale-browser event timing.
  const restCreds={p_kind:'gym',p_atlas_id:restTarget};
  async function expectRpc(name,token,data){
   const response=await rpc(name,token,data);
   assert.equal(response.status,200,name+' HTTP status');
   return response.json();
  }
  async function expectStale(token,creds,v1,v2){
   const refused=await rpc('cima_cms_save_revision',token,{...creds,
    p_expected_revision_id:v1.revision_id,p_content:{description:'Direct stale fixture, must not be stored'}});
   const body=await refused.json();
   console.log('Text CAS sanitized HTTP status '+refused.status+' code '+(/^(?:PT[0-9]{3}|[0-9]{5})$/.test(body.code)?body.code:'none'));
   assert.equal(refused.status,409,'Stale compare-and-swap HTTP status');
   assert.equal(body.code,'PT409','Stale compare-and-swap SQLSTATE');
   const [winner]=await expectRpc('cima_cms_get_entry',token,creds);
   assert.equal(winner.revision_id,v2.revision_id);
   assert.deepEqual(winner.content,v2.content);
   return refused.status;
  }
  const [a1]=await expectRpc('cima_cms_save_revision',adminToken,{...restCreds,p_expected_revision_id:null,
   p_content:{description:'Prima descrizione REST'}});
  const [a2]=await expectRpc('cima_cms_save_revision',adminToken,{...restCreds,p_expected_revision_id:a1.revision_id,
   p_content:{description:'Seconda descrizione REST'}});
  assert.deepEqual([a1.revision_no,a2.revision_no],[1,2]);
  const staleHttp=await expectStale(adminToken,restCreds,a1,a2);
  const aBefore=await expectRpc('cima_cms_list_revisions',adminToken,restCreds);
  assert.deepEqual(aBefore.map(r=>r.content.description),['Seconda descrizione REST','Prima descrizione REST']);
  const [a3]=await expectRpc('cima_cms_restore_revision',adminToken,{...restCreds,p_expected_revision_id:a2.revision_id,
   p_revision_id:a1.revision_id});
  const aAfter=await expectRpc('cima_cms_list_revisions',adminToken,restCreds);
  assert.equal(a3.revision_no,3);
  assert.deepEqual(a3.content,a1.content);
  assert.deepEqual(aAfter.map(r=>r.revision_no),[3,2,1]);
  assert.equal(aAfter[0].restored_from_id,a1.revision_id);
  console.log('PASS real PostgREST direct CAS (HTTP '+staleHttp+', SQLSTATE PT409), winner preserved, list/compare and restore as v3');

  async function open(pg){
   await pg.getByLabel('Tipo di scheda').selectOption('gym');
   await pg.getByLabel('Cerca per nome').fill('Palestra Smoke');
   await pg.getByRole('button',{name:'Cerca',exact:true}).click();
   await pg.getByRole('button',{name:'Palestra Smoke',exact:true}).click();
   const article=pg.getByRole('article').filter({has:pg.getByRole('heading',{name:'Palestra Smoke',exact:true})});
   await article.getByLabel('Descrizione').waitFor();
   return article;
  }
  const editor=await open(p);
  await editor.getByLabel('Descrizione').fill('Prima descrizione QA');
  await editor.getByRole('button',{name:'Salva nuova revisione'}).click();
  await editor.getByText('Revisione corrente: 1',{exact:true}).waitFor();
  const [v1]=await expectRpc('cima_cms_get_entry',adminToken,creds);
  const {page:stale,token:staleToken}=await pageFor('admin');
  const staleEditor=await open(stale);
  await staleEditor.getByText('Revisione corrente: 1',{exact:true}).waitFor();
  assert.equal(await staleEditor.getByLabel('Descrizione').inputValue(),v1.content.description);
  await editor.getByLabel('Descrizione').fill('Seconda descrizione QA');
  await editor.getByRole('button',{name:'Salva nuova revisione'}).click();
  await editor.getByText('Revisione corrente: 2',{exact:true}).waitFor();
  const [v2]=await expectRpc('cima_cms_get_entry',staleToken,creds);
  assert.equal(v2.revision_no,2);
  const sameBrowserHttp=await expectStale(staleToken,creds,v1,v2);
  console.log('PASS direct stale CAS for exact browser token and target (HTTP '+sameBrowserHttp+')');
  const retained='Testo locale da preservare';
  const traces=[];
  const responses=[];
  const note=(event,request,extra={})=>{
   const url=new URL(request.url());
   if(url.origin!==api || url.pathname!==saveEndpoint) return;
   let args;
   try{args=request.postDataJSON();}catch{}
   traces.push({event,method:request.method(),pathname:url.pathname,queryPresent:Boolean(url.search),
    oldMatcherWouldMatch:request.url()===rpcUrl('cima_cms_save_revision'),
    expectedTarget:args?.p_kind==='gym'&&args?.p_atlas_id===target,
    expectedSnapshot:args?.p_expected_revision_id===v1.revision_id,
    expectedDraft:args?.p_content?.description===retained,...extra});
  };
  stale.on('request',req=>note('request',req));
  stale.on('requestfailed',req=>note('requestfailed',req,{failure:/^net::[A-Z_0-9]+$/.test(req.failure()?.errorText??'')?req.failure().errorText:'unclassified'}));
  stale.on('response',response=>{
   note('response',response.request(),{status:response.status()});
   if(isSaveRequest(response.request())) responses.push(response);
  });
  const button=staleEditor.getByRole('button',{name:'Salva nuova revisione'});
  const conflictLabel=staleEditor.getByText('La scheda è stata aggiornata da un’altra sessione.',{exact:false});
  const oldLabel=staleEditor.getByText('Revisione corrente: 1',{exact:true});
  let before;
  try {
   await staleEditor.getByLabel('Descrizione').fill(retained);
   await button.waitFor({state:'visible'});
   before={oldRevisionVisible:await oldLabel.isVisible(),saveEnabled:await button.isEnabled(),
    formValid:await button.evaluate(el=>Boolean(el.closest('form')?.checkValidity()))};
   assert.deepEqual(before,{oldRevisionVisible:true,saveEnabled:true,formValid:true});
   await button.click();
   await conflictLabel.waitFor();
   assert.equal(await staleEditor.getByLabel('Descrizione').inputValue(),retained);
   assert.equal(responses.length,1,'Expected one matched POST response');
   assert.equal(responses[0].status(),409);
   assert.equal((await responses[0].json()).code,'PT409');
   const submission=traces.find(x=>x.event==='request' && x.method==='POST');
   assert(submission?.expectedTarget && submission.expectedSnapshot && submission.expectedDraft,'Browser used unexpected target, revision or text');
   const [winner]=await expectRpc('cima_cms_get_entry',staleToken,creds);
   assert.equal(winner.revision_id,v2.revision_id);
   assert.deepEqual(winner.content,v2.content);
   const stillTwo=await expectRpc('cima_cms_list_revisions',staleToken,creds);
   assert.deepEqual(stillTwo.map(r=>r.revision_no),[2,1]);
  } finally {
   console.log('Stale browser diagnostic '+JSON.stringify({before,traces,ui:{
    conflictVisible:await conflictLabel.isVisible().catch(()=>false),oldRevisionVisible:await oldLabel.isVisible().catch(()=>false),
    draftPreserved:await staleEditor.getByLabel('Descrizione').inputValue({timeout:1500}).then(x=>x===retained).catch(()=>false)
   }}));
  }
  console.log('PASS Chromium preserved stale draft after PT409 from real PostgREST; original public data unchanged');

  const photoArgs={p_atlas_id:'it-gym-0001'};
  const photoAdmin='cima_gym_gallery_admin_get';
  const photoSave='cima_gym_gallery_admin_save';
  const publicGallery='cima_gym_gallery_public';
  const gallery=await expectRpc(photoAdmin,adminToken,photoArgs);
  const [first,second,third]=gallery.inventory;
  assert.equal(first,'foto-d288214e7e89859c.webp');
  assert.equal(second,'foto-d57f09b09a06aedf.webp');
  assert.match(third,/^foto-[a-f0-9]+[.]webp$/);
  assert.deepEqual(gallery.history,[]);
  assert.deepEqual(await expectRpc(publicGallery,null,photoArgs),[]);
  for(const role of ['normal','manager']){
   const denied=await rpc(photoAdmin,accounts[role].token,photoArgs);
   assert.equal(denied.status,403);
   assert.equal((await denied.json()).code,'42501');
  }
  const {page:loser,token:loserToken}=await pageFor('admin');
  await loser.getByLabel('Tipo di scheda').selectOption('gym');
  await loser.getByLabel('Cerca per nome').fill('King Rock');
  await loser.getByRole('button',{name:'Cerca',exact:true}).click();
  await loser.getByRole('button',{name:'King Rock',exact:true}).click();
  const panel=loser.getByRole('region',{name:'Presentazione foto',exact:true});
  const photoRow=id=>panel.locator('li').filter({has:loser.locator('img[src$="/'+id+'"]')});
  await photoRow(third).getByRole('button',{name:'Usa come copertina'}).click();
  await photoRow(second).getByRole('button',{name:'Nascondi dalla galleria'}).click();

  const winningOrder=[third,second,first,...gallery.inventory.slice(3)];
  const winnerRev=await expectRpc(photoSave,adminToken,{...photoArgs,p_expected_revision:null,
   p_cover_id:second,p_ordered_ids:winningOrder,p_hidden_ids:[first],p_restore_revision:null});
  const gStale=await rpc(photoSave,loserToken,{...photoArgs,p_expected_revision:null,
   p_cover_id:third,p_ordered_ids:gallery.inventory,p_hidden_ids:[second],p_restore_revision:null});
  const gBody=await gStale.json();
  console.log('Gallery CAS sanitized HTTP status '+gStale.status+' code '+(/^(?:PT[0-9]{3}|[0-9]{5})$/.test(gBody.code)?gBody.code:'none'));
  assert.equal(gStale.status,409);
  assert.equal(gBody.code,'PT409');
  const gHistory=await expectRpc(photoAdmin,loserToken,photoArgs);
  assert.deepEqual(gHistory.history.map(r=>r.revision),[winnerRev]);

  // Assert the mounted losing editor preserves its uncommitted choices.
  const gSavePath='/rest/v1/rpc/'+photoSave;
  const gTrace=loser.waitForResponse(r=>{
   const u=new URL(r.url());
   return u.origin===api&&u.pathname===gSavePath&&r.request().method()==='POST';
  });
  const [gResponse]=await Promise.all([gTrace,panel.getByRole('button',{name:'Salva presentazione'}).click()]);
  assert.equal(gResponse.status(),409);
  assert.equal((await gResponse.json()).code,'PT409');
  await panel.getByText(/La galleria è cambiata/).waitFor();
  assert.equal(await photoRow(third).getByRole('button',{name:'Copertina scelta'}).getAttribute('aria-pressed'),'true');
  await photoRow(second).getByRole('button',{name:'Mostra di nuovo'}).waitFor();
  assert.deepEqual((await expectRpc(photoAdmin,adminToken,photoArgs)).history,gHistory.history);

  const projection=await expectRpc(publicGallery,null,photoArgs);
  assert.equal(projection.length,1);
  assert.deepEqual(Object.keys(projection[0]).sort(),['atlas_id','cover_id','hidden_ids','ordered_ids','revision']);
  assert.deepEqual(projection[0],{atlas_id:photoArgs.p_atlas_id,revision:winnerRev,cover_id:second,
   ordered_ids:winningOrder,hidden_ids:[first]});
  const publicContext=await browser.newContext({serviceWorkers:'block'});
  await publicContext.route('**/*',r=>[site,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
  const publicPage=await publicContext.newPage();
  const dossier=await publicPage.goto(site+'/palestre/king-rock-verona/',{waitUntil:'domcontentloaded'});
  assert.equal(dossier.status(),200);
  const cover=publicPage.getByRole('figure',{name:'Foto di King Rock'});
  await cover.locator('img[src$="/'+second+'"]').waitFor();
  const galleryImages=publicPage.locator('.cbv1-gym-gallery img');
  await galleryImages.first().waitFor();
  assert.deepEqual(await galleryImages.evaluateAll(images=>images.map(img=>img.getAttribute('src').split('/').at(-1))),
   winningOrder.filter(id=>id!==second&&id!==first));
  assert.equal(await publicPage.locator('img[src$="/'+first+'"]').count(),0);
  await publicContext.close();
  console.log('PASS real gallery PT409, unchanged winner and history, loser draft retained, anonymous cover and visible order, no hidden image or private history');

 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
