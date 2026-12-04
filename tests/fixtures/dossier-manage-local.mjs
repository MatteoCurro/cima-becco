/** Browser and actual SQL; only Auth/HTTP emulated. No actual user or external calls. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
const modulePath=process.env.QA_PGLITE_MODULE;
assert(modulePath&&isAbsolute(modulePath));
const {PGlite}=await import(pathToFileURL(modulePath));
const db=new PGlite(),q=async(sql,args)=>(await db.query(sql,args)).rows;
const on='http://127.0.0.1:5508',off='http://127.0.0.1:5509',api='http://fixture.localhost:5412';
const gym={kind:'gym',id:'it-gym-0001',path:'/palestre/king-rock-verona/',heading:/King Rock/};
const cai={kind:'cai',id:'org:cai:sezione:9212006',path:'/sezioni-cai/cai-cuneo/',heading:/Cuneo/i};
const actions={
 cima_cms_description_public:['p_kind','p_atlas_id'],
 cima_org_own_description_proposal:['p_kind','p_atlas_id'],
 cima_org_save_description_proposal:['p_kind','p_atlas_id','p_expected_assignment','p_expected_revision','p_description'],
 cima_org_description_submission_status:['p_kind','p_atlas_id'],
 cima_org_submit_description_proposal:['p_kind','p_atlas_id','p_assignment','p_revision'],
};
const user='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
const current='2026-01-01T00:00:00.000Z';
const profile=id=>({id,aud:'authenticated',role:'authenticated',email:'qa-'+id+'@example.test',
 email_confirmed_at:current,created_at:current,user_metadata:{},app_metadata:{},is_anonymous:false});
const jwt=id=>'qa-dossier-token-'+id;
let pipeline=Promise.resolve(),browser;
const calls=[];
function scoped(id, fn){
 const next=pipeline.then(async()=>{
  await db.exec('begin');
  try{
   await db.exec('set local role '+(id?'authenticated':'anon'));
   if(id)await q("select set_config('request.jwt.claim.sub',$1,true)",[id]);
   const rows=await fn();await db.exec('commit');return rows;
  }catch(error){await db.exec('rollback');throw error;}
 });
 pipeline=next.catch(()=>{});
 return next;
}
try{
 await db.exec(`create role anon nologin;create role authenticated nologin;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
 create function auth.uid() returns uuid language sql stable set search_path='' as $f$
   select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
 grant usage on schema auth to anon,authenticated;`);
 for(const name of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
  '20261203210700_cima_cms_editorial_v1','20261204152000_cima_cms_description_publication_v1',
  '20261204154000_cima_org_description_proposals_v1','20261204160000_cima_org_description_review_v1']){
  await db.exec(await readFile(new URL('../../supabase/migrations/'+name+'.sql',import.meta.url),'utf8'));
 }
 for(const id of [user,other])await q('insert into auth.users values($1,$2,now(),false)',[id,profile(id).email]);
 for(const target of [gym,cai]){
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values($1,$2,$3,$3)',[target.kind,target.id,target.path.split('/')[2]]);
  await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values($1,$2,$3,$4)",[target.kind,target.id,user,target===gym?'manager':'editor']);
 }
 browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM||undefined,args:['--disable-webgl','--disable-background-networking']});
 async function dossier(target,account,origin=on,width=1440){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  if(account)await c.addInitScript(s=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify(s)),{
   access_token:jwt(account),refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user:profile(account)});
  await c.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url()),method=request.method();
   if([on,off].includes(url.origin))return method==='GET'?r.continue():r.abort();
   if(url.origin!==api)return r.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
   const respond=(status,json)=>r.fulfill({status,headers,json});
   if(method==='OPTIONS')return r.fulfill({status:204,headers});
   if(url.pathname==='/auth/v1/user')return respond(account?200:401,account?profile(account):{message:'no session'});
   const id=request.headers().authorization==='Bearer '+jwt(account)?account:null;
   const name=url.pathname.split('/').at(-1);
   if(name==='profiles')return respond(200,{id:account,username:'qa-manager',created_at:current});
   if(name==='saved_items')return respond(200,[]);
   if(name==='cima_org_targets'){
    const target=[gym,cai].find(x=>x.id===url.searchParams.get('atlas_id')?.slice(3));
    return respond(200,target?{atlas_id:target.id,kind:target.kind,slug:target.path.split('/')[2],display_name:target===gym?'King Rock Verona':'CAI Cuneo',active:true}:null);
   }
   if(name==='cima_org_claims')return respond(200,null);
   if(name==='cima_gym_gallery_public')return respond(200,[]);
   if(!Object.hasOwn(actions,name)){return respond(404,{code:'fixture_unhandled'});}
   const data=request.postDataJSON();
   calls.push({name,id,data});
   try{
    const rows=await scoped(id,()=>q('select * from public.'+name+'('+actions[name].map((_,i)=>'$'+(i+1)).join(',')+')',
     actions[name].map(k=>data[k])));
    return respond(200,rows);
   }catch(error){return respond(error.code==='42501'?403:error.code==='PT409'?409:400,{code:error.code,message:error.message});}
  });
  const page=await c.newPage();page.setDefaultTimeout(7500);
  assert.equal((await page.goto(origin+target.path,{waitUntil:'domcontentloaded'})).status(),200);
  await page.getByRole('heading',{name:target.heading}).first().waitFor();
  return {c,page};
 }
 const named=(p,name)=>p.getByRole('button',{name,exact:true});
 const proposal=p=>p.getByRole('region',{name:'Bozza di descrizione della scheda',exact:true});
 const trigger=p=>p.getByRole('link',{name:'Gestisci scheda',exact:true});
 const editor=p=>p.getByRole('main');
 const confirm=p=>named(editor(p),'Conferma invio alla redazione');
 const textarea=p=>editor(p).getByRole('textbox',{name:'Testo della proposta',exact:true});
 const g=await dossier(gym,user,on,390);
 await trigger(g.page).waitFor();
 assert.equal(await proposal(g.page).count(),0);
 assert.equal(await g.page.getByRole('textbox',{name:'Testo della proposta'}).count(),0);
 assert.equal(calls.filter(x=>x.name==='cima_org_own_description_proposal'&&x.id===user&&x.data.p_atlas_id===gym.id).length,1);
 await trigger(g.page).click();
 await editor(g.page).getByRole('heading',{name:'Gestisci scheda',exact:true}).waitFor();
 assert.equal(new URL(g.page.url()).pathname,'/gestione/');
 assert.equal(new URL(g.page.url()).searchParams.get('scheda'),gym.id);
 assert.equal(await editor(g.page).evaluate(d=>d.getBoundingClientRect().width<=innerWidth),true);
 assert.equal(await g.page.locator('meta[name=robots]').getAttribute('content'),'noindex,nofollow');
 assert.equal(await textarea(g.page).inputValue(),'');
 const text='Descrizione sintetica, conservata privatamente.';
 await textarea(g.page).fill(text);
 await named(editor(g.page),'Salva la bozza').click();
 await editor(g.page).getByText(/Bozza salvata/).waitFor();
 await editor(g.page).locator('details p').getByText(text,{exact:true}).waitFor();
 await named(editor(g.page),'Invia la proposta alla redazione').click();
 await confirm(g.page).click();
 await editor(g.page).getByText(/versione 1: In revisione/).waitFor();
 assert.equal(new URL(g.page.url()).pathname,'/gestione/');
 assert.equal(await g.page.getByRole('button',{name:'Pubblica',exact:true}).count(),0);
 await g.page.getByRole('link',{name:'Visualizza scheda',exact:true}).click();
 await g.page.getByRole('heading',{name:gym.heading}).first().waitFor();
 assert.equal(g.page.url(),on+gym.path);
 assert.equal(await g.page.getByText(text,{exact:true}).count(),0);

 const wrong=await dossier(cai,other);
 await wrong.page.waitForLoadState('networkidle');
 assert.equal(await trigger(wrong.page).count(),0);
 await wrong.page.goto(on+'/gestione/?'+new URLSearchParams({tipo:cai.kind,scheda:cai.id}));
 await wrong.page.getByText('Non risulta un incarico attivo per questa scheda.',{exact:true}).waitFor();
 assert.equal(await textarea(wrong.page).count(),0);
 assert.equal(calls.some(x=>x.name==='cima_org_description_submission_status'&&x.id===other),false);
 await wrong.c.close();

 const ca=await dossier(cai,user);
 await trigger(ca.page).click();
 await textarea(ca.page).fill('Testo CAI privato non salvato.');
 await q("update public.cima_org_assignments set revoked_at=now() where kind='cai' and user_id=$1",[user]);
 await named(editor(ca.page),'Salva la bozza').click();
 await editor(ca.page).getByText(/L’incarico non è più attivo/).waitFor();
 assert.equal(await textarea(ca.page).count(),0);
 await ca.page.getByRole('link',{name:'Visualizza scheda',exact:true}).click();
 assert.equal(await trigger(ca.page).count(),0);
 await ca.page.reload();
 await ca.page.waitForLoadState('networkidle');
 assert.equal(await trigger(ca.page).count(),0);
 await ca.c.close();

 const anon=await dossier(gym,null);
 await anon.page.waitForLoadState('networkidle');
 assert.equal(await trigger(anon.page).count(),0);
 await anon.c.close();
 const fallback=await dossier(gym,user,off);
 assert.equal(await trigger(fallback.page).count(),0);
 await named(fallback.page,'Apri la bozza').click();
 assert.equal(await proposal(fallback.page).getByRole('textbox',{name:'Testo della proposta'}).inputValue(),text);
 assert.equal(new URL(fallback.page.url()).pathname,gym.path);
 assert.equal(await fallback.page.getByRole('heading',{name:'Gestisci scheda',exact:true}).count(),0);
 await fallback.c.close();await g.c.close();
 console.log('PASS actual King Rock/Cuneo dossiers; separate noindex workspace and genuine return link, scoped real SQL save and submit, revoked/other account, legacy OFF.');
}finally{await browser?.close();await db.close();}
