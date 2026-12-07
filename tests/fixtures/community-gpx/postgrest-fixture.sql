-- Test-only account setup in the disposable GitHub service. Never apply on Supabase.
create role gpx_fixture_http login noinherit password 'local-ci-only';
grant anon, authenticated to gpx_fixture_http;

-- Match the JWT claims that PostgREST supplies for current PostgreSQL versions.
create or replace function auth.uid() returns uuid language sql stable set search_path='' as $$
  select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid;
$$;

insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000a1','gpx-owner@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000b2','gpx-other@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000c3','gpx-unconfirmed@example.test',null,false),
 ('00000000-0000-4000-8000-0000000000ad','gpx-admin@example.test',now(),false);
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-0000000000ad');
