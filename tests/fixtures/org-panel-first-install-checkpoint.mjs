/** Synthetic in-memory PostgreSQL only. No Supabase connection or network calls. */
import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gate,inventory } from '../../scripts/org_panel_first_install_checkpoint.mjs';
assert(process.env.PANEL_PGLITE_MODULE,'Set PANEL_PGLITE_MODULE to the path of pinned pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(resolve(process.env.PANEL_PGLITE_MODULE)));
const db=new PGlite();
const loc='it-gym-0001';
const cai='org:cai:sezione:9212006';
const admin='71000000-0000-4000-8000-000000000001';
const stranger='71000000-0000-4000-8000-000000000002';
const witnessed=['auth.users','public.profiles','public.climbing_entity_state','public.saved_items','storage.buckets'];
const migrationFolder='supabase/migrations/';
const wanted=['20261203210559','20261203210600','20261203210700','20261204133000','20261204150000','20261204152000','20261204154000','20261204160000'];
let openInventory;
async function snapshotRole(role,sql,args=[]){
  return db.transaction(async(tx)=>{
    await tx.exec('set local role '+role);
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[role==='authenticated'?admin:'']);
    return (await tx.query(sql,args)).rows;
  });
}
async function legacy(){
  const rows=await Promise.all(witnessed.map(table=>db.query(
    'select md5(coalesce(string_agg(to_jsonb(t)::text,\'|\' order by to_jsonb(t)::text),\'\')) as digest,count(*)::int from '+table+' t'
  )));
  const metadata=await db.query(`select oid::regclass::text as name,relacl::text,relrowsecurity,relforcerowsecurity
    from pg_class where oid=any(array[${witnessed.map(t=>"'"+t+"'::regclass::oid").join(',')}]) order by name`);
  const policies=await db.query("select * from pg_policies where policyname='fixture_profiles_select'");
  const fn=await db.query("select md5(pg_get_functiondef(oid)) as def,proacl::text from pg_proc where oid='public.cima_legacy_org_unrelated()'::regprocedure");
  const effective=await snapshotRole('anon','select public.cima_legacy_org_unrelated()');
  return JSON.stringify([rows.map(x=>x.rows),metadata.rows,policies.rows,fn.rows,effective]);
}
async function scopedTriggers(){
  return (await db.query(`select c.conrelid::regclass::text as books,count(*)::int from pg_trigger t
    join pg_constraint c on c.oid=t.tgconstraint where t.tgrelid='auth.users'::regclass
      and t.tgisinternal and c.confrelid='auth.users'::regclass
    group by c.conrelid order by books`)).rows;
}
try{
  await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to anon,authenticated;
insert into auth.users values ('${admin}','fixture-one@example.test',now(),false),('${stranger}','fixture-two@example.test',now(),false);
create table public.profiles(id uuid primary key references auth.users(id),data jsonb); alter table public.profiles enable row level security;
create policy fixture_profiles_select on public.profiles for select to authenticated using (id=auth.uid());
grant select on public.profiles to authenticated;
insert into public.profiles values ('${admin}','{"legacy":"sentinel"}');
create table public.climbing_entity_state(id integer primary key,marker text);insert into public.climbing_entity_state values (31,'legacy');
create table public.saved_items(id integer primary key,marker text);insert into public.saved_items values (22,'legacy');
create table storage.buckets(id text primary key, public boolean);insert into storage.buckets values ('avatars',false);
create function public.cima_legacy_org_unrelated() returns text language sql as $$select 'legacy ACL sentinel'::text$$;
grant execute on function public.cima_legacy_org_unrelated() to anon;
alter default privileges in schema public grant select,insert,update,delete on tables to service_role;
alter default privileges in schema public grant execute on functions to service_role;
`);
  const before=await legacy();
  const oldTriggers=await scopedTriggers();
  const empty=(await db.query(inventory())).rows;
  assert.equal(empty.length,55);
  assert(empty.every(row=>!row.exists),'first-install scope should be empty');
  await db.exec(gate('close')); // safe no-op before install
  assert.equal(await legacy(),before);
  const files=(await readdir(migrationFolder)).filter(file=>wanted.some(id=>file.startsWith(id))).sort();
  assert.equal(files.length,wanted.length);
  for(const [i,file] of files.entries()){
    await db.exec(await readFile(migrationFolder+file,'utf8'));
    if(i===1){
      // A partial install can close only objects present. Reapply the reviewed
      // grants for this local fixture prefix (not a production instruction).
      await db.exec(gate('close'));
      await assert.rejects(snapshotRole('authenticated','select public.cima_org_is_admin()'),{code:'42501'});
      await assert.rejects(db.exec(gate('open')),/Missing object before reopening/);
      await db.exec('rollback');
      await db.exec(await readFile('tests/fixtures/org-panel-test-prefix-grants.sql','utf8'));
    }
  }
  assert.equal(await legacy(),before);
  assert.equal((await scopedTriggers()).reduce((a,r)=>a+r.count,0)-oldTriggers.reduce((a,r)=>a+r.count,0),16);
  // The actual first-install order: close client ACLs before inserting registries or any administrator grants.
  await db.exec(gate('close'));
  await assert.rejects(snapshotRole('anon','select * from public.cima_org_targets'),{code:'42501'});
  await db.exec(process.env.PANEL_ORG_SQL ? await readFile(process.env.PANEL_ORG_SQL,'utf8') : `
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','${loc}','fixture-gym','Fixture palestra'),('cai','${cai}','fixture-cai','Fixture CAI');`);
  await db.exec(process.env.PANEL_GALLERY_SQL ? await readFile(process.env.PANEL_GALLERY_SQL,'utf8') : `
insert into cima_gallery_private.inventory(atlas_id,media_id,base_order,asset_sha256) values ('${loc}','test.webp',0,repeat('a',64));`);
  assert.equal((await db.query('select count(*)::int as n from public.cima_admins')).rows[0].n,0);
  assert.equal(await legacy(),before);
  await db.exec(gate('open')); // disposable test activation
  await db.exec(`insert into public.cima_admins(user_id) values ('${admin}');`);
  await db.exec(await readFile('tests/sql/cima_org_panel_release_acl.sql','utf8'));
  const [revision]=await snapshotRole('authenticated',
    "select * from public.cima_cms_save_revision('gym',$1,null,'{\"description\":\"Synthetic retained revision\"}'::jsonb)",[loc]);
  await snapshotRole('authenticated',"select * from public.cima_cms_description_publication_set('gym',$1,'publish',$2,0)",[loc,revision.revision_id]);
  const history=await db.query('select * from cima_cms_private.revisions');
  assert.equal(history.rows.length,1);
  assert.equal((await snapshotRole('anon',"select * from public.cima_cms_description_public('gym',$1)",[loc]))[0].description,'Synthetic retained revision');
  openInventory=(await db.query(inventory())).rows;
  assert(openInventory.every(row=>row.exists),'all declared objects must exist');
  assert.equal(openInventory.filter(row=>row.kind==='table').length,14);
  assert.equal(openInventory.filter(row=>row.kind==='function').length,36);
  await db.exec('create role fixture_unexpected nologin; grant fixture_unexpected to anon; grant select on public.cima_org_targets to fixture_unexpected');
  await assert.rejects(db.exec(gate('close')),/Unexpected effective select.*cima_org_targets.*anon/);
  await db.exec('rollback; revoke fixture_unexpected from anon; revoke select on public.cima_org_targets from fixture_unexpected');
  assert.deepEqual((await db.query(inventory())).rows,openInventory,'ACL drift must abort atomically');
  await db.exec(gate('close'));
  await db.exec(gate('close')); // idempotent and preserves the data
  for(const role of ['anon','authenticated']){
    await assert.rejects(snapshotRole(role,'select * from public.cima_org_targets'),{code:'42501'});
    await assert.rejects(snapshotRole(role,"select * from public.cima_cms_description_public('gym',$1)",[loc]),{code:'42501'});
    await assert.rejects(snapshotRole(role,'select public.cima_org_is_admin()'),{code:'42501'});
    await assert.rejects(snapshotRole(role,"select * from public.cima_gym_gallery_public($1)",[loc]),{code:'42501'});
    await assert.rejects(snapshotRole(role,'select * from cima_cms_private.revisions'),{code:'42501'});
  }
  const done=await db.query('select * from cima_cms_private.revisions');
  assert.deepEqual(done.rows,history.rows);
  assert.equal(await legacy(),before);
  await db.exec(gate('open'));
  await db.exec(await readFile('tests/sql/cima_org_panel_release_acl.sql','utf8'));
  assert.deepEqual((await db.query(inventory())).rows,openInventory,'open restores identical object grants and config');
  assert.equal(await legacy(),before);
  assert.equal((await snapshotRole('anon',"select * from public.cima_cms_description_public('gym',$1)",[loc]))[0].description,'Synthetic retained revision');
  console.log('PASS 55-object scoped inventory, first/partial install, exact ACL containment and rearm, existing rows/grants unchanged; 16 internal FK triggers added on synthetic auth table, revision retained');
} finally { await db.close(); }
