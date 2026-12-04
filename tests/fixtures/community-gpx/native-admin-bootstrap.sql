-- Isolated GPX runner fixture: Supabase owns the auth schema and its real UID.
create table public.cima_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cima_admins enable row level security;
revoke all on public.cima_admins from public,anon,authenticated;
grant select on public.cima_admins to authenticated;
create policy cima_admins_self_select on public.cima_admins
  for select to authenticated using (user_id=(select auth.uid()));
