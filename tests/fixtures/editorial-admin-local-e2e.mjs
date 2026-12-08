/*
 * Isolated production-build smoke: real browser -> loopback-only limited
 * HTTP adapter -> PostgreSQL/WASM with the migration SQL. This does NOT
 * substitute for Supabase Auth/PostgREST verification before activation.
 *
 * CMS_PGLITE_MODULE=/abs/path/to/pglite/dist/index.js CMS_CHROMIUM=/abs/path/to/chromium \
 *   node tests/fixtures/editorial-admin-local-e2e.mjs
 * Requires dist built with the loopback config in the release runbook.
 */
import assert from 'node:assert/strict';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const dbModule=process.env.CMS_PGLITE_MODULE;
if (!dbModule || !path.isAbsolute(dbModule)) throw new Error('Provide an absolute path via CMS_PGLITE_MODULE');
const { PGlite } = await import(pathToFileURL(dbModule).href);
const url='http://127.0.0.1:38007';
const authKey='sb-127-auth-token';
const publicKey='editorial-local-only';
const paths=['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1','20261203210700_cima_cms_editorial_v1'];
const roles=['admin','normal','manager'];
const ids=Object.fromEntries(roles.map((kind,i)=>[kind,'20000000-0000-4000-8000-00000000000'+(i+1)]));
const target='it-gym-0099';
const secret=randomBytes(32);
const sign=(data)=>createHmac('sha256',secret).update(data).digest('base64url');
const encode=(value)=>Buffer.from(JSON.stringify(value)).toString('base64url');
const token=(name)=>{
  const value=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:ids[name],exp:Math.floor(Date.now()/1000)+3600});
  return value+'.'+sign(value);
};
function account(wire) {
  const match=/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(wire??'');
  if(!match) return null;
  const digest=Buffer.from(sign(match[1]+'.'+match[2]));
  const given=Buffer.from(match[3]);
  if(digest.length!==given.length || !timingSafeEqual(digest,given)) return null;
  const payload=JSON.parse(Buffer.from(match[2],'base64url').toString('utf8'));
  return payload.exp>Date.now()/1000 && Object.values(ids).includes(payload.sub) ? payload.sub : null;
}
const db=new PGlite();
await db.exec(`
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(
  id uuid primary key,email text not null,email_confirmed_at timestamptz,
  is_anonymous boolean not null default false
);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;`);
for(const key of paths) await db.exec(await readFile('supabase/migrations/'+key+'.sql','utf8'));
for(const [role,id] of Object.entries(ids)) await db.query(
  'insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[id,role+'@example.invalid']);
await db.query('insert into public.cima_admins(user_id) values ($1)',[ids.admin]);
await db.query("insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym',$1,'palestra-smoke','Palestra Smoke')",[target]);
await db.query("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym',$1,$2,'manager')",[target,ids.manager]);
const calls=[];
const root=path.resolve('dist');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const apiPaths={
 cima_org_is_admin:{sql:'select public.cima_org_is_admin() as allowed',args:[]},
 cima_cms_get_entry:{sql:'select * from public.cima_cms_get_entry($1,$2)',args:['p_kind','p_atlas_id']},
 cima_cms_list_revisions:{sql:'select * from public.cima_cms_list_revisions($1,$2)',args:['p_kind','p_atlas_id']},
 cima_cms_save_revision:{sql:'select * from public.cima_cms_save_revision($1,$2,$3,$4)',args:['p_kind','p_atlas_id','p_expected_revision_id','p_content']},
 cima_cms_restore_revision:{sql:'select * from public.cima_cms_restore_revision($1,$2,$3,$4)',args:['p_kind','p_atlas_id','p_expected_revision_id','p_revision_id']},
};
const respond=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
const server=createServer(async(req,res)=>{
 try{
  const uri=new URL(req.url,url);
  if(!uri.pathname.startsWith('/rest/v1/')){
   if(uri.pathname.startsWith('/auth/'))return respond(res,404,{message:'Auth fixture only; no external auth'});
   const file=path.resolve(root,'.'+uri.pathname);
   if(file!==root && !file.startsWith(root+path.sep))return respond(res,404,{});
   let actual=file;
   try{if((await stat(actual)).isDirectory())actual=path.join(actual,'index.html');const body=await readFile(actual);
     res.writeHead(200,{'content-type':mime[path.extname(actual)]??'application/octet-stream'});return res.end(body);
   }catch{return respond(res,404,{message:'File missing'});}
  }
  if(req.headers.apikey!==publicKey)return respond(res,401,{message:'Fixture API key required'});
  const user=account(req.headers.authorization);
  const name=uri.pathname.split('/').at(-1);
  calls.push({user,name});
  if(name==='profiles')return respond(res,200,[]);
  if(name==='user_saved_places'||name==='user_saved_routes')return respond(res,200,[]);
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const content=Buffer.concat(chunks).toString('utf8');const args=content?JSON.parse(content):{};
  const data=await db.transaction(async(tx)=>{
   await tx.exec(user?'set local role authenticated':'set local role anon');
   await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user??'']);
   if(name==='cima_org_targets') {
    const kind=uri.searchParams.get('kind')?.slice(3);
    const query=uri.searchParams.get('display_name')?.slice(6)??'%';
    return (await tx.query("select kind,atlas_id,slug,display_name,active from public.cima_org_targets where active and kind=$1 and display_name ilike $2 order by display_name,atlas_id limit 30",[kind,query])).rows;
   }
   const rpc=apiPaths[name];
   if(!rpc || req.method!=='POST')throw Object.assign(new Error('Fixture endpoint unavailable'),{code:'42883'});
   const rows=(await tx.query(rpc.sql,rpc.args.map(key=>key==='p_content'?JSON.stringify(args[key]):args[key]))).rows;
   return name==='cima_org_is_admin'?rows[0].allowed:rows;
  });
  return respond(res,200,data);
 }catch(e){return respond(res,e.code==='42501'?403:e.code==='PT409'?409:400,{message:e.message,code:e.code});}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(38007,'127.0.0.1',ok);});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CMS_CHROMIUM||undefined,args:['--no-sandbox','--disable-background-networking']});
 async function pageFor(name){
  const c=await browser.newContext({serviceWorkers:'block'});
  await c.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
  if(name){
   const session={access_token:token(name),refresh_token:'never-refresh-local-fixture',expires_at:Math.floor(Date.now()/1000)+3500,
    user:{id:ids[name],aud:'authenticated',role:'authenticated',email:name+'@example.invalid',email_confirmed_at:'2026-01-01T10:00:00Z',app_metadata:{providers:['email']},user_metadata:{username:name},created_at:'2026-01-01T10:00:00Z'}};
   await c.addInitScript(([k,v])=>localStorage.setItem(k,v),[authKey,JSON.stringify(session)]);
  }
  const p=await c.newPage();
  const result=await p.goto(url+'/amministrazione/?vista=elenco',{waitUntil:'domcontentloaded'});
  assert.equal(result.status(),200);
  assert.match(await result.text(),/name="robots" content="noindex,nofollow"/);
  return {c,p};
 }
 const anonymous=await pageFor(null);await anonymous.p.getByText('Accedi con il tuo account per verificare i permessi.').waitFor();
 assert.equal(await anonymous.p.getByText('Contenuti dell’Atlante').count(),0);
 await anonymous.c.close();
 for(const role of ['normal','manager']){
  const denied=await pageFor(role);
  await denied.p.getByText('Accesso riservato agli amministratori.').waitFor();
  assert.equal(await denied.p.getByText('Contenuti dell’Atlante').count(),0);
  assert(!calls.some(c=>c.user===ids[role]&&(c.name.startsWith('cima_cms_') || c.name==='cima_org_targets')));
  await denied.c.close();
 }
 for(const role of [null,'normal','manager']){
  const headers={apikey:publicKey,'content-type':'application/json',...(role?{authorization:'Bearer '+token(role)}:{})};
  const creds={p_kind:'gym',p_atlas_id:target};
  for(const [name,body] of [['cima_cms_get_entry',creds],['cima_cms_list_revisions',creds],
      ['cima_cms_save_revision',{...creds,p_expected_revision_id:null,p_content:{description:'Unauthorized'}}]]){
   const resp=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(body)});
   assert.equal(resp.status,403,role+' '+name);
  }
 }
 console.log('PASS direct route noindex; anonymous, normal account and assigned manager denied UI and DB RPC');
 const editor=await pageFor('admin');const p=editor.p;
 async function open(pg){
  await pg.getByLabel('Tipo di scheda').selectOption('gym');
  await pg.getByRole('button',{name:'Palestra Smoke'}).click();
  await pg.getByLabel('Descrizione').waitFor();
 }
 await open(p);
 await p.getByLabel('Descrizione').fill('Prima descrizione QA');
 await p.getByRole('button',{name:'Salva nuova revisione'}).click();
 await p.getByText('Revisione salvata nel CMS.',{exact:true}).waitFor();
 const stale=await pageFor('admin');await open(stale.p);
 await p.getByLabel('Descrizione').fill('Seconda descrizione QA');
 await p.getByRole('button',{name:'Salva nuova revisione'}).click();
 await p.getByText('Revisione salvata nel CMS.',{exact:true}).waitFor();
 await stale.p.getByLabel('Descrizione').fill('Testo locale da preservare');
 await stale.p.getByRole('button',{name:'Salva nuova revisione'}).click();
 await stale.p.getByText('La scheda è stata aggiornata da un’altra sessione.',{exact:false}).waitFor();
 assert.equal(await stale.p.getByLabel('Descrizione').inputValue(),'Testo locale da preservare');
 await p.getByRole('button',{name:'Cronologia',exact:true}).click();
 await p.getByRole('button',{name:/Revisione 1/}).click();
 await p.getByRole('region',{name:'Confronto revisioni'}).getByText('Prima descrizione QA').waitFor();
 await p.getByRole('region',{name:'Confronto revisioni'}).getByText('Seconda descrizione QA').waitFor();
 assert(await p.getByRole('button',{name:'Ripristina questa revisione'}).isDisabled());
 await p.getByRole('checkbox').check();
 await p.getByRole('button',{name:'Ripristina questa revisione'}).click();
 await p.getByText('Ripristinata come nuova revisione.',{exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:/Revisione [123] ·/}).count(),3);
 await p.getByRole('button',{name:'Descrizione',exact:true}).click();
 assert.equal(await p.getByLabel('Descrizione').inputValue(),'Prima descrizione QA');
 const history=await db.query("select revision_no,content->>'description' as description,restored_from_id is not null as restored from cima_cms_private.revisions order by revision_no");
 assert.deepEqual(history.rows,[{revision_no:1,description:'Prima descrizione QA',restored:false},
  {revision_no:2,description:'Seconda descrizione QA',restored:false},{revision_no:3,description:'Prima descrizione QA',restored:true}]);
 console.log('PASS admin two versions, preserved stale edit, actual history comparison, explicit restore as third immutable version');
}catch(e){console.error(e);process.exitCode=1;}
finally{await browser?.close();await new Promise(ok=>server.close(ok));await db.close();}
