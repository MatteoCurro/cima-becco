import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const api='http://127.0.0.1:55321', site='http://127.0.0.1:5487';
const seed=process.argv.includes('--seed'), fixture=process.env.GPX_NATIVE_FIXTURE;
const anon=process.env.GPX_NATIVE_ANON_KEY, service=process.env.GPX_NATIVE_SERVICE_KEY;
assert(fixture?.startsWith('/tmp/')||fixture?.startsWith('/home/runner/work/_temp/'));
assert(anon);
assert.equal(Boolean(service),seed,'Service key only allowed for loopback seed');
const roles=['owner','other','reviewer'];
const request=(route,token,body,verb='POST')=>fetch(api+route,{
 method:verb,headers:{apikey:token===service?service:anon,authorization:'Bearer '+(token||anon),'content-type':'application/json'},
 body:verb==='GET'?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000),
});
const rpc=(name,token,body)=>request('/rest/v1/rpc/'+name,token,body);
async function read(response,want,code){
 const res=await response, body=await res.json();
 const actual=typeof res.status==='function'?res.status():res.status;
 assert.equal(actual,want,JSON.stringify({want,actual,code:body?.code}));
 if(code)assert.equal(body.code,code);
 return body;
}
if(seed){
 const accounts={};
 for(const role of roles){
  const email=role+'-gpx@example.test',password=randomBytes(24).toString('base64url');
  const res=await request('/auth/v1/admin/users',service,{email,password,email_confirm:true,user_metadata:{username:role+'-gpx'}});
  assert([200,201].includes(res.status),'Local GoTrue seed: '+role+' status '+res.status);
  const {id}=await res.json();
  assert.match(id,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  accounts[role]={id,email,password};
 }
 const db=process.env.GPX_NATIVE_DB;
 assert.equal(db,'supabase_db_cima-gpx-native-once');
 execFileSync('docker',['exec','-i',db,'psql','-U','postgres','-X','-v','ON_ERROR_STOP=1'],{
  input:`insert into public.cima_admins(user_id) values ('${accounts.reviewer.id}');`
 });
 await writeFile(fixture,JSON.stringify(accounts),{mode:0o600});
 console.log('PASS isolated GoTrue seed: 3 confirmed synthetic accounts');
}else{
 const accounts=JSON.parse(await readFile(fixture,'utf8'));
 for(const role of roles)assert(accounts[role]?.email.endsWith('@example.test'));
 const auth='/auth/v1/token?grant_type=password';
 const sign=async role=>(await read(request(auth,null,{email:accounts[role].email,password:accounts[role].password}),200)).access_token;
 const reviewer=await sign('reviewer'), other=await sign('other');
 const data=await readFile(new URL('./synthetic.gpx',import.meta.url));
 const browser=await chromium.launch({executablePath:process.env.GPX_NATIVE_CHROMIUM||undefined,args:['--disable-webgl','--disable-background-networking']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const writes=[], external=[], gpxWrites=[];
  await c.route('**/*',r=>{
   const u=new URL(r.request().url()), method=r.request().method();
   if(![site,api].includes(u.origin)){
    if(method!=='GET'||/analytics|gtag|clarity|posthog/i.test(u.href))external.push(method+' '+u.hostname);
    return r.abort();
   }
   if(method==='POST'){
    writes.push(u.pathname);
    if(u.pathname.startsWith('/rest/v1/rpc/cima_gpx_'))gpxWrites.push([u.pathname,r.request().postDataJSON()]);
   }
   return r.continue();
  });
  const p=await c.newPage(); p.setDefaultTimeout(15000);
  const start=()=>p.getByRole('button',{name:'Proponi alla redazione',exact:true}).click();
  const ask=()=>p.getByRole('button',{name:'Ritira e correggi',exact:true}).click();
  const conf=()=>p.getByRole('button',{name:'Conferma ritiro',exact:true}).click();
  const ownerMeta='Descrizione sintetica conservata al termine del ritiro.';
  const field=()=>p.getByRole('textbox',{name:'Descrizione',exact:true});
  async function importFile(buffer,round=1){
   assert.equal((await p.goto(site+'/?gpx-fixture='+round+'#import',{waitUntil:'domcontentloaded'})).status(),200);
   await p.locator('input[accept*="gpx"]').setInputFiles({name:'synthetic.gpx',mimeType:'application/gpx+xml',buffer});
   await p.getByRole('button',{name:'Proponi alla redazione',exact:true}).waitFor();
  }
  const exactResponse=(name)=>p.waitForResponse(r=>r.url()===api+'/rest/v1/rpc/'+name&&r.request().method()==='POST');
  async function submit(){
   const sent=exactResponse('cima_gpx_submit');
   await p.getByRole('button',{name:'Invia proposta',exact:true}).click();
   return (await read(sent,200))[0];
  }
  const withdraw='cima_gpx_withdraw_pending_private';
  await importFile(data);
  await start();
  const loginDialog=p.getByRole('dialog',{name:'Accedi a Cima Becco',exact:true});
  await loginDialog.getByLabel('Email address',{exact:true}).fill(accounts.owner.email);
  await loginDialog.getByLabel('Password',{exact:true}).fill(accounts.owner.password);
  const authRes=p.waitForResponse(r=>r.url()===api+auth&&r.request().method()==='POST');
  await loginDialog.getByRole('button',{name:'Accedi',exact:true}).click();
  const owner=(await read(authRes,200)).access_token;
  await loginDialog.waitFor({state:'hidden'});
  await start();
  await field().fill(ownerMeta);
  await p.getByRole('checkbox',{name:/Ho il diritto/}).check();
  const pending=await submit();
  assert.equal(pending.status,'pending'); assert.equal(pending.public_id,null);
  await p.getByText('Proposta ricevuta, in attesa di controllo.',{exact:true}).waitFor();
  const localAnalytics=await p.evaluate(()=>localStorage.getItem('cimabecco:insights:v1'));
  const arg={p_submission_id:pending.id};
  await read(rpc(withdraw,other,arg),403,'42501');
  await read(rpc('cima_gpx_review_detail',other,arg),403,'42501');
  assert.deepEqual(await read(rpc('cima_gpx_list_my_submissions',other,{}),200),[]);
  assert([401,403].includes((await rpc(withdraw,null,arg)).status));
  await ask();
  await p.getByRole('button',{name:'Annulla',exact:true}).click();
  assert.equal(gpxWrites.filter(([url])=>url.endsWith(withdraw)).length,0);
  await ask();
  const withdrew=exactResponse(withdraw); await conf();
  assert.equal((await read(withdrew,200))[0].status,'withdrawn');
  await p.getByText(/Proposta ritirata\. Correggi il ritaglio/).waitFor();
  await p.getByRole('slider',{name:'Trim the end',exact:true}).press('ArrowLeft');
  await start(); assert.equal(await field().inputValue(),ownerMeta);
  const approved=await submit();
  assert.equal(approved.status,'approved'); assert.equal(approved.public_id,null);
  await p.getByText('La traccia rimane privata.',{exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Ritira e correggi',exact:true}).count(),0);
  assert.deepEqual(gpxWrites.filter(([url])=>url.endsWith('/cima_gpx_submit')).map(([,body])=>body.p_segments.map(s=>s.length)),[[3,4],[3,3]]);
  const moved=Buffer.from(data.toString().replace(/lon="([\d.]+)"/g,(_,n)=>'lon="'+(Number(n)+.1).toFixed(5)+'"'));
  await importFile(moved,2);
  await start(); await field().fill(ownerMeta);
  await p.getByRole('checkbox',{name:/Ho il diritto/}).check();
  const stale=await submit();
  assert.equal(stale.status,'pending');
  await p.getByText('Proposta ricevuta, in attesa di controllo.',{exact:true}).waitFor();
  const reviewerDecision=await read(rpc('cima_gpx_review',reviewer,{p_submission_id:stale.id,p_decision:'approved',p_reason:'Fixture: moderation commits first'}),200);
  assert.equal(reviewerDecision[0].status,'approved');
  await ask(); const conflict=exactResponse(withdraw); await conf();
  await read(conflict,409,'PT409');
  await p.getByText(/Non è stata ritirata\. Chiudi il modulo/).waitFor();
  assert.equal((await read(rpc('cima_gpx_list_my_submissions',owner,{}),200)).find(x=>x.id===stale.id).status,'approved');
  assert.deepEqual(await read(request('/rest/v1/cima_community_tracks?select=id,title,segments',null,null,'GET'),200),[]);
  assert.deepEqual(await read(request('/rest/v1/cima_community_tracks?select=id,title,segments',other,null,'GET'),200),[]);
  for(const id of [approved.id,stale.id]){
   await read(rpc('cima_gpx_review_detail',other,{p_submission_id:id}),403,'42501');
   assert([401,403].includes((await rpc('cima_gpx_review_detail',null,{p_submission_id:id})).status));
  }
  for(const [url,pl] of gpxWrites)if(url.endsWith('/cima_gpx_submit')){
   assert.deepEqual(Object.keys(pl).sort(),['p_metadata','p_segments']);
   assert.equal(pl.p_metadata.share_publicly,false);
   assert(pl.p_segments.flat().every(pt=>pt.length===2));
  }
  assert(writes.every(url=>['/auth/v1/token','/rest/v1/rpc/cima_gpx_contribution_capability','/rest/v1/rpc/cima_gpx_submit','/rest/v1/rpc/'+withdraw].includes(url)),JSON.stringify(writes));
  assert.deepEqual(external,[]);
  assert.equal(await p.evaluate(()=>localStorage.getItem('cimabecco:insights:v1')),localAnalytics);
  assert(!p.url().includes('/community/tracce/'));
  assert.equal(await p.locator('.gpx-panel a[href*="/community/tracce/"]').count(),0);
  console.log('PASS Chromium: password login, private withdraw/trim/resubmit, lateral denial and PT409 stale UI conflict; no public records');
 }finally{await browser.close();}
}
