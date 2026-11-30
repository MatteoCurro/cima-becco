-- Synced from Supabase migration history version 20261130095112.
-- Live project xdzqxliaodmpwnbyjntd already applied this migration.
create table if not exists public.climbing_route_ticks (
  user_id uuid not null references auth.users(id) on delete cascade,
  route_id text not null check (route_id ~ '^cragguide:' and char_length(route_id) between 12 and 200),
  climbed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, route_id)
);
alter table public.climbing_route_ticks enable row level security;
revoke all on public.climbing_route_ticks from public, anon;
grant select,insert,update,delete on public.climbing_route_ticks to authenticated;
create policy climbing_ticks_read_own on public.climbing_route_ticks
  for select to authenticated using ((select auth.uid())=user_id);
create policy climbing_ticks_insert_own on public.climbing_route_ticks
  for insert to authenticated with check ((select auth.uid())=user_id);
create policy climbing_ticks_update_own on public.climbing_route_ticks
  for update to authenticated using ((select auth.uid())=user_id)
  with check ((select auth.uid())=user_id);
create policy climbing_ticks_delete_own on public.climbing_route_ticks
  for delete to authenticated using ((select auth.uid())=user_id);

create table if not exists public.climbing_topo_drafts (
  user_id uuid not null references auth.users(id) on delete cascade,
  route_id text not null check (route_id ~ '^cragguide:' and char_length(route_id) between 12 and 200),
  commons_file text not null check (char_length(commons_file) between 6 and 240
    and position('/' in commons_file)=0 and position(chr(92) in commons_file)=0),
  path text not null check (char_length(path) between 7 and 16000 and position('|' in path)>0),
  review_status text not null default 'pending_review' check (review_status='pending_review'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id,route_id,commons_file)
);
alter table public.climbing_topo_drafts enable row level security;
revoke all on public.climbing_topo_drafts from public,anon;
grant select,insert,update,delete on public.climbing_topo_drafts to authenticated;
create policy climbing_topo_drafts_read_own on public.climbing_topo_drafts
  for select to authenticated using ((select auth.uid())=user_id);
create policy climbing_topo_drafts_insert_own on public.climbing_topo_drafts
  for insert to authenticated with check ((select auth.uid())=user_id and review_status='pending_review');
create policy climbing_topo_drafts_update_own on public.climbing_topo_drafts
  for update to authenticated using ((select auth.uid())=user_id and review_status='pending_review')
  with check ((select auth.uid())=user_id and review_status='pending_review');
create policy climbing_topo_drafts_delete_own on public.climbing_topo_drafts
  for delete to authenticated using ((select auth.uid())=user_id and review_status='pending_review');
comment on table public.climbing_route_ticks is
 'Private per-user climbed route marks; not publicly visible until a separately consented profile feature';
comment on table public.climbing_topo_drafts is
 'Private Commons photographic path drafts, never public before independent editorial review';
