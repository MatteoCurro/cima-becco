-- Minimal prerequisite for the existing Cima organization/CMS drafts.
-- No manager/editor or administrator is assigned by this migration.
-- Fail rather than reconciling an independently bootstrapped directory blindly.
begin;
create table public.cima_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cima_admins enable row level security;
revoke all on table public.cima_admins from public, anon, authenticated;
grant select on table public.cima_admins to authenticated;
create policy cima_admins_self_select on public.cima_admins
  for select to authenticated using (user_id = (select auth.uid()));
commit;
