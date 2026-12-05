import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

const fixture = process.env.BOARD_QA_PGLITE;
assert(fixture?.startsWith('/'));
const {PGlite}=await import(pathToFileURL(fixture).href);
const db=new PGlite(),q=async(s,b)=>(await db.query(s,b)).rows;
const user=randomUUID(), outsider=randomUUID(), gym='it-gym-0135', kind='gym';
const body=(text,marks)=>({version:1,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text,...(marks?{marks}:{})}]}]}});
const initial=body('Notizia: 1 < 2 (testo letterale)',[{type:'bold'},{type:'link',attrs:{href:'https://example.test/notizia'}}]);
const future=body('Nuova bozza, non ancora pubblica');
const valid=(extra={})=>({post_type:'news',title:'Notizia sintetica',body:'Mirror ignorato dal server',...extra});
const encode=JSON.stringify;
const editor=randomUUID();
let scope;
const request=(as,sql,args)=>db.transaction(async t=>{
  await t.exec('set local role '+(as?'authenticated':'anon'));
  await t.query("select set_config('request.jwt.claim.sub',$1,true)",[as??'']);
  return (await t.query(sql,args)).rows[0].result;
});
const save=(maker,as=user,id=randomUUID())=>request(as,'select public.cima_org_save_board_draft($1,$2,$3,$4,$5::jsonb,$6::jsonb) as result',[...scope,id,encode(maker),'[]']);
const get=(id,as=user)=>request(as,'select public.cima_org_get_board_draft($1,$2,$3,$4) as result',[...scope,id]);
const update=(id,revision,post,attempt=randomUUID())=>request(user,'select public.cima_org_update_board_draft($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) as result',[...scope,id,revision,attempt,encode(post),'[]',true]);
const publish=(id,revision,previous,generation,action='publish')=>request(user,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',[...scope,id,revision,previous,generation,action]);
const feed=()=>request(null,'select public.cima_org_read_published_board($1,$2) as result',[kind,gym]);
try {
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable set search_path='' as $f$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    grant usage on schema auth to anon,authenticated;`);
  for(const name of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1',
    '20261203210700_cima_cms_editorial_v1','20261204133000_cima_gym_gallery_presentation_v1',
    '20261204154000_cima_org_description_proposals_v1','20261204172000_cima_org_private_board_v1',
    '20261204174500_cima_org_private_board_revisions_v1','20261204181000_cima_org_board_publication_v1'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  for(const a of [user,outsider,editor])await q('insert into auth.users values($1,$2,now(),false)',[a,a+'@example.test']);
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$3)',[kind,gym,'boulder-center-corvara']);
  const assignment=(await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,'manager') returning id",[kind,gym,user]))[0].id;
  scope=[kind,gym,assignment];
  await db.exec(await readFile('supabase/operations/org_board_private_open.sql','utf8'));
  await db.exec(await readFile('supabase/operations/org_board_public_open.sql','utf8'));
  const coursePath='supabase/migrations/20261205031000_cima_org_board_direct_publish_v1.sql';
  const prerequisite=process.env.BOARD_QA_NEWS_BODY_SQL;
  assert(prerequisite?.startsWith('/'));
  await db.exec(await readFile(coursePath,'utf8'));
  await db.exec(await readFile('supabase/operations/org_board_direct_open.sql','utf8'));
  await db.exec(await readFile(prerequisite,'utf8'));
  await db.exec(await readFile('supabase/migrations/20261205142000_cima_org_publish_news_direct.sql','utf8'));
  const editorAssignment=(await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,'editor') returning id",[kind,gym,editor]))[0].id;
  const fn='public.cima_org_publish_news_direct(text,text,uuid,uuid,jsonb)';
  const rpc=(post,as=user,id=randomUUID(),assignmentId=assignment)=>request(as,
    'select public.cima_org_publish_news_direct($1,$2,$3,$4,$5::jsonb) as result',[kind,gym,assignmentId,id,encode(post)]);
  const count=async()=> (await q('select count(*)::int as n from cima_cms_private.org_board_posts'))[0].n;
  const post=valid({body_v1:initial}),attempt=randomUUID();
  await assert.rejects(rpc(post),e=>e.code==='42501');
  assert.equal(await count(),0);
  await db.exec('grant execute on function '+fn+' to authenticated');
  await assert.rejects(rpc(post,null),e=>e.code==='42501');
  await assert.rejects(rpc(post,outsider),e=>e.code==='42501');
  await assert.rejects(rpc(post,editor,randomUUID(),editorAssignment),e=>e.code==='42501');
  await assert.rejects(rpc(valid()),e=>e.code==='22023');
  await assert.rejects(rpc({...post,post_type:'course'}),e=>e.code==='22023');
  await assert.rejects(request(user,
    'select public.cima_org_publish_board_direct($1,$2,$3,null,null,null,0,$4,$5::jsonb,$6::jsonb) as result',
    [...scope,randomUUID(),encode(post),'[]']),e=>e.code==='22023');
  assert.equal(await count(),0);
  const created=await rpc(post,user,attempt);
  assert.deepEqual(await rpc(post,user,attempt),created);
  await assert.rejects(rpc(valid({body_v1:future}),user,attempt),e=>e.code==='PT409');
  assert.equal(await count(),1);
  assert.equal((await feed()).length,1);
  assert.deepEqual((await feed())[0].body_v1,initial);
  await db.exec('revoke execute on function '+fn+' from authenticated');
  await assert.rejects(rpc(valid({body_v1:future})),e=>e.code==='42501');
  assert.deepEqual((await feed())[0].body_v1,initial);
  console.log('PASS new rich News, Course unchanged, retry, ACL, atomic editor denial, public formatting and independent stop');
}finally{await db.close();}
