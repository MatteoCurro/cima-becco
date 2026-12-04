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
const roles=['admin','normal','manager','volunteer'];
const target='it-gym-900003';
const restTarget='org:cai:sezione:pilot-900004';
assert(fixture && path.isAbsolute(fixture), 'Required: absolute CMS_FIXTURE_FILE');
assert(anonKey, 'Required: CMS_LOCAL_ANON_KEY');
if(seed) assert(service, 'Required in seed only: CMS_LOCAL_SERVICE_KEY');
else assert(!service, 'Forbidden in Chromium: CMS_LOCAL_SERVICE_KEY');
async function assertFixtureTargetsDoNotCollide(){
 const catalog=JSON.parse(await readFile('public/data/atlas/climbing-gyms-v1.json','utf8')).gyms;
 const cai=JSON.parse(await readFile('public/data/atlas/cai-organizations-v1.json','utf8')).entities;
 assert(Array.isArray(catalog));
 assert(!catalog.some(x=>x.id===target||x.slug==='fixture-claim-gym'),
  'Reserved editorial smoke identity collides with this release catalogue');
 assert(Array.isArray(cai) && !cai.some(x=>(x.organizationId||x.id)===restTarget||x.slug==='fixture-claim-cai'));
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
  insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','${target}','fixture-claim-gym','Fixture Claim Gym'),
        ('cai','${restTarget}','fixture-claim-cai','Fixture Claim CAI');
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
  async function list(name,token,filters={}){
   const response=await fetch(api+'/rest/v1/'+name+'?'+new URLSearchParams(filters),{headers:{apikey:anonKey,authorization:'Bearer '+(token??anonKey)}});
   return {status:response.status,body:await response.json()};
  }
  const one=rows=>Array.isArray(rows)?(assert.equal(rows.length,1),rows[0]):rows;
  const gym={p_kind:'gym',p_atlas_id:target};const cai={p_kind:'cai',p_atlas_id:restTarget};
  const gymNote='Synthetic evidence Gym only';const caiNote='Synthetic evidence CAI only';
  const reviewNote='Synthetic proof verified independently';
  const requester='cima_org_request_claim',reviewer='cima_org_review_claim',lookup='cima_org_lookup_account',assigner='cima_org_assign';
  const claims='cima_org_claims',assignments='cima_org_assignments';
  for(const name of [claims,assignments]){
   const denied=await list(name,null,{select:'*'});
   assert([401,403].includes(denied.status));assert.equal(denied.body.code,'42501');
  }
  const publicTargets=await list('cima_org_targets',null,{atlas_id:'eq.'+target,select:'*'});
  assert.equal(publicTargets.status,200);
  assert.deepEqual(Object.keys(one(publicTargets.body)).sort(),['active','atlas_id','display_name','kind','slug']);
  await check(requester,null,{...gym,p_evidence_note:gymNote},'denied','42501');
  const guest=await pageFor(null);
  await guest.page.getByText('Accedi con il tuo account per verificare i permessi.').waitFor();
  assert.equal(await guest.page.getByRole('region',{name:'Gestione incarichi'}).count(),0);
  await guest.context.close();
  const ordinary=await pageFor('normal');
  await ordinary.page.getByText('Accesso riservato agli amministratori.').waitFor();
  assert.equal(await ordinary.page.getByRole('region',{name:'Gestione incarichi'}).count(),0);
  const volunteer=await pageFor('volunteer');
  await volunteer.page.getByText('Accesso riservato agli amministratori.').waitFor();
  const gymClaim=one(await check(requester,volunteer.token,{...gym,p_evidence_note:gymNote}));
  const caiClaim=one(await check(requester,volunteer.token,{...cai,p_evidence_note:caiNote}));
  assert.equal(gymClaim.status,'requested');assert.equal(caiClaim.status,'requested');
  await check(requester,volunteer.token,{...gym,p_evidence_note:'Duplicate synthetic evidence'},409,'23505');
  const deniedPeer=await list(claims,ordinary.token,{select:'*'});
  assert.equal(deniedPeer.status,200);assert.deepEqual(deniedPeer.body,[]);
  await check(lookup,ordinary.token,{p_email:accounts.volunteer.email},'denied','42501');
  await check(reviewer,ordinary.token,{p_claim_id:gymClaim.id,p_decision:'approved',p_role:'editor',p_review_note:reviewNote},'denied','42501');
  const own=await list(claims,volunteer.token,{select:'*',order:'kind'});
  assert.equal(own.status,200);assert.equal(own.body.length,2);
  assert(!own.body.some(r=>'review_note' in r || 'email' in r));
  console.log('PASS real verified volunteer requested two scoped claims; duplicate, unauthenticated and cross-account visibility denied');
  const admin=await pageFor('admin');
  const peek=async name=>one((await list(claims,admin.token,{id:'eq.'+name,select:'status,reviewed_at'})).body);
  const rows=async(scope,role)=>(await list(assignments,admin.token,
    {kind:'eq.'+scope.p_kind,atlas_id:'eq.'+scope.p_atlas_id,role:'eq.'+role,revoked_at:'is.null'})).body;
  async function open(kind,label){
   await admin.page.getByLabel('Tipo di scheda').selectOption(kind);
   await admin.page.getByLabel('Cerca per nome').fill(label);
   await admin.page.getByRole('button',{name:'Cerca',exact:true}).click();
   await admin.page.getByRole('button',{name:label,exact:true}).click();
   return admin.page.getByRole('region',{name:'Gestione incarichi',exact:true});
  }
  async function review(panel,role){
   await panel.getByRole('button',{name:'Esamina richiesta'}).click();
   await panel.getByLabel('Ruolo da assegnare').selectOption(role);
   await panel.getByLabel('Motivo della decisione').fill(reviewNote);
   await panel.getByRole('button',{name:'Conferma esito'}).click();
  }
  const gp=await open('gym','Fixture Claim Gym');
  await gp.getByText(gymNote,{exact:true}).waitFor();assert.equal(await gp.getByText(caiNote,{exact:true}).count(),0);
  await review(gp,'manager');
  await gp.getByText('Questa scheda ha già un responsabile. L’approvazione non lo ha sostituito.').waitFor();
  assert.deepEqual(await peek(gymClaim.id),{status:'requested',reviewed_at:null});
  const old=await rows(gym,'manager');assert.equal(one(old).user_id,accounts.manager.id);
  const official=(scope,user,role='editor')=>({...scope,p_user_id:user,p_role:role,p_reason:'Synthetic office approval'});
  await check(assigner,admin.token,official(gym,accounts.volunteer.id,'manager'),400,'22023');
  await check(assigner,admin.token,official(gym,accounts.manager.id),400,'22023');
  assert.deepEqual(await rows(gym,'manager'),old);assert.deepEqual(await rows(gym,'editor'),[]);
  await gp.getByLabel('Esito').selectOption('rejected');
  await gp.getByLabel('Motivo della decisione').fill('Synthetic denial after verification');
  await gp.getByRole('button',{name:'Conferma esito'}).click();
  await gp.getByText('Richiesta respinta.').waitFor();
  const rejected=await peek(gymClaim.id);assert.equal(rejected.status,'rejected');assert(rejected.reviewed_at);
  assert.deepEqual(await rows(gym,'manager'),old);
  const d=gp.getByRole('region',{name:'Assegnazione diretta'});
  await d.getByLabel('Email esatta di un account già verificato').fill(accounts.normal.email);
  await d.getByRole('button',{name:'Verifica account'}).click();
  await gp.getByText('Account verificato.').waitFor();
  await d.getByLabel('Motivo dell’assegnazione').fill('Synthetic office approval');
  const office=d.getByRole('button',{name:'Assegna come redattore'});
  assert(await office.isDisabled());assert.deepEqual(await rows(gym,'editor'),[]);
  await d.getByRole('checkbox').check();await office.click();
  await gp.getByText('Ruolo di redattore assegnato.').waitFor();
  assert.equal(await d.getByLabel('Email esatta di un account già verificato').inputValue(),'');
  const grant=one(await rows(gym,'editor'));assert.equal(grant.user_id,accounts.normal.id);
  const repeated=one(await check(assigner,admin.token,official(gym,accounts.normal.id)));
  assert.equal(repeated.id,grant.id);assert.equal((await rows(gym,'editor')).length,1);
  console.log('PASS gym: occupied manager refusal atomic, explicit rejected decision, confirmed office editor unique and no manager downgrade');
  await admin.page.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
  const cp=await open('cai','Fixture Claim CAI');
  await cp.getByText(caiNote,{exact:true}).waitFor();assert.equal(await cp.getByText(gymNote,{exact:true}).count(),0);
  await review(cp,'manager');await cp.getByText('Richiesta approvata.').waitFor();
  const current=await peek(caiClaim.id);assert.equal(current.status,'approved');assert(current.reviewed_at);
  assert.equal(one(await rows(cai,'manager')).user_id,accounts.volunteer.id);
  assert.deepEqual(await rows(gym,'manager'),old);
  assert([401,403].includes((await list(claims,null,{select:'*'})).status));
  const claimantView=await list(claims,volunteer.token,{id:'eq.'+caiClaim.id,select:'*'});
  assert(!('review_note' in one(claimantView.body)));
  console.log('PASS CAI: successful atomic first manager assignment; cross-target separation and no private review notes in public/claimant API');
 } finally {
  await browser?.close();
  await new Promise(ok=>server.close(ok));
 }
}
