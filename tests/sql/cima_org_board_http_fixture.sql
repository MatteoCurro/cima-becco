\set ON_ERROR_STOP on
-- Only ephemeral PostgREST tests. Never load these invented rows in staging or production.
create role cb_test_authenticator login noinherit password 'local-test-authenticator-only';
grant anon to cb_test_authenticator;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
 values('00000000-0000-4000-8000-0000000000ad','board-admin@example.test',now(),false),
       ('00000000-0000-4000-8000-0000000000a1','board-operator@example.test',now(),false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
 ('gym','it-gym-9001','board-ci-one','Prima palestra CI'),
 ('gym','it-gym-9002','board-ci-two','Seconda palestra CI');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ad',false);
select public.cima_org_assign('gym','it-gym-9001','00000000-0000-4000-8000-0000000000a1','manager','Test automatico');
select public.cima_org_assign('gym','it-gym-9002','00000000-0000-4000-8000-0000000000a1','manager','Test automatico');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000a1',false);
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body) values
 ('gym','it-gym-9001','news','visible-news','Notizia pubblicata CI','Corpo della notizia per collaudo isolato') returning id as include_news \gset
insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body) values
 ('gym','it-gym-9001','news','draft-news','Bozza invisibile CI','Non pubblicare questa bozza'),
 ('gym','it-gym-9002','news','other-news','Altra palestra CI','Collaudo del filtro palestra');
select id as other_news from public.cima_org_posts where atlas_id='it-gym-9002' and slug='other-news' \gset
select public.cima_org_set_post_status(:'include_news','published');
select public.cima_org_set_post_status(:'other_news','published');

insert into public.cima_org_posts(kind,atlas_id,post_type,slug,title,body,location_kind,location_name,discipline,level,
  fee_minor,fee_currency,registration_url,course_status) values
 ('gym','it-gym-9001','course','upcoming','Corso futuro pubblicato CI','Collaudo sessioni', 'on_site','Prima palestra CI','Lead','Base',
  1500,'EUR','https://example.test/booking','scheduled'),
 ('gym','it-gym-9001','course','historic','Corso già terminato CI','Collaudo filtro date','on_site','Prima palestra CI','Lead','Base',
  null,null,null,'scheduled');
select id as future_id from public.cima_org_posts where slug='upcoming' \gset
select id as old_id from public.cima_org_posts where slug='historic' \gset
insert into public.cima_org_course_sessions(post_id,starts_at,ends_at) values
 (:'future_id',now()+interval '30 days',now()+interval '30 days 3 hours'),
 (:'old_id',now()-interval '30 days',now()-interval '29 days');
select public.cima_org_set_post_status(:'future_id','published');
select public.cima_org_set_post_status(:'old_id','published');
reset role;
