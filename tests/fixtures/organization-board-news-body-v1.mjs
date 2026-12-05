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
const legacy={post_type:'news',title:'Prima',body:'Testo legacy intatto'};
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
const directRoot=process.env.BOARD_QA_DIRECT_ROOT;
const directOrder=process.env.BOARD_QA_DIRECT_ORDER;
if(directRoot)assert(directRoot.startsWith('/')&&['first','last'].includes(directOrder));
const directMigration=()=>readFile(directRoot+'/supabase/migrations/20261205031000_cima_org_board_direct_publish_v1.sql','utf8');
const directOperation=action=>readFile(directRoot+'/supabase/operations/org_board_direct_'+action+'.sql','utf8');
const direct=(maker,sessions,attempt=randomUUID(),as=user)=>request(as,
  'select public.cima_org_publish_board_direct($1,$2,$3,null,null,null,0,$4,$5::jsonb,$6::jsonb) as result',
  [...scope,attempt,encode(maker),encode(sessions)]);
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
  for(const a of [user,outsider])await q('insert into auth.users values($1,$2,now(),false)',[a,a+'@example.test']);
  await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$3)',[kind,gym,'boulder-center-corvara']);
  const assignment=(await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,'manager') returning id",[kind,gym,user]))[0].id;
  scope=[kind,gym,assignment];
  await db.exec(await readFile('supabase/operations/org_board_private_open.sql','utf8'));
  await db.exec(await readFile('supabase/operations/org_board_public_open.sql','utf8'));
  const legacyId=await save(legacy);
  await update(legacyId,1,legacy); await publish(legacyId,2,null,0);
  const oldKeys=Object.keys((await feed())[0]).sort();
  if(directRoot&&directOrder==='first')await db.exec(await directMigration());
  await db.exec(await readFile('supabase/migrations/20261205004000_cima_org_board_news_body_v1.sql','utf8'));
  if(directRoot&&directOrder==='last')await db.exec(await directMigration());
  assert.equal((await get(legacyId)).post.body,legacy.body);
  assert(!('body_v1' in (await get(legacyId)).post));
  assert.deepEqual(Object.keys((await feed())[0]).sort(),oldKeys);
  assert.equal((await feed())[0].body,legacy.body);
  const bad=[
    body('Text',[{type:'link',attrs:{href:'javascript:alert(1)'}}]),
    body('Text',[{type:'link',attrs:{href:'//example.test'}}]),
    body('Text',[{type:'link',attrs:{href:'/path/%2e%2e'}}]),
    body('Text',[{type:'link',attrs:{href:'https://u@example.test'}}]),
    body('Text',[{type:'bold'},{type:'bold'}]),
    {version:1,body:{type:'doc',content:[{type:'mediaRef',attrs:{mediaId:'approved-still-not-v1'}}]}},
    {version:1,body:{type:'doc',content:[{type:'rawHtml',html:'<b>bad</b>'}]}},
    {...initial,hide:false},
    body(' '.repeat(5)),
    body('Testo simile a markup <em>vietato</em>'),
    body('x'.repeat(20001)),
    null,
  ];
  for (const x of bad) await assert.rejects(save(valid({body_v1:x})),e=>e.code==='22023');
  await assert.rejects(save({...valid({body_v1:initial}),post_type:'course'}),e=>e.code==='22023');
  const attempt=randomUUID(), post=valid({body_v1:initial});
  const id=await save(post,user,attempt);
  assert.equal(await save(post,user,attempt),id);
  await assert.rejects(save(valid({body_v1:future}),user,attempt),e=>e.code==='PT409');
  await assert.rejects(get(id,outsider),e=>e.code==='42501');
  assert.equal((await get(id)).post.body,'Notizia: 1 < 2 (testo letterale)');
  assert.deepEqual((await get(id)).post.body_v1,initial);
  await assert.rejects(update(id,1,valid()),e=>e.code==='PT409');
  const editAttempt=randomUUID();
  assert.equal(await update(id,1,post,editAttempt),2);
  assert.equal(await update(id,1,post,editAttempt),2);
  await assert.rejects(update(id,1,valid({body_v1:future})),e=>e.code==='PT409');
  assert.equal((await feed()).length,1);
  await publish(id,2,null,0);
  const current=(await feed()).find(x=>x.title===post.title);
  assert.deepEqual(current.body_v1,initial);
  assert.equal(current.body,'Notizia: 1 < 2 (testo letterale)');
  assert(!('draft_id' in current)&&!('assignment_id' in current));
  await update(id,2,valid({body_v1:future}));
  assert.deepEqual((await feed()).find(x=>x.title===post.title).body_v1,initial);
  await publish(id,3,2,1,'withdraw');
  assert.equal((await feed()).length,1);
  await publish(id,3,null,2);
  assert.deepEqual((await feed()).find(x=>x.title===post.title).body_v1,future);
  if(directRoot){
    const news={...post,title:'Formato ricco con pubblicazione diretta'};
    const starts=new Date(Date.now()+86400000),ends=new Date(starts.getTime()+3600000);
    const iso=date=>date.toISOString().replace(/\.\d{3}Z$/,'Z');
    const sessions=[{starts_at:iso(starts),ends_at:iso(ends),timezone:'Europe/Rome'}];
    const course={post_type:'course',title:'Corso senza formattazione',body:'Soltanto testo.',course_environment:'indoor',
      location_name:'Palestra test',meeting_point:'Punto privato',places_available:0};
    await assert.rejects(direct(course,sessions),e=>e.code==='42501');
    await db.exec(await directOperation('open'));
    await assert.rejects(direct(course,sessions,randomUUID(),null),e=>e.code==='42501');
    await assert.rejects(direct(course,sessions,randomUUID(),outsider),e=>e.code==='42501');
    await assert.rejects(direct({...course,body_v1:initial},sessions),e=>e.code==='22023');
    const cid=await direct(course,sessions);
    assert(cid.id);
    const unique=randomUUID(), published=await direct(news,[],unique);
    assert.equal(published.revision,2);
    assert.deepEqual(await direct(news,[],unique),published);
    const publicFeed=await feed();
    assert.equal(publicFeed.filter(x=>x.title===news.title).length,1);
    assert.deepEqual(publicFeed.find(x=>x.title===news.title).body_v1,initial);
    assert(!('body_v1' in publicFeed.find(x=>x.title===course.title)));
    assert.equal(publicFeed.find(x=>x.title===course.title).sessions.length,1);
    await db.exec(await directOperation('close'));
    await assert.rejects(direct(course,sessions),e=>e.code==='42501');
    assert.deepEqual(await feed(),publicFeed);
    console.log('PASS '+directOrder+': same course and rich news contracts, one publication per retry, unchanged feed after stop.');
  }
  await q("update public.cima_org_assignments set valid_from=now()-interval '2 days',valid_until=now()-interval '1 day' where id=$1",[assignment]);
  assert.deepEqual(await feed(),[]);
  await assert.rejects(get(id),e=>e.code==='42501');
  console.log('PASS news V1 closed validation, legacy byte compatibility, ACL, CAS and retry, snapshot/withdrawal/expiry.');
}finally{await db.close();}
