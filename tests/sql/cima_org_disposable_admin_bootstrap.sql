\set ON_ERROR_STOP on
-- Isolated staging rehearsal artifact. Does not grant admin to any account.
begin;
do $guard$
begin
  if current_database() <> 'cb_org_disposable_ci' then
    raise exception 'not the disposable CI database';
  end if;
  if to_regclass('auth.users') is null or to_regprocedure('auth.uid()') is null then
    raise exception 'missing Supabase Auth prerequisites';
  end if;
end
$guard$;
create table public.cima_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cima_admins enable row level security;
revoke all on public.cima_admins from public,anon,authenticated;
grant select on public.cima_admins to authenticated;
create policy cima_admins_self_select on public.cima_admins for select to authenticated
  using (user_id=(select auth.uid()));
commit;
