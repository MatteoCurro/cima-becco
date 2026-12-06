import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

const fixture = process.env.BOARD_QA_PGLITE;
assert(fixture?.startsWith('/'));
const {PGlite}=await import(pathToFileURL(fixture).href);
const db=new PGlite(),q=async(s,b)=>(await db.query(s,b)).rows;
const user=randomUUID(), outsider=randomUUID(), gym='it-gym-0135', kind='gym';
const editor=randomUUID();
const course={post_type:'course',title:'Corso sintetico',body:'Lezione di prova',course_environment:'indoor',location_name:'Palestra test',meeting_point:'Punto riservato',places_available:0};
const sessions=[{starts_at:'2027-01-21T18:00:00Z',ends_at:'2027-01-21T19:00:00Z',timezone:'Europe/Rome'}];
const encode=JSON.stringify;
const request=(as,sql,args)=>db.transaction(async t=>{
  await t.exec('set local role '+(as?'authenticated':'anon'));
  await t.query("select set_config('request.jwt.claim.sub',$1,true)",[as??'']);
  return (await t.query(sql,args)).rows[0].result;
});
const direct=(as,assignment,{id=null,revision=null,published=null,generation=0,attempt=randomUUID(),post=course,time=sessions}={})=>
  request(as,'select public.cima_org_publish_board_direct($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb) as result',
    [kind,gym,assignment,id,revision,published,generation,attempt,encode(post),encode(time)]);
