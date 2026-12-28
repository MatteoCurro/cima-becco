/** Real local GoTrue, PostgREST and Chromium; no remote endpoint, no mocks.
 * Based on organization-panel-native.mjs. Only the seed step sees service role.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFile,stat,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium,webkit} from 'playwright';
const api='http://127.0.0.1:54321',site='http://127.0.0.1:38007';
const fixture=process.env.CMS_FIXTURE_FILE,anon=process.env.CMS_LOCAL_ANON_KEY;
const service=process.env.CMS_LOCAL_SERVICE_KEY,seed=process.argv.includes('--seed');
assert(fixture&&path.isAbsolute(fixture));assert(anon);
const catalog=JSON.parse(await readFile('dist/data/atlas/editorial-catalog-v1.json','utf8'));
const rows=catalog.rows.filter(r=>!r.archive&&r.identity);
const summit=rows.find(r=>r.identity.kind==='summit');
assert(summit,'No real summit dossier');
const required=[
 {path:'/palestre/king-rock-verona/',category:'gym'},
 {path:'/sezioni-cai/cai-cuneo/',category:'cai'},
 {path:'/rifugi/rifugio-lagazuoi-osm-w-200336118/',category:'refuge'},
 {path:'/bivacchi/margherita-bedin-osm-w-199054410/',category:'bivouac'},
 {path:summit.path,category:'summit'}
].map(({path,category})=>{const row=rows.find(r=>r.path===path&&r.category===category);assert(row,'Missing canonical target '+path);return row;});
const roles=['admin','normal','manager','unverified'];
if(seed){
 assert(service,'Seed requires local service key');
 const accounts={};
 for(const role of roles){
  const email=role+'-cms@example.test',password=randomBytes(24).toString('base64url');
  const res=await fetch(api+'/auth/v1/admin/users',{method:'POST',
   headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},
   body:JSON.stringify({email,password,email_confirm:role!=='unverified',user_metadata:{username:role+'-cms'}})});
  assert([200,201].includes(res.status),'Local GoTrue seed failed: '+role+' '+res.status);
  const {id}=await res.json();assert.match(id,/^[a-f0-9-]{36}$/);
  accounts[role]={id,email,password};
 }
 const names=execFileSync('docker',['ps','--filter','name=supabase_db_','--format','{{.Names}}'],{encoding:'utf8'}).trim().split('\n');
 assert.equal(names.length,1);assert.match(names[0],/^supabase_db_/);
 execFileSync('docker',['exec','-i',names[0],'psql','-U','postgres','-X','-v','ON_ERROR_STOP=1'],{input:
   "insert into public.cima_admins(user_id) values ('"+accounts.admin.id+"');\n"+
   "insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ('gym','it-gym-0001','"+accounts.manager.id+"','manager');\n"});
 await writeFile(fixture,JSON.stringify(accounts),{mode:0o600});
 console.log('PASS four isolated Auth roles seeded; real canonical paths verified');
 process.exit(0);
}
assert(!service,'Service role forbidden in browser test');
const accounts=JSON.parse(await readFile(fixture,'utf8'));
const rpc=async(name,token,body)=>{
 const response=await fetch(api+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:anon,authorization:'Bearer '+(token??anon),'content-type':'application/json'},body:JSON.stringify(body)});
 let data;try{data=await response.json();}catch{data=null;}
 return {status:response.status,data};
};
const root=path.resolve('dist');
const server=createServer(async(req,res)=>{
 try{
  const uri=new URL(req.url,site),file=path.resolve(root,'.'+uri.pathname);
  if(file!==root&&!file.startsWith(root+path.sep))throw Error('Not found');
  const actual=(await stat(file)).isDirectory()?path.join(file,'index.html'):file;
  const content=await readFile(actual);
  const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'}[path.extname(actual)]??'application/octet-stream';
  res.writeHead(200,{'content-type':type});res.end(content);
 }catch{res.writeHead(404);res.end('Not found');}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(38007,'127.0.0.1',ok);});
const screenshots=process.env.CMS_SCREENSHOTS;
let browser;
async function context(width){
 const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 await c.route('**/*',r=>[site,api].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
 return c;
}
async function login(role,width){
 const c=await context(width),p=await c.newPage();p.setDefaultTimeout(30000);
 const response=await p.goto(site+'/amministrazione/',{waitUntil:'domcontentloaded'});
 assert.equal(response.status(),200);
 assert.match(await response.text(),/name="robots" content="noindex,nofollow"/);
 await p.getByText('Accedi con il tuo account per verificare i permessi.').waitFor();
 if(!role)return {c,p};
 await p.locator('button.btn-accent').getByText('Accedi',{exact:true}).click();
 const dialog=p.getByRole('dialog');
 await dialog.getByLabel('Indirizzo email').fill(accounts[role].email);
 await dialog.getByLabel('Password',{exact:true}).fill(accounts[role].password);
 const waiting=p.waitForResponse(r=>r.url().startsWith(api+'/auth/v1/token')&&r.request().method()==='POST');
 await dialog.getByRole('button',{name:'Accedi',exact:true}).click();
 const result=await waiting;
 if(role==='unverified'){assert(!result.ok());return {c,p};}
 assert.equal(result.status(),200,'Local sign in failed: '+role);
 const {access_token:token}=await result.json();
 // Wait for the session and permission gate to settle before navigating away.
 if(role==='admin')await p.locator('.cb-admin-console').waitFor();
 return {c,p,token};
}
function scope(row){return {p_kind:row.identity.kind,p_atlas_id:row.identity.id};}
async function assertPrivate(row,token){
 const result=await rpc('cima_cms_get_entry',token,scope(row));
 assert([401,403].includes(result.status),'Unauthorized draft read '+row.path+' '+result.status);
 const write=await rpc('cima_cms_save_revision',token,{...scope(row),p_expected_revision_id:null,p_content:{description:'Unauthorized'}});
 assert([401,403].includes(write.status),'Unauthorized write '+row.path+' '+write.status);
}
async function openFromCatalog(p,row){
 const search=new URLSearchParams({categoria:row.category,q:row.name});
 await p.goto(site+'/amministrazione/?'+search,{waitUntil:'domcontentloaded'});
 const region=p.getByRole('region',{name:/Catalogo /});
 // filter.has is evaluated RELATIVE to each li. Do not include an ancestor
 // region in the inner locator, which can never exist inside a row.
 const item=region.locator('li').filter({has:p.locator('a[href="'+row.path+'"]')});
 try{
  await region.waitFor();
  await item.waitFor();
  const edit=item.getByRole('link',{name:'Modifica',exact:true});
  await edit.waitFor();
  const href=await edit.getAttribute('href');
  assert(href,'Edit link missing');
  const q=new URL(href,site).searchParams;
  assert.equal(q.get('scheda')??q.get('id'),row.identity.id,'Wrong edit identity');
  assert.equal(q.get('tipo')??q.get('entita'),row.identity.kind,'Wrong edit kind');
  await edit.click();
  const heading=p.locator('.cb-admin-console__heading h1');
  await heading.waitFor();
  await p.getByRole('textbox',{name:'Descrizione',exact:true}).waitFor();
  // Some source labels differ in capitalization from the editorial registry.
  assert.equal((await heading.innerText()).trim().toLocaleLowerCase('it-IT'),row.name.trim().toLocaleLowerCase('it-IT'),'Wrong dossier title');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'CMS horizontal overflow');
 }catch(error){
  if(screenshots)await p.screenshot({path:screenshots+'/'+row.identity.kind+'-catalog-failure.png'}).catch(()=>{});
  console.error('CMS catalog failure',JSON.stringify({kind:row.identity.kind,id:row.identity.id,path:row.path,region:await region.count(),rows:await item.count(),editLinks:await item.getByRole('link',{name:'Modifica',exact:true}).count(),alerts:await p.getByRole('alert').allTextContents(),rowText:await item.allTextContents()}));
  throw error;
 }
}
async function publicRow(row){
 const kind=row.identity.kind;
 const name=kind==='gym'||kind==='cai'?'cima_cms_description_public':kind==='refuge'||kind==='bivouac'?'cima_cms_shelter_editorial_public':'cima_cms_atlas_published_note';
 const result=await rpc(name,null,name==='cima_cms_atlas_published_note'?{p_path:row.path}:scope(row));
 assert.equal(result.status,200,name+' '+JSON.stringify(result.data));
 return result.data;
}
async function save(p,text,bold=false){
 const editor=p.getByRole('textbox',{name:'Descrizione',exact:true});
 await editor.fill(text);
 if(bold){
  await editor.press('Control+a');
  await p.getByRole('button',{name:'Grassetto',exact:true}).click();
  assert.equal(await editor.locator('strong').innerText(),text,'WYSIWYG did not apply bold');
 }
 await p.getByRole('button',{name:/^Salva (bozza|nuova revisione)$/}).click();
 await p.getByText('Revisione salvata nel CMS.',{exact:true}).waitFor();
}
async function publish(p,action){
 const button=action==='publish'?'Pubblica':'Ritira';
 await p.getByRole('button',{name:button,exact:true}).click();
 await p.getByRole('button',{name:action==='publish'?'Conferma pubblicazione':'Conferma ritiro',exact:true}).click();
 await p.getByRole('status').filter({hasText:action==='publish'?/pubblicat[oa]\./:/ritirat[oa]\./}).waitFor();
}
async function visitorShows(row,text,visible,width){
 const c=await context(width),p=await c.newPage();p.setDefaultTimeout(30000);
 const name=row.identity.kind==='gym'||row.identity.kind==='cai'?'cima_cms_description_public':row.identity.kind==='refuge'||row.identity.kind==='bivouac'?'cima_cms_shelter_editorial_public':'cima_cms_atlas_published_note';
 const waiting=p.waitForResponse(r=>r.url().includes('/rest/v1/rpc/'+name));
 await p.goto(site+row.path,{waitUntil:'domcontentloaded'});
 const response=await waiting;assert.equal(response.status(),200);
 const match=p.getByText(text,{exact:true});
 if(visible){
  await match.first().waitFor();
  // Assert actual formatting, not only the fallback plain projection.
  await p.locator('.cb-news-rich-body strong').filter({hasText:text}).first().waitFor();
 }
 else{const data=await response.json();assert(!data.some(r=>r.description===text));assert.equal(await match.count(),0);}
 if(visible&&screenshots)await p.screenshot({path:screenshots+'/'+row.identity.kind+'-public-'+width+'.png'});
 await c.close();
}
try{
 browser=await chromium.launch();
 const guest=await login(null,390);await assertPrivate(summit,null);await guest.c.close();
 for(const role of ['normal','manager','unverified']){
  const account=await login(role,390);
  if(role!=='unverified'){
   await account.p.getByText('Accesso riservato agli amministratori.').waitFor();
   await assertPrivate(summit,account.token);
   await assertPrivate(required[0],account.token);
  }
  await account.c.close();
 }
 console.log('PASS actual Auth: guest, member, assigned manager and unconfirmed login; direct RPC denied');
 for(const [index,row] of required.entries()){
  const width=index%2?390:1440;
  const {c,p,token}=await login('admin',width);
  console.log('START catalog/editor '+row.identity.kind+' '+row.path);
  await openFromCatalog(p,row);
  console.log('PASS catalog identity and editor '+row.identity.kind);
  const text='Nota QA privata '+row.identity.kind;
  assert.deepEqual(await publicRow(row),[]);
  await save(p,text,true);
  const draft=await rpc('cima_cms_get_entry',token,scope(row));
  assert.equal(draft.status,200);assert.equal(draft.data[0].content.description,text);
  assert.match(JSON.stringify(draft.data[0].content.description_v1),/"bold"/);
  assert.deepEqual(await publicRow(row),[]);
  await publish(p,'publish');
  const published=await publicRow(row);assert.equal(published[0]?.description,text);
  if(screenshots)await p.screenshot({path:screenshots+'/'+row.identity.kind+'-editor-'+width+'.png'});
  await visitorShows(row,text,true,width);
  console.log('PASS private draft and rich public rendering '+row.identity.kind);
  if(row.identity.kind==='summit'){
   const oldRevision=draft.data[0].revision_id;
   await save(p,'Seconda bozza QA');
   assert.equal((await publicRow(row))[0]?.description,text);
   const stale=await rpc('cima_cms_save_revision',token,{...scope(row),p_expected_revision_id:oldRevision,p_content:{description:'Stale'}});
   assert.equal(stale.status,409);
   await p.getByRole('button',{name:'Cronologia',exact:true}).click();
   await p.getByRole('button',{name:/^Revisione 1 ·/}).click();
   await p.getByRole('region',{name:'Confronto revisioni'}).getByRole('checkbox').check();
   await p.getByRole('button',{name:'Ripristina questa revisione'}).click();
   await p.getByText('Ripristinata come nuova revisione.',{exact:true}).waitFor();
   await p.getByRole('button',{name:'Contenuto',exact:true}).click();
   const history=await rpc('cima_cms_list_revisions',token,scope(row));
   assert.equal(history.data.length,3);
  }
  await publish(p,'withdraw');assert.deepEqual(await publicRow(row),[]);
  await visitorShows(row,text,false,width);
  await p.getByRole('button',{name:'Torna all’elenco',exact:true}).click();
  await p.getByRole('region',{name:/Catalogo /}).waitFor();
  await c.close();
  console.log('PASS '+row.identity.kind+': '+width+'px, catalog > WYSIWYG > private draft > publish > public dossier > withdraw > catalog');
 }
 await browser.close();browser=await webkit.launch();
 const mobile=await login('admin',390);
 await openFromCatalog(mobile.p,summit);
 await mobile.p.getByRole('textbox',{name:'Descrizione',exact:true}).waitFor();
 if(screenshots)await mobile.p.screenshot({path:screenshots+'/webkit-editor-390.png'});
 await mobile.c.close();
 console.log('PASS WebKit: authenticated mobile editor with real local API');
}finally{await browser?.close();await new Promise(ok=>server.close(ok));}
