\set ON_ERROR_STOP on
-- Minimal Postgres CI substitute for Auth and the established Cima admin bootstrap.
-- Do not apply to a Supabase environment. Do not copy fixture roles to production.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text not null,
  email_confirmed_at timestamptz,
  is_anonymous boolean not null default false
);
create function auth.uid() returns uuid language sql stable set search_path='' as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
grant usage on schema auth to anon,authenticated;
grant execute on function auth.uid() to anon,authenticated;
create table public.cima_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cima_admins enable row level security;
revoke all on public.cima_admins from anon,authenticated;
grant select on public.cima_admins to authenticated;
create policy cima_admins_self_select on public.cima_admins
  for select to authenticated using (user_id=(select auth.uid()));