const feed=()=>request(null,'select public.cima_org_read_published_board($1,$2) as result',[kind,gym]);
const total=async()=>(await q('select (select count(*)::int from cima_cms_private.org_board_posts) as p,(select count(*)::int from cima_cms_private.org_board_course_sessions) as s,(select count(*)::int from cima_cms_private.org_board_publications) as n'))[0];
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
  const editAssignment=(await q("insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values ($1,$2,$3,'editor') returning id",[kind,gym,editor]))[0].id;
  await q('insert into public.cima_admins(user_id) values ($1)',[outsider]);
  const op=name=>readFile('supabase/operations/org_board_'+name+'.sql','utf8').then(data=>db.exec(data));
  await db.exec(await readFile('supabase/migrations/20261205031000_cima_org_board_direct_publish_v1.sql','utf8'));
  for(const name of ['20261205141500_cima_org_board_news_body_v1','20261205142000_cima_org_publish_news_direct','20261206230000_cima_org_editor_board_publication_v1'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  const denied=e=>e.code==='42501';
  const stale=e=>e.code==='PT409';
  await assert.rejects(direct(user,assignment),denied);
  await op('private_open');
  await assert.rejects(direct(user,assignment),denied); // Public gate still off: no orphan draft.
  assert.deepEqual(await total(),{p:0,s:0,n:0});
  await op('public_open');
  await assert.rejects(direct(user,assignment),denied); // Dedicated grant is sealed even with live Board.
  assert.deepEqual(await total(),{p:0,s:0,n:0});
  await op('direct_open');
  await assert.rejects(direct(null,assignment),denied);
  await assert.rejects(direct(outsider,assignment),denied);
  await assert.rejects(direct(editor,editAssignment),denied);
  await assert.rejects(direct(user,assignment,{time:[]}),e=>e.code==='22023');
  await assert.rejects(direct(user,assignment,{time:[{...sessions[0],ends_at:'2027-01-20T18:00:00Z'}]}),e=>e.code==='23514');
  assert.deepEqual(await total(),{p:0,s:0,n:0});
  const first={attempt:randomUUID()};
  const a=await direct(user,assignment,first);
  assert.deepEqual(await direct(user,assignment,first),a);
  assert.equal(a.revision,2);
  assert.equal(a.publication_generation,1);
  assert.deepEqual(await total(),{p:1,s:1,n:1});
  await assert.rejects(direct(user,assignment,{...first,post:{...course,title:'In conflitto'}}),stale);
  const items=await feed();assert.equal(items.length,1);assert.equal(items[0].post_type,'course');
  assert.equal(items[0].places_available,0);assert.equal(items[0].sessions[0].timezone,'Europe/Rome');
  assert(!('meeting_point' in items[0]));assert.notEqual(items[0].id,a.id);
  await op('direct_close');
  await assert.rejects(direct(user,assignment),denied);
  assert.deepEqual(await feed(),items);
  const oldDrafts=await request(user,'select public.cima_org_list_board_drafts($1,$2,$3,$4) as result',[kind,gym,assignment,null]);
  assert.equal(oldDrafts.length,1);
  assert.deepEqual(await total(),{p:1,s:1,n:1});
  await op('direct_open');
  const edit={id:a.id,revision:2,published:2,generation:1,attempt:randomUUID(),post:{...course,title:'Corso aggiornato'}};
  const news={post:{post_type:'news',title:'News sintetica',body:'Testo della notizia'},time:[]};
  // This pilot must not expand API access beyond the new-course interface.
  await assert.rejects(direct(user,assignment,edit),e=>e.code==='22023');
  await assert.rejects(direct(user,assignment,news),e=>e.code==='22023');
  assert.deepEqual(await total(),{p:1,s:1,n:1});
  assert.deepEqual(await feed(),items);
  // Existing authorized editing and withdrawal still work independently.
  const revision=await request(user,'select public.cima_org_update_board_draft($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) as result',
    [kind,gym,assignment,a.id,2,edit.attempt,encode(edit.post),encode(sessions),true]);
  assert.equal(revision,3);
  assert.deepEqual(await feed(),items);
  await request(user,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',[kind,gym,assignment,a.id,3,2,1,'publish']);
  assert.equal((await feed())[0].title,edit.post.title);
  await request(user,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',[kind,gym,assignment,a.id,3,3,2,'withdraw']);
  assert.deepEqual(await feed(),[]);
  await q("update public.cima_org_assignments set revoked_at=now() where id=$1",[assignment]);
  await assert.rejects(direct(user,assignment),denied);
  assert.deepEqual(await feed(),[]);
  assert.deepEqual(await total(),{p:1,s:1,n:3});
  await assert.rejects(direct(editor,editAssignment),denied);
  const cap=actor=>request(actor,'select public.cima_org_board_unified_capability($1,$2,$3) as result',[kind,gym,editAssignment]);
  assert.equal(await cap(editor),false);
  await assert.rejects(cap(null),denied);
  await assert.rejects(cap(outsider),denied);
  await q('update cima_cms_private.org_board_publication_settings set editor_enabled=true where singleton');
  assert.equal(await cap(editor),true);
  await assert.rejects(request(editor,'select public.cima_org_board_unified_capability($1,$2,$3) as result',[kind,'it-gym-0236',editAssignment]),denied);
  const attempt={attempt:randomUUID(),post:{...course,title:'Corso del redattore'}};
  const pub=await direct(editor,editAssignment,attempt);
  assert.deepEqual(await direct(editor,editAssignment,attempt),pub);
  assert.equal((await feed())[0].title,attempt.post.title);
  assert(!('meeting_point' in (await feed())[0]));
  const state=(actor,actual,id)=>request(actor,'select public.cima_org_board_publication_state($1,$2,$3,$4) as result',[kind,gym,actual,id]);
  assert.equal((await state(editor,editAssignment,pub.id)).can_withdraw,true);
  await assert.rejects(state(outsider,editAssignment,pub.id),denied);
  await assert.rejects(state(editor,assignment,pub.id),stale);
  const bareId=await request(editor,'select public.cima_org_save_board_draft($1,$2,$3,$4,$5::jsonb,$6::jsonb) as result',
    [kind,gym,editAssignment,randomUUID(),encode({...course,title:'Bozza senza stato tecnico'}),encode(sessions)]);
  const bare=(await state(editor,editAssignment,bareId));
  assert.equal(bare.can_publish,true);
  assert.equal((await feed()).length,1); // saving a draft is never publication
  await request(editor,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',
    [kind,gym,editAssignment,bareId,bare.draft_revision,null,0,'publish']);
  assert.equal((await feed())[0].title,'Bozza senza stato tecnico');
  await request(editor,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',
    [kind,gym,editAssignment,bareId,bare.draft_revision,bare.draft_revision,1,'withdraw']);
  const change={...course,title:'Aggiornato in un click'};
  const changeId=randomUUID();
  const savedCall=(actor,version=pub.revision)=>request(actor,'select public.cima_org_publish_saved_board_direct($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb) as result',
    [kind,gym,editAssignment,pub.id,version,pub.revision,pub.publication_generation,changeId,encode(change),encode(sessions)]);
  await assert.rejects(savedCall(outsider),denied);
  await assert.rejects(savedCall(editor,1),stale);
  const updated=await savedCall(editor);
  assert.deepEqual(await savedCall(editor),updated);
  assert.equal((await feed())[0].title,change.title);
  await op('news_direct_open');
  const rich={post_type:'news',title:'Notizia del redattore',body:'Una notizia formattata',body_v1:{version:1,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Una notizia formattata',marks:[{type:'bold'}]}]}]}}};
  const n=await request(editor,'select public.cima_org_publish_news_direct($1,$2,$3,$4,$5::jsonb) as result',[kind,gym,editAssignment,randomUUID(),encode(rich)]);
  assert(n.id);
  assert.deepEqual((await feed()).find(x=>x.title===rich.title).body_v1,rich.body_v1);
  await q('update cima_cms_private.org_board_publication_settings set editor_enabled=false where singleton');
  assert.deepEqual(await feed(),[]);
  await assert.rejects(direct(editor,editAssignment),denied);
  const close=await request(editor,'select public.cima_org_set_board_publication($1,$2,$3,$4,$5,$6,$7,$8) as result',
    [kind,gym,editAssignment,pub.id,updated.revision,updated.revision,updated.publication_generation,'withdraw']);
  assert.equal(close.published_revision,null);
  await q('update cima_cms_private.org_board_publication_settings set editor_enabled=true where singleton');
  assert.deepEqual((await feed()).map(x=>x.title),[rich.title]);
  await q('update public.cima_org_assignments set revoked_at=now() where id=$1',[editAssignment]);
  assert.deepEqual(await feed(),[]);
  await assert.rejects(direct(editor,editAssignment),denied);
  await op('close');
  await assert.rejects(direct(editor,editAssignment),denied);
  assert.deepEqual(await total(),{p:4,s:3,n:9});
  console.log('PASS scoped board publication: existing manager flow, editor OFF rollback, course/news publish on own assignment, private projection, replay, withdrawal and revoked assignment.');
} finally { await db.close(); }
