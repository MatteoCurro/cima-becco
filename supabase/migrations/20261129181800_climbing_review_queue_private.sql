-- Climbing admin review, applied on 2026-11-29 using Supabase MCP.
-- Idempotent repository mirror for repeatable environments.
-- Never expose private review rows as GitHub Pages JSON or bundle data.
create table if not exists public.climbing_review_queue (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  source_provider text not null,
  source_url text,
  entity_kind text not null check (
    entity_kind in ('site','crag','sector','subsector','route','boulder','area')),
  proposed_name text,
  source_parent_key text,
  latitude double precision,
  longitude double precision,
  coordinate_method text,
  original_source_facts jsonb not null default '{}'::jsonb,
  source_evidence jsonb not null default '{}'::jsonb,
  review_reasons text[] not null default '{}'::text[],
  confidence numeric(4,3) check (confidence is null or confidence between 0 and 1),
  review_status text not null default 'pending'
    check (review_status in ('pending','approved','rejected','needs_more_data','published')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  source_snapshot_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint climbing_review_lat_bounded check (latitude is null or latitude between -90 and 90),
  constraint climbing_review_lon_bounded check (longitude is null or longitude between -180 and 180),
  constraint climbing_review_published_requires_review check (
    review_status <> 'published' or reviewed_at is not null)
);
create index if not exists climbing_review_queue_status_idx
  on public.climbing_review_queue(review_status,entity_kind,created_at);
create index if not exists climbing_review_queue_provider_idx
  on public.climbing_review_queue(source_provider,source_parent_key);
alter table public.climbing_review_queue enable row level security;
revoke all on table public.climbing_review_queue from public, anon, authenticated;
grant select, insert on public.climbing_review_queue to authenticated;
grant update (review_status,review_note,reviewed_by,reviewed_at,updated_at)
  on public.climbing_review_queue to authenticated;

drop policy if exists "climbing_admin_read" on public.climbing_review_queue;
create policy "climbing_admin_read" on public.climbing_review_queue
  for select to authenticated using (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  );
drop policy if exists "climbing_admin_insert" on public.climbing_review_queue;
create policy "climbing_admin_insert" on public.climbing_review_queue
  for insert to authenticated with check (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  );
drop policy if exists "climbing_admin_update" on public.climbing_review_queue;
create policy "climbing_admin_update" on public.climbing_review_queue
  for update to authenticated
  using (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  )
  with check (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  );

create table if not exists public.climbing_review_events (
  id bigint generated always as identity primary key,
  source_key text not null,
  previous_status text,
  new_status text not null,
  actor_id uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists climbing_review_events_source_idx
  on public.climbing_review_events(source_key,created_at desc);
alter table public.climbing_review_events enable row level security;
revoke all on table public.climbing_review_events from public, anon, authenticated;
grant select, insert on public.climbing_review_events to authenticated;
drop policy if exists "climbing_admin_events_select" on public.climbing_review_events;
create policy "climbing_admin_events_select" on public.climbing_review_events
  for select to authenticated using (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  );
drop policy if exists "climbing_admin_events_insert" on public.climbing_review_events;
create policy "climbing_admin_events_insert" on public.climbing_review_events
  for insert to authenticated with check (
    (select auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (select auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
    and (select auth.uid())=actor_id
  );
