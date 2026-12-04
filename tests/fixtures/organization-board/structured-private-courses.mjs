import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const [boardFile, pgliteModule]=process.argv.slice(2);
assert(boardFile?.startsWith('/')&&pgliteModule?.startsWith('/'),
  'Pass absolute paths to the pinned #271 SQL and local PGlite index.js');
const source=await readFile(boardFile);
const digest=createHash('sha1').update('blob '+source.length+'\0').update(source).digest('hex');
assert.equal(digest,'d2e036187f44f6871b1ae55a8504fd6459abb919','#271 board migration drift');
const { PGlite }=await import(pathToFileURL(pgliteModule).href);
const db=new PGlite();
const q=async(sql,args)=>(await db.query(sql,args)).rows;
const gym='it-gym-900001', cai='org:cai:sezione:900002';
const gymManager='00000000-0000-4000-8000-0000000000a1', caiEditor='00000000-0000-4000-8000-0000000000b2', ordinary='00000000-0000-4000-8000-0000000000c3';
const denied=promise=>assert.rejects(promise,e=>e.code==='42501');
const role=async(name,id='')=>{
  assert(['authenticated','anon'].includes(name));
  await db.exec('reset role; set role '+name);
  await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);
};
try {
  // Synthetic DB Auth fixture. This is not a GoTrue/PostgREST or deployment test.
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable set search_path='' as $f$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $f$;
    grant usage on schema auth to anon,authenticated;
    grant execute on function auth.uid() to anon,authenticated;
  `);
  for(const name of ['20261203210559_cima_admin_directory_v1','20261203210600_cima_org_access_v1'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  await db.exec(source.toString('utf8'));
  for(const name of ['20261204133000_cima_gym_gallery_presentation_v1','20261204154600_cima_org_private_course_metadata_v1'])
    await db.exec(await readFile('supabase/migrations/'+name+'.sql','utf8'));
  for(const [id,label] of [[gymManager,'manager'],[caiEditor,'editor'],[ordinary,'ordinary']])
    await q('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[id,label+'@example.test']);
  for(const [kind,id,slug] of [['gym',gym,'palestra-sintetica'],['cai',cai,'cai-sintetico']])
    await q('insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ($1,$2,$3,$3)',[kind,id,slug]);
  await q(`insert into public.cima_org_assignments(kind,atlas_id,user_id,role)
    values ('gym',$1,$2,'manager'),('cai',$3,$4,'editor')`,[gym,gymManager,cai,caiEditor]);

  const makeNews=async(kind,id)=>(await q(`insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body)
    values($1,$2,'news','notizia-sintetica','Notizia di prova','Corpo sintetico in bozza') returning id,status,hero_url`,[kind,id]))[0];
  const makeCourse=async(kind,id,type,meeting,fee,currency)=>(await q(`insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body,
    location_kind,location_name,meeting_point,discipline,level,course_status,fee_minor,fee_currency)
    values($1,$2,'course','corso-sintetico','Corso di prova','Testo sintetico',$3,'Luogo di prova',$4,'arrampicata','base','scheduled',$5,$6)
    returning id,status,fee_minor,fee_currency`,[kind,id,type,meeting,fee,currency]))[0];
  const add=async(id,start,end)=>(await q(`insert into public.cima_org_course_sessions(post_id,starts_at,ends_at,timezone)
    values($1,$2,$3,'Europe/Rome') returning starts_at,ends_at,timezone`,[id,start,end]))[0];
  const otherGym='it-gym-900003';
  await q("insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym',$1,'seconda-palestra-qa','Altra palestra sintetica')",[otherGym]);
  await q(`insert into cima_gallery_private.inventory(atlas_id,media_id,base_order,asset_sha256,active)
    values ($1,'cover-qa.webp',0,repeat('a',64),true),($1,'hidden-qa.webp',1,repeat('b',64),false),
      ($2,'altra-qa.webp',0,repeat('c',64),true)`,[gym,otherGym]);
  await role('authenticated',gymManager);
  const news=await makeNews('gym',gym);
  assert.equal(news.status,'draft'); assert.equal(news.hero_url,null);
  await denied(makeNews('cai',cai));
  const gymCourse=await makeCourse('gym',gym,'on_site',null,3500,'EUR');
  assert.equal(gymCourse.fee_minor,3500); assert.equal(gymCourse.fee_currency,'EUR');
  await denied(q("update public.cima_org_posts set status='published' where id=$1",[gymCourse.id]));
  await assert.rejects(q("select public.cima_org_set_post_status($1,'published')",[gymCourse.id]),e=>e.code==='22023');
  const [unset]=await q('select places_available from public.cima_org_posts where id=$1',[gymCourse.id]);
  assert.equal(unset.places_available,null);
  await q(`update public.cima_org_posts set capacity=12,places_available=0,course_environment='indoor',
     location_country_code='IT',location_municipality='Comune di prova',location_admin_area='Provincia di prova',
     location_street_address='Via sintetica 1' where id=$1`,[gymCourse.id]);
  const [marked]=await q(`select places_available,capacity,course_environment,location_kind,location_municipality,
     location_country_code,location_admin_area,location_street_address from public.cima_org_posts where id=$1`,[gymCourse.id]);
  assert.deepEqual(marked,{places_available:0,capacity:12,course_environment:'indoor',location_kind:'on_site',
     location_municipality:'Comune di prova',location_country_code:'IT',location_admin_area:'Provincia di prova',location_street_address:'Via sintetica 1'});
  const invalid=promise=>assert.rejects(promise,e=>e.code==='23514');
  await invalid(q('update public.cima_org_posts set places_available=13 where id=$1',[gymCourse.id]));
  await invalid(q('update public.cima_org_posts set location_municipality=null where id=$1',[gymCourse.id]));
  await invalid(q("update public.cima_org_posts set course_environment='on_site' where id=$1",[gymCourse.id]));
  await invalid(q("update public.cima_org_posts set course_environment='indoor' where id=$1",[news.id]));
  await invalid(q("update public.cima_org_posts set hero_url='https://invalid.example.test/not-loaded.jpg' where id=$1",[news.id]));
  await invalid(q("update public.cima_org_posts set hero_source_url='https://invalid.example.test/not-loaded.jpg' where id=$1",[news.id]));
  await denied(q('select media_id from cima_gallery_private.inventory'));
  await q("update public.cima_org_posts set hero_media_id='cover-qa.webp',hero_alt='Foto sintetica' where id=$1",[news.id]);
  for(const bad of ['hidden-qa.webp','altra-qa.webp','https://invalid.example.test/not-loaded.jpg']){
    await assert.rejects(q('update public.cima_org_posts set hero_media_id=$1 where id=$2',[bad,news.id]),e=>e.code==='22023');
  }
  const winter=await add(gymCourse.id,'2027-01-21T18:00:00+01:00','2027-01-21T19:30:00+01:00');
  assert.equal(winter.starts_at.toISOString(),'2027-01-21T17:00:00.000Z');
  assert.equal(winter.ends_at-winter.starts_at,90*60*1000);
  assert.equal(winter.timezone,'Europe/Rome');
  await invalid(q("select public.cima_org_set_post_status($1,'published')",[gymCourse.id]));

  await role('authenticated',caiEditor);
  assert.deepEqual(await q("select id from public.cima_org_posts where atlas_id=$1",[gym]),[]);
  assert.deepEqual(await q("select id from public.cima_org_course_sessions where post_id=$1",[gymCourse.id]),[]);
  await denied(q("select public.cima_org_set_post_status($1,'published')",[gymCourse.id]));
  const caiCourse=await makeCourse('cai',cai,'outdoors','Punto di ritrovo sintetico',null,null);
  assert.equal(caiCourse.fee_minor,null); assert.equal(caiCourse.fee_currency,null);
  const caiNews=await makeNews('cai',cai);
  await assert.rejects(q("update public.cima_org_posts set hero_media_id='cover-qa.webp' where id=$1",[caiNews.id]),e=>e.code==='22023');
  await denied(q(`insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,hero_media_id)
    values ('gym',$1,'news','non-autorizzato','Tentativo sintetico','cover-qa.webp')`,[gym]));
  await denied(q(`insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,hero_media_id)
    values ('gym',$1,'news','non-autorizzato','Tentativo sintetico','inesistente.webp')`,[gym]));
  await q("update public.cima_org_posts set course_environment='ambiente',location_country_code='IT',location_municipality='Comune QA' where id=$1",[caiCourse.id]);
  const [environment]=await q('select course_environment,places_available from public.cima_org_posts where id=$1',[caiCourse.id]);
  assert.deepEqual(environment,{course_environment:'ambiente',places_available:null});
  const summer=await add(caiCourse.id,'2027-07-21T09:00:00+02:00','2027-07-21T12:00:00+02:00');
  assert.equal(summer.starts_at.toISOString(),'2027-07-21T07:00:00.000Z');
  assert.equal(summer.ends_at-summer.starts_at,180*60*1000);
  await assert.rejects(add(caiCourse.id,'2027-07-21T14:00:00+02:00','2027-07-21T13:00:00+02:00'),e=>e.code==='23514');

  for(const [name,id] of [['anon',''],['authenticated',ordinary]]){
    await role(name,id);
    assert.deepEqual(await q('select id,title,body from public.cima_org_posts'),[]);
    assert.deepEqual(await q('select id,starts_at from public.cima_org_course_sessions'),[]);
    await denied(q("select public.cima_org_set_post_status($1,'published')",[caiCourse.id]));
  }
  await db.exec('reset role');
  assert.equal((await q("select count(*)::int as drafts from public.cima_org_posts where status='draft'"))[0].drafts,4);
  assert.equal((await q("select count(*)::int as public_rows from public.cima_org_posts where status='published'"))[0].public_rows,0);
  await q("update public.cima_org_assignments set revoked_at=now() where user_id=$1",[gymManager]);
  await role('authenticated',gymManager);
  assert.deepEqual(await q('select id from public.cima_org_posts'),[]);
  await denied(q("select public.cima_org_set_post_status($1,'published')",[gymCourse.id]));
  await db.exec('reset role');
  assert.deepEqual(await q("select hero_media_id,hero_url from public.cima_org_posts where id=$1",[news.id]),[{hero_media_id:'cover-qa.webp',hero_url:null}]);
  await q("update cima_gallery_private.inventory set active=false where atlas_id=$1 and media_id='cover-qa.webp'",[gym]);
  await q("update public.cima_org_assignments set revoked_at=null where user_id=$1",[gymManager]);
  await role('authenticated',gymManager);
  await assert.rejects(q("update public.cima_org_posts set title='Una nuova bozza' where id=$1",[news.id]),e=>e.code==='22023');
  await q('update public.cima_org_posts set hero_media_id=null,hero_alt=null where id=$1',[news.id]);
  console.log('PASS existing board + typed private courses: unknown differs from 0, scoped active gym IDs only, CAI/URL blocked, zero public records.');
}finally{await db.close();}
