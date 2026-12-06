/** Disposable PostgreSQL + real Chromium; writes are intercepted and never leave localhost. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
const engine=process.env.BOARD_QA_PGLITE;
assert(engine?.startsWith('/'));
const {PGlite}=await import(pathToFileURL(engine).href);
const db=new PGlite();
const origin='http://127.0.0.1:5496', api='http://fixture.localhost:5412';
const admin='a0000000-0000-4000-8000-000000000001', member='a0000000-0000-4000-8000-000000000002';
const match=[
 {kind:'refuge',id:'osm:way:200336118',path:'/rifugi/rifugio-lagazuoi-osm-w-200336118/',name:'Rifugio Lagazuoi'},
 {kind:'bivouac',id:'osm:way:199054410',path:'/bivacchi/margherita-bedin-osm-w-199054410/',name:'Margherita Bedin'},
];
const as=(actor,sql,params=[])=>db.transaction(async tx=>{
  await tx.exec('set local role '+(actor?'authenticated':'anon'));
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor||'']);
  return (await tx.query(sql,params)).rows;
});
const fake=(id)=>({id,email:'fixture@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',
  created_at:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{}});
let browser;
try {
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable set search_path='' as $f$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    grant usage on schema auth to anon,authenticated;`);
  for(const name of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
    '20261203210700_cima_cms_editorial_v1','20261204152000_cima_cms_description_publication_v1',
    '20261206231500_cima_cms_atlas_shelter_pilot_v1'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  for(const id of [admin,member])await db.query('insert into auth.users values($1,$2,now(),false)',[id,id+'@example.test']);
  await db.query('insert into public.cima_admins values($1)',[admin]);
  const publicQuery='select * from public.cima_cms_shelter_editorial_public($1,$2)';
  const save='select * from public.cima_cms_save_revision($1,$2,$3,$4::jsonb)';
  const publish='select * from public.cima_cms_description_publication_set($1,$2,$3,$4,$5)';
  for(const {kind,id} of match) {
    await assert.rejects(as(member,save,[kind,id,null,JSON.stringify({description:'Denied'})]),e=>e.code==='42501');
    await assert.rejects(as(null,save,[kind,id,null,'{}']),e=>e.code==='42501');
    await assert.rejects(as(admin,save,[kind,id,null,JSON.stringify({website_url:'javascript:alert(1)'})]),e=>e.code==='22023');
    assert.deepEqual(await as(null,publicQuery,[kind,id]),[]);
  }
  await assert.rejects(as(admin,save,['refuge',match[1].id,null,JSON.stringify({description:'Wrong kind'})]),e=>e.code==='22023');
  await assert.rejects(as(admin,save,['refuge','osm:way:999999',null,JSON.stringify({description:'Wrong ID'})]),e=>e.code==='22023');
  const matches={}, denied=[];
  async function context(actor,width) {
    const c=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    if(actor)await c.addInitScript(({token,user})=>localStorage.setItem('sb-fixture-auth-token',JSON.stringify({
      access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,user,
    })),{token:'test-'+actor,user:fake(actor)});
    await c.route('**/*',async r=>{
      const req=r.request(),url=new URL(req.url()), method=req.method();
      if(url.origin===origin)return method==='GET'?r.continue():r.abort();
      if(url.origin!==api)return r.abort();
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'};
      const reply=(status,json)=>r.fulfill({status,headers,json});
      if(method==='OPTIONS')return r.fulfill({status:204,headers});
      const who=req.headers().authorization==='Bearer test-'+actor?actor:null;
      const endpoint=url.pathname.split('/').pop();
      try{
        if(endpoint==='user')return who?reply(200,fake(who)):reply(401,{code:'invalid_token'});
        if(endpoint==='cima_org_is_admin')return reply(200,(await as(who,'select public.cima_org_is_admin() as allowed'))[0].allowed);
        const b=req.postDataJSON()??{}, scope=[b.p_kind,b.p_atlas_id];
        if(endpoint==='cima_cms_shelter_editorial_public')return reply(200,await as(who,publicQuery,scope));
        if(actor===member&&endpoint?.startsWith('cima_cms_'))denied.push(endpoint);
        if(endpoint==='cima_cms_get_entry')return reply(200,await as(who,'select * from public.cima_cms_get_entry($1,$2)',scope));
        if(endpoint==='cima_cms_list_revisions')return reply(200,await as(who,'select * from public.cima_cms_list_revisions($1,$2)',scope));
        if(endpoint==='cima_cms_description_publication_get')return reply(200,await as(who,'select * from public.cima_cms_description_publication_get($1,$2)',scope));
        if(endpoint==='cima_cms_save_revision'){
          matches[scope.join(':')]=(matches[scope.join(':')]||0)+1;
          return reply(200,await as(who,save,[...scope,b.p_expected_revision_id,JSON.stringify(b.p_content)]));
        }
        if(endpoint==='cima_cms_description_publication_set')return reply(200,await as(who,publish,[...scope,b.p_action,b.p_expected_revision_id,b.p_expected_publication_version]));
        return reply(404,{code:'fixture_unused'});
      }catch(e){return reply(e.code==='42501'?403:400,{code:e.code});}
    });
    return c;
  }
  browser=await chromium.launch({executablePath:process.env.BOARD_QA_CHROMIUM||undefined,args:['--no-sandbox']});
  for(const [i,target] of match.entries()){
    const width=i?1440:390, text='Descrizione sintetica per la prova privata '+target.kind, website='https://'+target.kind+'.example.test/';
    const c=await context(admin,width), pg=await c.newPage();pg.setDefaultTimeout(11000);
    await pg.goto(origin+target.path);
    await pg.getByRole('link',{name:'Modifica in amministrazione',exact:true}).click();
    assert.equal(new URL(pg.url()).searchParams.get('scheda'),target.id);
    await pg.getByRole('heading',{name:target.name,level:1,exact:true}).waitFor();
    await pg.getByRole('textbox',{name:'Descrizione',exact:true}).fill(text);
    await pg.getByRole('textbox',{name:'Sito ufficiale',exact:true}).fill(website);
    assert(await pg.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
    await pg.getByRole('button',{name:'Salva bozza',exact:true}).click();
    await pg.getByText('Revisione salvata nel CMS.',{exact:true}).waitFor();
    const [draft]=await as(admin,'select * from public.cima_cms_get_entry($1,$2)',[target.kind,target.id]);
    assert.deepEqual(await as(null,publicQuery,[target.kind,target.id]),[]);
    await assert.rejects(as(member,publish,[target.kind,target.id,'publish',draft.revision_id,0]),e=>e.code==='42501');
    await pg.getByRole('button',{name:'Pubblica',exact:true}).click();
    await pg.getByRole('button',{name:'Conferma pubblicazione',exact:true}).click();
    await pg.getByText('Contenuto pubblicato.',{exact:true}).waitFor();
    assert.deepEqual(await as(null,publicQuery,[target.kind,target.id]),[{description:text,website_url:website}]);
    const v=await context(null,width), visitor=await v.newPage();
    await visitor.goto(origin+target.path);
    await visitor.getByText(text,{exact:true}).waitFor();
    assert.equal(await visitor.getByRole('link',{name:'Sito ufficiale',exact:true}).getAttribute('href'),website);
    assert.equal(await visitor.getByRole('link',{name:'Modifica in amministrazione'}).count(),0);
    await pg.getByRole('button',{name:'Cronologia',exact:true}).click();
    await pg.getByRole('button',{name:/Revisione 1/}).waitFor();
    await assert.rejects(as(admin,publish,[target.kind,target.id,'withdraw',draft.revision_id,0]),e=>e.code==='PT409');
    await pg.getByRole('button',{name:'Contenuto',exact:true}).click();
    await pg.getByRole('button',{name:'Ritira',exact:true}).click();
    await pg.getByRole('button',{name:'Conferma ritiro',exact:true}).click();
    await pg.getByText('Contenuto ritirato. La scheda torna ai dati dell’Atlante.',{exact:true}).waitFor();
    assert.deepEqual(await as(null,publicQuery,[target.kind,target.id]),[]);
    await visitor.reload();
    await visitor.getByRole('heading',{name:target.name,level:1,exact:true}).waitFor();
    assert.equal(await visitor.getByText(text,{exact:true}).count(),0);
    assert.equal(matches[[target.kind,target.id].join(':')],1);
    await c.close();await v.close();
    console.log('PASS '+target.kind+' '+width+'px: public → stable ID → private draft → publish+public fields → history → withdraw.');
  }
  const rejected=await context(member,390), pg=await rejected.newPage();
  await pg.goto(origin+'/amministrazione/?'+new URLSearchParams({tipo:match[0].kind,scheda:match[0].id}));
  await pg.getByText('Accesso riservato agli amministratori.').waitFor();
  assert.deepEqual(denied,[]);
  console.log('PASS ordinary account denied before CMS data; anon/RLS/write/stale and identity checks.');
}finally{await browser?.close();await db.close();}
