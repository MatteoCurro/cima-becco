import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
const [boardFile,pglite]=process.argv.slice(2);
assert(boardFile?.startsWith('/')&&pglite?.startsWith('/'));
const board=await readFile(boardFile);
assert.equal(createHash('sha1').update('blob '+board.length+'\0').update(board).digest('hex'),
  'd2e036187f44f6871b1ae55a8504fd6459abb919');
const { PGlite }=await import(pathToFileURL(pglite).href);
const db=new PGlite();
const origin='http://127.0.0.1:5491', api='http://fixture.localhost:5412';
const target='it-gym-900001',manager='00000000-0000-4000-8000-0000000000a1',other='00000000-0000-4000-8000-0000000000b2';
const q=async(s,b)=>(await db.query(s,b)).rows;
let browser;
try{
 await db.exec(`
   create role anon nologin; create role authenticated nologin; create schema auth;
   create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
   create function auth.uid() returns uuid language sql stable as $f$
     select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
   grant usage on schema auth to anon,authenticated;`);
 const load=async file=>db.exec(await readFile('supabase/migrations/'+file+'.sql','utf8'));
 await load('20261203210559_cima_admin_directory_v1');
 await load('20261203210600_cima_org_access_v1');
 await db.exec(board.toString('utf8'));
 await load('20261204133000_cima_gym_gallery_presentation_v1');
 await load('20261204154600_cima_org_private_course_metadata_v1');
 for(const id of [manager,other])await q('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[id,id+'@example.test']);
 await q("insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym',$1,'palestra-sintetica','Palestra di prova')",[target]);
 await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym',$1,$2,'manager')",[target,manager]);
 browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--disable-webgl','--disable-background-networking']});
 let sessionFailure=true,lostReceipt=true,schemaMissing=false; const writes=[],errors=[],probes=[];
 async function pageFor(user){
  const c=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await c.addInitScript(id=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
   access_token:'test-'+id,refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,
   user:{id,email:'fake@example.test',created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}}})),user);
  await c.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url()), method=req.method();
   if(url.origin===origin)return method==='GET'?r.continue():r.abort();
   if(url.origin!==api)return r.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
   const respond=(status,json)=>r.fulfill({status,headers,json});
   if(method==='OPTIONS')return r.fulfill({status:204,headers});
   const table=url.pathname.split('/').pop(),v=(k)=>url.searchParams.get(k)?.replace(/^eq\./,'');
   const body=method==='POST'?req.postDataJSON():null;
   assert.equal(req.headers().authorization,'Bearer test-'+user);
   if(method==='GET'&&['profiles','saved_items'].includes(table))return respond(200,[]);
   if(body)writes.push({user,table,body});
   try{
    if(table==='cima_org_posts'&&v('limit')==='0'&&schemaMissing)return respond(400,{code:'42703'});
    if(table==='cima_org_course_sessions'&&body&&sessionFailure){
     sessionFailure=false;return respond(503,{code:'test_pre_commit_failure'});
    }
    const rows=await db.transaction(async tx=>{
     await tx.exec('set local role authenticated');
     await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);
     const run=async(s,p)=>(await tx.query(s,p)).rows;
     if(table==='cima_org_assignments'){
      probes.push(user);
      assert.equal(v('atlas_id'),target);assert.equal(v('user_id'),user);assert.equal(v('kind'),'gym');
      return run("select id from public.cima_org_assignments where kind='gym' and atlas_id=$1 and user_id=$2 and role in ('manager','editor') and revoked_at is null and valid_from<=now() and (valid_until is null or valid_until>now())",[target,user]);
     }
     if(table==='cima_org_targets'){
      assert.equal(v('atlas_id'),target);assert.equal(v('kind'),'gym');
      return run("select atlas_id from public.cima_org_targets where kind='gym' and atlas_id=$1 and active",[target]);
     }
     if(table==='cima_org_posts'){
      if(!body){
       assert.equal(v('atlas_id'),target);assert.equal(v('kind'),'gym');assert.equal(v('status'),'draft');
       if(v('limit')==='0')return run('select id,course_environment,location_country_code,places_available from public.cima_org_posts limit 0');
       return run("select id from public.cima_org_posts where kind='gym' and atlas_id=$1 and post_type=$2 and slug=$3 and status='draft'",[target,v('post_type'),v('slug')]);
      }
      assert.equal(body.kind,'gym');assert.equal(body.atlas_id,target);
      const allowed=['kind','atlas_id','slug','post_type','title','body','course_environment','location_kind','location_name',
       'meeting_point','location_country_code','location_municipality','location_admin_area','location_street_address',
       'fee_minor','fee_currency','capacity','places_available'];
      const keys=Object.keys(body);
      assert(keys.every(k=>allowed.includes(k)));
      return run('insert into public.cima_org_posts('+keys.join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',keys.map(k=>body[k]));
     }
     assert.equal(table,'cima_org_course_sessions');
     if(!body){
      if(v('limit')==='0')return run('select id,timezone from public.cima_org_course_sessions limit 0');
      return run('select starts_at,ends_at,timezone from public.cima_org_course_sessions where post_id=$1',[v('post_id')]);
     }
     for(const values of body)await run('insert into public.cima_org_course_sessions(post_id,starts_at,ends_at,timezone) values($1,$2,$3,$4)',
       [values.post_id,values.starts_at,values.ends_at,values.timezone]);
     return [];
    });
    if(table==='cima_org_course_sessions'&&body&&lostReceipt){
     lostReceipt=false;return respond(503,{code:'test_lost_response_after_commit'});
    }
    return method==='POST'?r.fulfill({status:201,headers}):respond(200,rows);
   }catch(e){errors.push([method,table,e.code,e.message]);return respond(e.code==='42501'?403:400,{code:e.code,message:e.message});}
  });
  const p=await c.newPage();p.setDefaultTimeout(15000);
  return {c,p};
 }
 const path='/tests/fixtures/private-board-editor/';
 const denied=await pageFor(other);
 await denied.p.goto(origin+path);
 assert.equal(await denied.p.getByRole('button',{name:'Nuova bozza'}).count(),0);
 assert.deepEqual(probes,[]);
 const foreignCheck=denied.p.waitForResponse(r=>r.url().includes('/rest/v1/cima_org_assignments')&&r.request().method()==='GET');
 await denied.p.goto(origin+path+'?enabled');
 await foreignCheck;
 assert.equal(await denied.p.getByRole('button',{name:'Nuova bozza'}).count(),0);
 assert.deepEqual(writes,[]);
 await denied.c.close();
 schemaMissing=true;
 const unavailable=await pageFor(manager);
 const schemaCheck=unavailable.p.waitForResponse(r=>r.url().includes('/rest/v1/cima_org_posts')&&r.status()===400);
 await unavailable.p.goto(origin+path+'?enabled');await schemaCheck;
 assert.equal(await unavailable.p.getByRole('button',{name:'Nuova bozza'}).count(),0);
 await unavailable.c.close();schemaMissing=false;
 const {c,p}=await pageFor(manager);
 await p.goto(origin+path+'?enabled');
 const open=()=>p.getByRole('button',{name:'Nuova bozza',exact:true}).click();
 const save=()=>p.getByRole('button',{name:'Salva bozza privata',exact:true}).click();
 const success=p.getByText('Bozza privata salvata. Nulla è stato pubblicato.',{exact:true});
 const title=p.getByRole('textbox',{name:'Titolo',exact:true}), body=p.getByRole('textbox',{name:'Testo della bozza',exact:true});
 await open();await title.fill('Notizia privata');await body.fill('Una notizia in testo semplice.');await save();await success.waitFor();
 await open();await p.getByRole('combobox',{name:'Contenuto',exact:true}).selectOption('course');await title.fill('Corso privato');
 await body.fill('Una bozza di corso in ambiente.');await p.getByRole('combobox',{name:'Tipo di corso',exact:true}).selectOption('ambiente');
 await p.getByRole('combobox',{name:'Modalità del luogo',exact:true}).selectOption('on_site');
 await p.getByLabel('Nome del luogo',{exact:true}).fill('Palestra di prova');
 await p.getByLabel('Codice paese (es. IT)',{exact:true}).fill('IT');
 await p.getByLabel('Comune',{exact:true}).fill('Comune sintetico');
 await p.getByLabel('Posti disponibili',{exact:true}).fill('0');
 await p.getByLabel('Inizio',{exact:true}).fill('2027-01-21T18:00');
 await p.getByLabel('Fine',{exact:true}).fill('2027-01-21T19:30');
 await save();await p.getByText(/La bozza del corso esiste/).waitFor();
 assert.equal(await success.count(),0);
 await p.getByRole('button',{name:'Riprova il salvataggio',exact:true}).click();
 await success.waitFor();
 assert.equal(await p.getByRole('button',{name:/Pubblica/}).count(),0);
 assert.deepEqual(errors,[]);
 assert.equal(writes.filter(w=>w.table==='cima_org_posts').length,2);
 const sessions=writes.filter(w=>w.table==='cima_org_course_sessions');
 assert.equal(sessions.length,2);
 assert.deepEqual(sessions[0].body,sessions[1].body);
 for(const write of writes)assert.equal(write.user,manager);
 assert.deepEqual(await q("select post_type,status,places_available,fee_minor,hero_media_id from public.cima_org_posts order by post_type"),[
   {post_type:'course',status:'draft',places_available:0,fee_minor:null,hero_media_id:null},
   {post_type:'news',status:'draft',places_available:null,fee_minor:null,hero_media_id:null}]);
 const [one]=await q('select starts_at,ends_at,timezone from public.cima_org_course_sessions');
 assert.equal(one.starts_at.toISOString(),'2027-01-21T17:00:00.000Z');
 assert.equal(one.ends_at-one.starts_at,90*60*1000);
 assert.equal(one.timezone,'Europe/Rome');
 assert.equal((await q('select id from public.cima_org_course_sessions')).length,1);
 await c.close();
 console.log('PASS browser 390px: gate closed and unassigned denied; private news and course saved; partial session retry and lost receipt reconciled; exactly one session, zero publications.');
}finally{await browser?.close();await db.close();}
