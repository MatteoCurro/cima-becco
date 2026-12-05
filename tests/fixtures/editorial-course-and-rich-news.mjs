/** Browser + existing routes with intercepted Auth/REST and a real isolated PostgreSQL engine. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';

const native=process.env.QA_COURSE_BROWSER==='true';
const secret=process.env.QA_JWT_SECRET;
if(native)assert.match(secret??'',/^[a-f0-9]{64}$/);
const nativeOrigin='http://127.0.0.1:4306';
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function credentials(id){
  if(!native)return 'test-'+id;
  const claims={role:'authenticated',sub:id,exp:Math.floor(Date.now()/1000)+600};
  const unsigned=b64({alg:'HS256',typ:'JWT'})+'.'+b64(claims);
  return unsigned+'.'+createHmac('sha256',secret).update(unsigned).digest('base64url');
}


const engine=process.env.BOARD_QA_PGLITE;
if(!native)assert(engine?.startsWith('/'));
const pg=native?null:await import(pathToFileURL(engine).href);
const db=pg?new pg.PGlite():null,q=async(sql,args)=>(await db.query(sql,args)).rows;
const origin='http://127.0.0.1:5497', api='http://fixture.localhost:5412';
const atlas='it-gym-0135', slug='boulder-center-corvara', path='/palestre/'+slug+'/';
const venue='Palestra test', courseTitle='Corso di arrampicata prova';
const manager='00000000-0000-4000-8000-0000000000a1', editor='00000000-0000-4000-8000-0000000000b2';
const authUser=id=>({id,email:'fake@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}});
const runAs=(id,sql,args)=>db.transaction(async tx=>{
  await tx.exec('set local role '+(id?'authenticated':'anon'));
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id??'']);
  return (await tx.query(sql,args)).rows;
});
const rpc=(id,sql,args)=>runAs(id,'select '+sql+' as result',args).then(rows=>rows[0].result);
const migrations=['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
  '20261203210700_cima_cms_editorial_v1','20261204133000_cima_gym_gallery_presentation_v1',
  '20261204154000_cima_org_description_proposals_v1','20261204172000_cima_org_private_board_v1',
  '20261204174500_cima_org_private_board_revisions_v1','20261204181000_cima_org_board_publication_v1',
  '20261205031000_cima_org_board_direct_publish_v1'];
const submissions=[];
const richOff=process.env.QA_RICH_NEWS_OFF==='true';
assert(!(native&&richOff),'The flag-off run seeds only its own isolated database');
const seededTitle='Notizia già formattata prima dello spegnimento';
const seededBody='La formattazione pubblicata rimane leggibile';
let lost=false,browser;
async function context(user,width){
  const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const bearer=user?credentials(user):null;
  if(user)await c.addInitScript(({token,profile})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
    access_token:token,refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user:profile,
  })),{token:bearer,profile:authUser(user)});
  await c.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()), method=req.method();
    if(url.origin===origin)return method==='GET'?r.continue():r.abort();
    if(url.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
    const reply=(status,json)=>r.fulfill({status,headers,json});
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const id=bearer&&req.headers().authorization==='Bearer '+bearer?user:null;
    const name=url.pathname.split('/').pop();
    try{
      if(name==='user')return id?reply(200,authUser(id)):reply(401,{code:'invalid_token'});
      if(native&&url.pathname.startsWith('/rest/v1/')){
        const h={};
        for(const key of ['accept','content-type','accept-profile','content-profile','prefer']){
          if(req.headers()[key])h[key]=req.headers()[key];
        }
        if(id)h.authorization='Bearer '+bearer;
        const body=method==='GET'||method==='HEAD'?undefined:req.postData();
        const response=await fetch(nativeOrigin+url.pathname.slice(8)+url.search,{method,headers:h,body,
          redirect:'error',signal:AbortSignal.timeout(10000)});
        if(name==='cima_org_publish_board_direct'){
          submissions.push(req.postDataJSON());
          if(!lost&&response.ok){lost=true;return reply(503,{code:'synthetic_response_lost'});}
        }
        if(name==='cima_org_publish_news_direct')submissions.push(req.postDataJSON());
        const content=await response.text();
        return r.fulfill({status:response.status,headers:{...headers,'content-type':response.headers.get('content-type')??'application/json'},body:content});
      }
      if(name==='cima_org_targets'&&method==='GET')return reply(200,await runAs(id,
        'select kind,atlas_id,slug,display_name,active from public.cima_org_targets where kind=$1 and atlas_id=$2',
        [url.searchParams.get('kind')?.slice(3),url.searchParams.get('atlas_id')?.slice(3)]));
      if(name==='cima_org_assignments'&&method==='GET')return id?reply(200,await runAs(id,
        "select id,role from public.cima_org_assignments where kind=$1 and atlas_id=$2 and user_id=$3 and role in ('manager','editor') and revoked_at is null and valid_from<=now() and (valid_until is null or valid_until>now())",
        [url.searchParams.get('kind')?.slice(3),url.searchParams.get('atlas_id')?.slice(3),url.searchParams.get('user_id')?.slice(3)])):reply(403,{code:'42501'});
      if(method==='GET')return reply(200,[]);
      const b=req.postDataJSON()??{}, scope=[b.p_kind,b.p_atlas_id];
      if(name==='cima_org_own_description_proposal')return reply(200,await runAs(id,'select * from public.cima_org_own_description_proposal($1,$2)',scope));
      if(name==='cima_org_board_draft_assignment')return reply(200,await rpc(id,'public.cima_org_board_draft_assignment($1,$2)',scope));
      if(name==='cima_org_list_board_drafts')return reply(200,await rpc(id,'public.cima_org_list_board_drafts($1,$2,$3,$4)',
        [...scope,b.p_expected_assignment,b.p_before_id]));
      if(name==='cima_org_get_board_draft')return reply(200,await rpc(id,'public.cima_org_get_board_draft($1,$2,$3,$4)',
        [...scope,b.p_expected_assignment,b.p_draft_id]));
      if(name==='cima_org_read_published_board')return reply(200,await rpc(null,'public.cima_org_read_published_board($1,$2)',scope));
      if(name==='cima_org_publish_news_direct'){
        submissions.push(b);
        return reply(200,await rpc(id,'public.cima_org_publish_news_direct($1,$2,$3,$4,$5::jsonb)',
          [...scope,b.p_expected_assignment,b.p_attempt_id,JSON.stringify(b.p_post)]));
      }
      if(name==='cima_org_publish_board_direct'){
        submissions.push(b);
        const receipt=await rpc(id,'public.cima_org_publish_board_direct($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)',
          [...scope,b.p_expected_assignment,b.p_draft_id,b.p_expected_revision,b.p_expected_published_revision,
            b.p_expected_publication_generation,b.p_attempt_id,JSON.stringify(b.p_post),JSON.stringify(b.p_sessions)]);
        if(!lost){lost=true;return reply(503,{code:'synthetic_response_lost'});}
        return reply(200,receipt);
      }
      return reply(404,{code:'fixture_other_module'});
    }catch(error){return reply(error.code==='42501'?403:error.code==='PT409'?409:400,{code:error.code});}
  });
  return c;
}
try{
  if(!native){
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable set search_path='' as $f$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    grant usage on schema auth to anon,authenticated;`);
  for(const name of migrations)await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  const prerequisite=process.env.BOARD_QA_NEWS_BODY_SQL||'supabase/migrations/20261205141500_cima_org_board_news_body_v1.sql';
  await db.exec(await readFile(prerequisite,'utf8'));
  await db.exec(await readFile('supabase/migrations/20261205142000_cima_org_publish_news_direct.sql','utf8'));
  await db.exec('grant execute on function public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb) to authenticated');
  for(const id of [manager,editor])await q('insert into auth.users values($1,$2,now(),false)',[id,id+'@example.test']);
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$4)',['gym',atlas,slug,venue]);
  for(const [id,role] of [[manager,'manager'],[editor,'editor']])await q(
    'insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,$4)',['gym',atlas,id,role]);
  for(const action of ['private_open','public_open','direct_open'])await db.exec(await readFile('supabase/operations/org_board_'+action+'.sql','utf8'));
  }
  if(richOff){
    const assigned=(await q('select id from public.cima_org_assignments where user_id=$1',[manager]))[0].id;
    const body_v1={version:1,body:{type:'doc',content:[{type:'paragraph',content:[
      {type:'text',text:seededBody,marks:[{type:'bold'}]}
    ]}]}};
    const post={post_type:'news',title:seededTitle,body:seededBody,body_v1};
    await rpc(manager,'public.cima_org_publish_news_direct($1,$2,$3,$4,$5::jsonb)',
      ['gym',atlas,assigned,'00000000-0000-4000-8000-0000000000c3',JSON.stringify(post)]);
  }
  browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
  const c=await context(manager,390), page=await c.newPage();
  const richEditorRequests=[];
  page.on('request',req=>{if(req.url().includes('OrganizationNewsBodyEditor'))richEditorRequests.push(req.url());});
  await page.goto(origin+path);
  await page.getByRole('link',{name:'Gestisci scheda',exact:true}).click();
  assert.match(page.url(),/\/gestione\/\?tipo=gym&scheda=it-gym-0135$/);
  await page.getByRole('heading',{name:venue,exact:true}).waitFor();
  await page.getByRole('button',{name:'Notizie e corsi',exact:true}).click();
  await page.getByRole('button',{name:'Nuovo corso',exact:true}).click();
  await page.getByLabel('Titolo',{exact:true}).fill(courseTitle);
  await page.getByLabel('Descrizione del corso').fill('Corso base con istruttore.');
  await page.getByLabel('Tipo di corso').selectOption('indoor');
  assert.equal(await page.getByLabel('Dove si svolge').inputValue(),venue);
  const local=(days,hour)=>new Date(Date.now()+days*86400000).toISOString().slice(0,10)+'T'+hour;
  await page.getByLabel('Inizio',{exact:true}).fill(local(14,'18:00'));
  await page.getByLabel('Fine',{exact:true}).fill(local(14,'20:00'));
  assert.equal(await page.getByText('Salva e segna pronta').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
  await page.getByRole('button',{name:'Pubblica',exact:true}).click();
  await page.getByRole('button',{name:'Riprova la pubblicazione'}).click();
  await page.getByText('Corso pubblicato sulla scheda.',{exact:false}).waitFor();
  assert.equal(submissions.length,2);
  assert.deepEqual(submissions[0],submissions[1]);
  await page.getByRole('status').getByRole('link',{name:'Visualizza scheda'}).click();
  assert.equal(new URL(page.url()).pathname,path);
  await page.getByRole('heading',{name:courseTitle,exact:true}).waitFor();
  await page.getByRole('link',{name:'Gestisci scheda',exact:true}).click();
  await page.getByRole('button',{name:'Notizie e corsi',exact:true}).click();
  if(richOff){
    await page.getByRole('button',{name:'Apri '+seededTitle,exact:true}).click();
    await page.getByText('Questa notizia contiene formattazione.').waitFor();
    assert.equal(await page.getByRole('button',{name:'Salva modifiche',exact:true}).isEnabled(),false);
    assert.equal(await page.getByRole('textbox',{name:'Testo della notizia'}).count(),0);
    await page.getByRole('button',{name:'Annulla',exact:true}).click();
    await page.getByRole('button',{name:'Nuova notizia',exact:true}).click();
    await page.getByLabel('Testo della bozza',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Pubblica',exact:true}).count(),0);
    assert.deepEqual(richEditorRequests,[]);
    const visitor=await (await context(null,1440)).newPage();
    await visitor.goto(origin+path);
    await visitor.getByRole('heading',{name:seededTitle,exact:true}).waitFor();
    await visitor.locator('strong').getByText(seededBody,{exact:true}).waitFor();
    await visitor.getByRole('heading',{name:courseTitle,exact:true}).waitFor();
    assert.equal(submissions.length,2,'Only the course and its identical retry crossed the browser API');
    console.log('PASS flags off: no rich editor load or direct news action, existing formatted news remains public, new course still works');
  }else{
  await page.getByRole('button',{name:'Nuova notizia',exact:true}).click();
  const newsTitle='Chiusura serale di prova';
  const newsBody='Orario speciale in bacheca';
  await page.getByLabel('Titolo',{exact:true}).fill(newsTitle);
  const editorBox=page.getByRole('textbox',{name:'Testo della notizia'});
  await editorBox.fill(newsBody);
  await editorBox.press('Control+a');
  await page.getByRole('button',{name:'Grassetto',exact:true}).click();
  const preview=page.locator('.cb-news-preview');
  assert.equal(await preview.locator('strong').isVisible(),false);
  await preview.getByText('Anteprima del testo',{exact:true}).click();
  await preview.locator('strong').getByText(newsBody,{exact:true}).waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
  await page.getByRole('button',{name:'Pubblica',exact:true}).click();
  await page.getByText('Notizia pubblicata sulla scheda.',{exact:false}).waitFor();
  assert.equal(submissions.length,3);
  assert.equal(submissions[2].p_post.post_type,'news');
  assert.equal(submissions[2].p_post.body_v1.version,1);
  assert(!('p_sessions' in submissions[2])&&!('p_draft_id' in submissions[2]));
  await page.getByRole('status').getByRole('link',{name:'Visualizza scheda'}).click();
  const visitor=await (await context(null,1440)).newPage();
  await visitor.goto(origin+path);
  await visitor.getByRole('heading',{name:courseTitle,exact:true}).waitFor();
  await visitor.getByRole('heading',{name:newsTitle,exact:true}).waitFor();
  await visitor.locator('strong').getByText(newsBody,{exact:true}).waitFor();
  assert.equal(await visitor.getByRole('link',{name:'Gestisci scheda',exact:true}).count(),0);
  const redattore=await (await context(editor,1440)).newPage();
  await redattore.goto(origin+'/gestione/?tipo=gym&scheda='+atlas);
  await redattore.getByRole('button',{name:'Nuova bozza',exact:true}).waitFor();
  assert.equal(await redattore.getByRole('button',{name:'Pubblica',exact:true}).count(),0);
  assert.equal(await redattore.getByRole('button',{name:'Nuovo corso',exact:true}).count(),0);
  assert.equal(await visitor.getByRole('heading',{name:courseTitle,exact:true}).count(),1);
  if(!native)assert.equal((await q('select count(*)::int as count from cima_cms_private.org_board_publications'))[0].count,2);
  if(native)console.log('PASS: existing Vite workspace used actual PostgREST HTTP with only GoTrue and a lost response simulated');
  console.log('PASS: public dossier → real workspace 390px → direct course and formatted news publish → public and anonymous dossier; editor cannot publish');
  }
}finally{
  await browser?.close();
  await db?.close();
}
