import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
const qa=process.env.GPX_QA_DIR;
if(!qa)throw Error('Set GPX_QA_DIR to the temporary fixture/migration directory (see README).');
const require=createRequire(join(qa,'package.json'));
const {PGlite}=require('@electric-sql/pglite');
const chromiumModule=require('@sparticuz/chromium');
const headless=chromiumModule.default??chromiumModule;
const origin='http://127.0.0.1:5187';
const owner='00000000-0000-4000-8000-0000000000a1',other='00000000-0000-4000-8000-0000000000b2';
const db=new PGlite();
const sql=['20261203210559_cima_admin_directory_v1.sql','20261203210600_cima_org_access_v1.sql',
 '20261203210700_cima_cms_editorial_v1.sql','20261207080000_cima_gpx_private_intake_v1.sql',
 '20261207080100_cima_gpx_withdraw_pending_private_v1.sql'];
const q=async(s,b)=>(await db.query(s,b)).rows;
let b;
try{
 await db.exec(await readFile(new URL('./auth-bootstrap.sql',import.meta.url),'utf8'));
 for(const f of sql){
  await db.exec(await readFile(new URL('../../../supabase/migrations/'+f,import.meta.url),'utf8'))
   .catch(err=>{throw Error(f+': '+err.message);});
 }
 for(const id of [owner,other])await q('insert into auth.users(id,email,email_confirmed_at,is_anonymous) values ($1,$2,now(),false)',[id,id+'@example.test']);
 const fixture=await readFile(new URL('./synthetic.gpx',import.meta.url));
 const expires_at=Math.floor(Date.now()/1000)+3600;
 const jwt=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:owner,exp:expires_at})).toString('base64url')+'.qa';
 b=await chromium.launch({executablePath:await headless.executablePath(),args:[...headless.args,'--no-sandbox','--disable-webgl']});
 const context=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const p=await context.newPage();
 p.setDefaultTimeout(7500);
 await p.context().addInitScript(({jwt,expires_at,owner})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({access_token:jwt,refresh_token:'synthetic',expires_at,user:{id:owner,email:'trial@example.test',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}}})),{jwt,expires_at,owner});
 const changes=[],blocked=[],analytics=[],withdraw=[],accountReads=[],revoke=[];
 let rejectFirst=true,rejectFirstRevoke=true;
 await p.context().route('**/*',async r=>{
  const u=new URL(r.request().url()), method=r.request().method();
  if(u.origin!==origin&&/analytics|clarity|posthog|gtag/i.test(u.href))analytics.push(u.href);
  if(u.origin===origin&&method==='GET'&&u.pathname==='/data/venues.json')return r.fulfill({json:{venues:[]}});
  if(u.origin===origin&&method==='GET'&&u.pathname==='/data/routes.json')return r.fulfill({json:{routes:[]}});
  if(u.origin===origin){if(method!=='GET')blocked.push(method+' '+u.pathname);return method==='GET'?r.continue():r.abort();}
  if(u.hostname!=='fixture.localhost'){if(method!=='GET')blocked.push(method+' '+u.pathname);return r.abort();}
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
  const respond=(status,json)=>r.fulfill({status,headers,json});
  if(method==='OPTIONS')return r.fulfill({status:204,headers});
  if(method==='GET'&&u.pathname==='/auth/v1/user') {
   assert.equal(r.request().headers().authorization,'Bearer '+jwt);
   return respond(200,{id:owner,email:'trial@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}});
  }
  if(method==='GET'&&['/rest/v1/profiles','/rest/v1/saved_items','/rest/v1/climbing_contributions','/rest/v1/climbing_approved_credits'].includes(u.pathname))return respond(200,[]);
  const name=u.pathname.split('/').pop();
  if(method!=='POST'||!['cima_gpx_submit','cima_gpx_withdraw_pending_private','cima_gpx_set_visibility','cima_gpx_contribution_capability','cima_gpx_list_my_submissions'].includes(name)){blocked.push(method+' '+u.pathname);return respond(404,{});}
  const data=r.request().postDataJSON(); const who=name==='cima_gpx_withdraw_pending_private'&&rejectFirst?(rejectFirst=false,other):name==='cima_gpx_set_visibility'&&rejectFirstRevoke?(rejectFirstRevoke=false,other):owner;
  assert.equal(r.request().headers().authorization,'Bearer '+jwt);
  await db.exec('reset role; set role authenticated');
  await q("select set_config('request.jwt.claim.sub',$1,false)",[who]);
  try {
   if(name==='cima_gpx_list_my_submissions'){
    accountReads.push(data);
    return respond(200,await q('select * from public.cima_gpx_list_my_submissions()'));
   }
   if(name==='cima_gpx_contribution_capability')return respond(200,await q('select * from public.cima_gpx_contribution_capability()'));
   if(name==='cima_gpx_submit'){
    changes.push(data);
    return respond(200,await q('select * from public.cima_gpx_submit($1::jsonb,$2::jsonb)',[JSON.stringify(data.p_metadata),JSON.stringify(data.p_segments)]));
   }
   if(name==='cima_gpx_set_visibility'){
    revoke.push({who,data});
    assert.equal(data.p_share_publicly,false);
    return respond(200,await q('select * from public.cima_gpx_set_visibility($1,$2)',[data.p_submission_id,data.p_share_publicly]));
   }
   withdraw.push({who,data});
   await new Promise(resolve=>setTimeout(resolve,300));
   return respond(200,await q('select * from public.cima_gpx_withdraw_pending_private($1)',[data.p_submission_id]));
  }catch(e){return respond(e.code==='42501'?403:e.code==='PT409'?409:400,{code:e.code,message:e.message});}
 });
 await p.goto(origin+'/#import',{waitUntil:'domcontentloaded',timeout:45000});
 await p.locator('input[accept*="gpx"]').setInputFiles({name:'synthetic.gpx',mimeType:'application/gpx+xml',buffer:fixture});
 const localAnalytics=await p.evaluate(()=>localStorage.getItem('cimabecco:insights:v1'));
 const start=()=>p.getByRole('button',{name:'Salva la traccia'}).click();
 const send=()=>p.getByRole('button',{name:'Salva traccia'}).click();
 const ask=()=>p.getByRole('button',{name:'Ritira e correggi'}).click();
 const confirm=()=>p.getByRole('button',{name:'Conferma ritiro'}).click();
 await start();
 const plain='Bozza sintetica conservata anche dopo il ritiro.';
 await p.getByLabel('Titolo').fill('Giro di collaudo privato',{timeout:20000});
 await p.getByLabel('Descrizione').fill(plain,{timeout:20000});
 await p.getByRole('checkbox',{name:/Ho il diritto/}).check();
 await send();
 await p.getByText('Proposta ricevuta, in attesa di controllo.').waitFor();
 await ask();
 await p.getByRole('button',{name:'Annulla',exact:true}).click();
 assert.equal(withdraw.length,0);
 await ask(); await confirm();
 await p.getByRole('button',{name:'Ritiro in corso…'}).waitFor();
 await p.getByText('Questo account non può ritirare la proposta. Il file resta aperto.').waitFor();
 await confirm();
 await p.getByText(/Proposta ritirata\. Correggi il ritaglio/).waitFor();
 await p.getByRole('slider',{name:'Trim the end'}).press('ArrowLeft');
 await start();
 assert.equal(await p.getByLabel('Descrizione').inputValue(),plain);
 await send();
 await p.getByText('La traccia rimane privata.').waitFor();
 assert.equal(await p.getByRole('button',{name:'Ritira e correggi'}).count(),0);
 assert.deepEqual(changes.map(payload=>payload.p_segments.map(s=>s.length)),[[3,4],[3,3]]);
 assert.deepEqual(changes[1].p_segments,[changes[0].p_segments[0],changes[0].p_segments[1].slice(0,-1)]);
 for(const data of changes){
  assert.deepEqual(Object.keys(data).sort(),['p_metadata','p_segments']);
  assert.equal(data.p_metadata.share_publicly,false);
  assert(data.p_segments.flat().every(p=>p.length===2));
 }
 assert.deepEqual(withdraw.map(a=>a.who),[other,owner]);
 assert.deepEqual(withdraw[0].data,withdraw[1].data);
 await db.exec('reset role');
 assert.deepEqual((await q('select status from cima_cms_private.gpx_contributions order by created_at')).map(r=>r.status),['withdrawn','approved']);
 assert.deepEqual(await q('select * from public.cima_community_tracks'),[]);
 // Simulate an actual reviewer approval committed after an old pending receipt was issued.
 const administrator='00000000-0000-4000-8000-0000000000ad';
 await q('insert into auth.users(id,email,email_confirmed_at,is_anonymous) values ($1,$2,now(),false)',[administrator,'qa-admin@example.test']);
 await q('insert into public.cima_admins(user_id) values($1)',[administrator]);
 const role=async(id)=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
 await role(owner);
 const moved=changes[0].p_segments.map(s=>s.map(([x,y])=>[x+0.1,y]));
 const [stale]=await q('select * from public.cima_gpx_submit($1::jsonb,$2::jsonb)',[JSON.stringify(changes[0].p_metadata),JSON.stringify(moved)]);
 assert.equal(stale.status,'pending');
 await role(administrator);
 const [reviewed]=await q("select * from public.cima_gpx_review($1,'approved','Synthetic review wins the race')",[stale.id]);
 assert.equal(reviewed.status,'approved');
 await role(owner);
 await assert.rejects(q('select * from public.cima_gpx_withdraw_pending_private($1)',[stale.id]),e=>e.code==='PT409');
 assert.equal((await q('select status from public.cima_gpx_list_my_submissions() where id=$1',[stale.id]))[0].status,'approved');
 await role(other);
 const foreign={...changes[1].p_metadata,title:'Traccia di un altro account'};
 await q('select * from public.cima_gpx_submit($1::jsonb,$2::jsonb)',[JSON.stringify(foreign),JSON.stringify(changes[1].p_segments)]);
 assert.deepEqual((await q('select title from public.cima_gpx_list_my_submissions()')).map(row=>row.title),[foreign.title]);
 await role(owner);
 assert.ok((await q('select title from public.cima_gpx_list_my_submissions()')).every(row=>row.title!==foreign.title));
 await p.goto(origin+'/#account/contributi',{waitUntil:'domcontentloaded'});
 const history=p.getByRole('region',{name:'Le mie tracce GPX'});
 await history.getByRole('link',{name:'Importa un GPX'}).waitFor();
 await history.getByText('Ritirata',{exact:false}).waitFor();
 assert.equal(await history.getByText('Giro di collaudo privato',{exact:true}).count(),3);
 assert.equal(await history.getByText(foreign.title).count(),0);
 assert.ok(accountReads.length>0&&accountReads.every(v=>Object.keys(v??{}).length===0));
 await db.exec("reset role; set role anon");
 await assert.rejects(q('select * from public.cima_gpx_list_my_submissions()'),e=>e.code==='42501');
 await assert.rejects(q('select * from public.cima_gpx_withdraw_pending_private($1)',[stale.id]),e=>e.code==='42501');
 assert.deepEqual(await q('select * from public.cima_community_tracks'),[]);
 // Publish only the synthetic approved row, then reopen history in a fresh document/session.
 await role(owner);
 const approved=await q("select id from public.cima_gpx_list_my_submissions() where status='approved' and id<>$1",[stale.id]);
 assert.equal(approved.length,1);
 const id=approved[0].id;
 const [shared]=await q('select * from public.cima_gpx_set_visibility($1,true)',[id]);
 assert(shared.public_id);
 await db.exec("reset role; set role anon");
 assert.equal((await q('select count(*)::int as n from public.cima_community_tracks where id=$1',[shared.public_id]))[0].n,1);
 await p.evaluate(()=>localStorage.removeItem('sb-fixture-auth-token'));
 const again=await p.context().newPage();
 await again.setViewportSize({width:390,height:844});
 await again.goto(origin+'/#account/contributi',{waitUntil:'domcontentloaded'});
 const hist=again.getByRole('region',{name:'Le mie tracce GPX'});
 const privateButton=hist.getByRole('button',{name:'Rendi privata'});
 await privateButton.click();
 await hist.getByText(/Non riesco a confermare/).waitFor();
 assert.equal((await q('select count(*)::int as n from public.cima_community_tracks where id=$1',[shared.public_id]))[0].n,1);
 await privateButton.click();
 await hist.getByText('La traccia ora è privata. Resta nel tuo storico.').waitFor();
 assert.equal(await privateButton.count(),0);
 assert.deepEqual(revoke.map(e=>e.who),[other,owner]);
 assert(Object.keys(revoke[1].data).length===2&&revoke[1].data.p_submission_id===id);
 await db.exec("reset role; set role anon");
 assert.deepEqual(await q('select * from public.cima_community_tracks'),[]);
 await role(owner);
 const kept=await q('select status,public_id from public.cima_gpx_list_my_submissions() where id=$1',[id]);
 assert.deepEqual(kept,[{status:'approved',public_id:null}]);
 await again.reload({waitUntil:'domcontentloaded'});
 await hist.getByText(/Non condivisa/).first().waitFor();
 assert.equal(await privateButton.count(),0);
 assert.deepEqual(blocked,[]); assert.deepEqual(analytics,[]);
 assert.equal(await p.evaluate(()=>localStorage.getItem('cimabecco:insights:v1')),localAnalytics);
 assert(!p.url().includes('/community/tracce/'));
 assert.equal(await p.locator('.gpx-panel a[href*="/community/tracce/"]').count(),0);
 // Exercise the new console link with synthetic sessions only, and use the real local SQL.
 const queuedTitle='GPX privato per la console di prova';
 const novel=moved.map(segment=>segment.map(([x,y])=>[x+0.2,y]));
 const [queued]=await q('select * from public.cima_gpx_submit($1::jsonb,$2::jsonb)',
   [JSON.stringify({...changes[0].p_metadata,title:queuedTitle}),JSON.stringify(novel)]);
 assert.equal(queued.status,'pending');
 await b.close();
 async function consoleSession(who){
  b=await chromium.launch({executablePath:await headless.executablePath(),args:[...headless.args,'--no-sandbox','--disable-webgl']});
  const c=await b.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const reads=[];
  const ticket=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:who,exp:expires_at})).toString('base64url')+'.qa';
  const user={id:who,email:who+'@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}};
  await c.addInitScript(({ticket,expires_at,user})=>localStorage.setItem('sb-fixture-auth-token',
    JSON.stringify({access_token:ticket,refresh_token:'synthetic',expires_at,user})),{ticket,expires_at,user});
  await c.route('**/*',async r=>{
    const url=new URL(r.request().url()), method=r.request().method();
    if(url.origin===origin)return method==='GET'?r.continue():r.abort();
    if(url.hostname!=='fixture.localhost')return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    assert.equal(r.request().headers().authorization,'Bearer '+ticket);
    if(url.pathname==='/auth/v1/user')return reply(200,user);
    const name=url.pathname.split('/').pop();
    if(!['cima_org_is_admin','cima_gpx_list_review_queue','cima_gpx_review_detail','cima_gpx_review'].includes(name)||method!=='POST')return reply(404,{});
    reads.push(name);
    await role(who);
    try {
      if(name==='cima_org_is_admin')return reply(200,(await q('select public.cima_org_is_admin() as value'))[0].value);
      if(name==='cima_gpx_list_review_queue')return reply(200,await q('select * from public.cima_gpx_list_review_queue()'));
      const args=r.request().postDataJSON();
      if(name==='cima_gpx_review_detail')return reply(200,await q('select * from public.cima_gpx_review_detail($1)',[args.p_submission_id]));
      return reply(200,await q('select * from public.cima_gpx_review($1,$2,$3)',[args.p_submission_id,args.p_decision,args.p_reason]));
    }catch(error){return reply(error.code==='42501'?403:400,{code:error.code,message:error.message});}
  });
  const page=await c.newPage();page.setDefaultTimeout(12000);
  await page.goto(origin+'/amministrazione/?vista=gpx',{waitUntil:'domcontentloaded'});
  return {c,page,reads};
 }
 const denied=await consoleSession(owner);
 await denied.page.getByText('Accesso riservato agli amministratori.').waitFor();
 assert(denied.reads.length>0&&denied.reads.every(name=>name==='cima_org_is_admin'));
 await b.close();
 const moderation=await consoleSession(administrator);
 const nav=moderation.page.getByRole('link',{name:'Tracce da controllare',exact:true});
 await nav.waitFor();
 assert.equal(await nav.getAttribute('aria-current'),'page');
 const queuedButton=moderation.page.getByRole('button',{name:new RegExp(queuedTitle)});
 await queuedButton.waitFor();
 assert(!moderation.reads.includes('cima_gpx_review_detail'));
 await queuedButton.click();
 await moderation.page.getByRole('img',{name:'Schema della traccia, senza mappa di sfondo'}).waitFor();
 await moderation.page.getByRole('button',{name:'Approva',exact:true}).click();
 await moderation.page.getByLabel('Motivazione della decisione').fill('Controllo sintetico della console');
 await moderation.page.getByRole('button',{name:'Conferma approvazione',exact:true}).click();
 await moderation.page.getByText('Traccia approvata. Rimane privata.').waitFor();
 assert.equal(await queuedButton.count(),0);
 assert.equal(moderation.reads.filter(name=>name==='cima_gpx_review').length,1);
 await role(owner);
 assert.deepEqual(await q('select status,public_id from public.cima_gpx_list_my_submissions() where id=$1',[queued.id]),[{status:'approved',public_id:null}]);
 console.log('PASS shared console denies the non-admin before reading the queue; approved privately with real fixture SQL.');
 console.log('PASS mobile import/withdraw/trim and owner history; new session opens an approved shared trace, foreign revoke denied, owner makes private, anonymous projection removed and approved receipt preserved after reload.');
}finally{await b?.close();await db.close();}
