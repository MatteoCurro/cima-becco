-- M5 climbing: additive, identity-first reconciliation without destructive G1 changes.
-- Three trust zones: privately moderated proposals, public safe alias projection,
-- append-only private audit. Never migrate topo, ticks, editorial G1, URLs or photos.
create table if not exists public.climbing_identity_merges (
  id uuid primary key default gen_random_uuid(),
  source_id text not null,
  target_id text not null,
  entity_kind text not null check (entity_kind in ('site','sector','subsector','route')),
  source_version integer not null check (source_version>=1),
  author_id uuid references auth.users(id) on delete set null,
  evidence_url text not null check(evidence_url ~ '^https://[^[:space:]]+$'
    and char_length(evidence_url) between 12 and 700),
  reason text not null check(char_length(btrim(reason)) between 30 and 1600),
  status text not null default 'pending'
    check(status in ('pending','approved','rejected','reverted')),
  reviewer_id uuid references auth.users(id) on delete set null,
  reviewer_note text,
  target_name text,
  target_path text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (source_id ~ '^community:(site|sector|subsector|route):[a-f0-9-]{36}$'),
  check (target_id ~ '^cragguide:[a-z0-9:_-]+$'),
  check (source_id<>target_id)
);
create unique index if not exists climbing_identity_merge_one_open_source
  on public.climbing_identity_merges(source_id)
  where status in ('pending','approved');
create index if not exists climbing_identity_merges_author_created
  on public.climbing_identity_merges(author_id,created_at desc);
create index if not exists climbing_identity_merges_review_queue
  on public.climbing_identity_merges(created_at)
  where status='pending';

-- No UUIDs or private review evidence in the browser's public alias API.
create table if not exists public.climbing_identity_aliases (
  source_id text primary key,
  target_id text not null,
  entity_kind text not null check(entity_kind in ('site','sector','subsector','route')),
  source_version integer not null check(source_version>=1),
  target_name text not null,
  target_path text not null,
  merge_id uuid not null unique references public.climbing_identity_merges(id),
  reviewed_at timestamptz not null default now(),
  check(source_id ~ '^community:(site|sector|subsector|route):[a-f0-9-]{36}$'),
  check(target_id ~ '^cragguide:[a-z0-9:_-]+$'),
  check(target_path ~ '^/falesie/[^[:space:]]+/$')
);
create index if not exists climbing_identity_aliases_target
  on public.climbing_identity_aliases(target_id);

-- Audit is append-only. Rollback removes the derived alias, NOT any origin data.
create table if not exists public.climbing_identity_merge_events (
  id bigint generated always as identity primary key,
  merge_id uuid not null references public.climbing_identity_merges(id),
  event text not null check(event in ('submitted','approved','rejected','reverted')),
  before_status text,
  after_status text not null,
  source_version integer not null,
  actor_id uuid references auth.users(id) on delete set null,
  source_snapshot jsonb,
  canonical_snapshot jsonb,
  reason text not null,
  created_at timestamptz not null default now(),
  check(source_snapshot is null or jsonb_typeof(source_snapshot)='object'),
  check(canonical_snapshot is null or jsonb_typeof(canonical_snapshot)='object')
);
create index if not exists climbing_identity_merge_events_latest
  on public.climbing_identity_merge_events(merge_id,id desc);

alter table public.climbing_identity_merges enable row level security;
alter table public.climbing_identity_aliases enable row level security;
alter table public.climbing_identity_merge_events enable row level security;
drop policy if exists climbing_identity_merges_read_owner_or_admin on public.climbing_identity_merges;
create policy climbing_identity_merges_read_owner_or_admin
  on public.climbing_identity_merges for select to authenticated
  using (
    author_id=(select auth.uid()) or (
      (auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
      and (auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
    )
  );
drop policy if exists climbing_identity_aliases_read_public on public.climbing_identity_aliases;
create policy climbing_identity_aliases_read_public
  on public.climbing_identity_aliases for select to anon,authenticated using (true);
drop policy if exists climbing_identity_merge_events_read_admin on public.climbing_identity_merge_events;
create policy climbing_identity_merge_events_read_admin
  on public.climbing_identity_merge_events for select to authenticated
  using (
    (auth.jwt()->'app_metadata'->>'cimabecco_role')='admin'
    and (auth.jwt()->'app_metadata'->>'cimabecco_owner')='true'
  );

revoke all on public.climbing_identity_merges,public.climbing_identity_aliases,
  public.climbing_identity_merge_events from public,anon,authenticated;
grant select on public.climbing_identity_merges to authenticated;
grant select on public.climbing_identity_aliases to anon,authenticated;
grant select on public.climbing_identity_merge_events to authenticated;
-- No authenticated INSERT/UPDATE/DELETE: RPCs validate all transitions.

create or replace function public.submit_climbing_identity_merge(
  p_source_id text,p_target_id text,p_kind text,p_evidence_url text,
  p_reason text,p_expected_source_version integer
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
  actor uuid:=auth.uid();
  actual_kind text;
  actual_version integer;
  created_id uuid;
begin
  if actor is null or not exists(select 1 from public.profiles where id=actor)
    then raise exception 'Login and profile required';end if;
  if p_source_id is null or
     p_source_id !~ '^community:(site|sector|subsector|route):[a-f0-9-]{36}$'
     or p_kind not in ('site','sector','subsector','route') or
     split_part(p_source_id,':',2)<>p_kind or
     p_target_id is null or p_target_id !~ '^cragguide:[a-z0-9:_-]+$'
    then raise exception 'Only community-to-G1 same-kind identities are supported';end if;
  if p_evidence_url is null or
     p_evidence_url !~ '^https://[^[:space:]]+$' or
     char_length(p_evidence_url)>700 or char_length(p_evidence_url)<12 or
     p_reason is null or char_length(btrim(p_reason))<30 or
     char_length(p_reason)>1600
    then raise exception 'A source URL and documented evidence are required';end if;
  if p_expected_source_version is null or p_expected_source_version<1
    then raise exception 'Missing expected source revision';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_source_id,0));
  select entity_kind,version into actual_kind,actual_version
    from public.climbing_entity_state where entity_id=p_source_id for share;
  if not found or actual_kind<>p_kind or actual_version<>p_expected_source_version
    then raise exception 'Community source is missing, mismatched or changed';end if;
  if exists(select 1 from public.climbing_entity_state
            where facts->>'parentId'=p_source_id)
    then raise exception 'Dependent community records require manual relation review';end if;
  if exists(select 1 from public.climbing_route_ticks where route_id=p_source_id)
    or exists(select 1 from public.climbing_topo_drafts where route_id=p_source_id)
    then raise exception 'Source has private climbing activity or topo: manual migration required';end if;
  if exists(select 1 from public.climbing_identity_merges
            where source_id=p_source_id and status in ('pending','approved'))
    then raise exception 'An unresolved or approved identity merge already exists';end if;
  if (select count(*) from public.climbing_identity_merges
      where author_id=actor and created_at>now()-interval '24 hours')>=8
    then raise exception 'Daily identity proposal limit reached';end if;
  insert into public.climbing_identity_merges(
    source_id,target_id,entity_kind,source_version,author_id,evidence_url,reason)
    values(p_source_id,p_target_id,p_kind,p_expected_source_version,actor,
      p_evidence_url,p_reason) returning id into created_id;
  insert into public.climbing_identity_merge_events(
    merge_id,event,before_status,after_status,source_version,actor_id,reason)
    values(created_id,'submitted',null,'pending',p_expected_source_version,actor,p_reason);
  return created_id;
end;
$$;
revoke all on function public.submit_climbing_identity_merge(text,text,text,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.submit_climbing_identity_merge(text,text,text,text,text,integer)
  to authenticated;

create or replace function public.review_climbing_identity_merge(
  p_merge_id uuid,p_decision text,p_reason text,
  p_expected_source_version integer,p_expected_target_id text,
  p_verified_target_name text default null,p_verified_target_path text default null
) returns text language plpgsql security definer set search_path=''
as $$
declare
  reviewer uuid:=auth.uid();
  proposal public.climbing_identity_merges%rowtype;
  source_row public.climbing_entity_state%rowtype;
begin
  if reviewer is null or
     (auth.jwt()->'app_metadata'->>'cimabecco_role')<>'admin' or
     (auth.jwt()->'app_metadata'->>'cimabecco_owner')<>'true'
    then raise exception 'Owner moderator role required';end if;
  if p_decision not in ('approved','rejected') or
     p_reason is null or char_length(btrim(p_reason))<30 or
     char_length(p_reason)>1600
    then raise exception 'A documented moderator decision is required';end if;
  select * into proposal from public.climbing_identity_merges where id=p_merge_id for update;
  if not found or proposal.status<>'pending'
    then raise exception 'Merge missing or already reviewed';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(proposal.source_id,0));
  select * into source_row from public.climbing_entity_state
    where entity_id=proposal.source_id for update;
  if p_decision='approved' then
    if not found or source_row.entity_kind<>proposal.entity_kind or
       source_row.version<>proposal.source_version or
       source_row.version<>p_expected_source_version or
       proposal.target_id<>p_expected_target_id
      then raise exception 'Stale or mismatched identities: redo dry-run';end if;
    if p_verified_target_name is null or char_length(btrim(p_verified_target_name))<2
       or char_length(p_verified_target_name)>180 or
       p_verified_target_path is null or
       p_verified_target_path !~ '^/falesie/[^[:space:]]+/$' or
       char_length(p_verified_target_path)>350
      then raise exception 'G1 canonical name and permalink must be verified';end if;
    if exists(select 1 from public.climbing_identity_aliases
              where source_id=proposal.source_id) or
       exists(select 1 from public.climbing_entity_state
              where facts->>'parentId'=proposal.source_id) or
       exists(select 1 from public.climbing_route_ticks
              where route_id=proposal.source_id) or
       exists(select 1 from public.climbing_topo_drafts
              where route_id=proposal.source_id)
       then raise exception 'Source has unresolved dependencies or existing alias';end if;
    insert into public.climbing_identity_aliases(
      source_id,target_id,entity_kind,source_version,target_name,target_path,merge_id)
      values(proposal.source_id,proposal.target_id,proposal.entity_kind,
        proposal.source_version,p_verified_target_name,p_verified_target_path,proposal.id);
  end if;
  update public.climbing_identity_merges set status=p_decision,
    reviewer_id=reviewer,reviewer_note=p_reason,reviewed_at=now(),
    target_name=case when p_decision='approved' then p_verified_target_name else null end,
    target_path=case when p_decision='approved' then p_verified_target_path else null end
    where id=p_merge_id;
  insert into public.climbing_identity_merge_events(
    merge_id,event,before_status,after_status,source_version,actor_id,
    source_snapshot,canonical_snapshot,reason)
    values(proposal.id,p_decision,'pending',p_decision,proposal.source_version,
      reviewer,case when p_decision='approved' then source_row.facts else null end,
      case when p_decision='approved' then jsonb_build_object(
        'id',proposal.target_id,'name',p_verified_target_name,
        'path',p_verified_target_path,'kind',proposal.entity_kind) else null end,
      p_reason);
  return p_decision;
end;
$$;
revoke all on function public.review_climbing_identity_merge(uuid,text,text,integer,text,text,text)
  from public,anon,authenticated;
grant execute on function public.review_climbing_identity_merge(uuid,text,text,integer,text,text,text)
  to authenticated;

create or replace function public.revert_climbing_identity_merge(
  p_merge_id uuid,p_reason text,p_expected_source_version integer
) returns text language plpgsql security definer set search_path=''
as $$
declare
  reviewer uuid:=auth.uid();
  proposal public.climbing_identity_merges%rowtype;
  source_row public.climbing_entity_state%rowtype;
begin
  if reviewer is null or
     (auth.jwt()->'app_metadata'->>'cimabecco_role')<>'admin' or
     (auth.jwt()->'app_metadata'->>'cimabecco_owner')<>'true'
    then raise exception 'Owner moderator role required';end if;
  if p_reason is null or char_length(btrim(p_reason))<30 or char_length(p_reason)>1600
     or p_expected_source_version is null or p_expected_source_version<1
    then raise exception 'A documented rollback and known source revision are required';end if;
  select * into proposal from public.climbing_identity_merges where id=p_merge_id for update;
  if not found or proposal.status<>'approved' or
     proposal.source_version<>p_expected_source_version
    then raise exception 'Only the current approved merge can be reverted';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(proposal.source_id,0));
  select * into source_row from public.climbing_entity_state
    where entity_id=proposal.source_id for share;
  if not found then raise exception 'Original community source snapshot missing';end if;
  delete from public.climbing_identity_aliases where source_id=proposal.source_id
    and merge_id=proposal.id;
  if not found then raise exception 'Canonical alias missing: manual review required';end if;
  update public.climbing_identity_merges
    set status='reverted',reviewer_id=reviewer,reviewer_note=p_reason,reviewed_at=now()
    where id=proposal.id;
  insert into public.climbing_identity_merge_events(
    merge_id,event,before_status,after_status,source_version,actor_id,
    source_snapshot,canonical_snapshot,reason)
    values(proposal.id,'reverted','approved','reverted',proposal.source_version,reviewer,
      source_row.facts,
      jsonb_build_object('id',proposal.target_id,'name',proposal.target_name,
        'path',proposal.target_path,'kind',proposal.entity_kind),p_reason);
  return 'reverted';
end;
$$;
revoke all on function public.revert_climbing_identity_merge(uuid,text,integer)
  from public,anon,authenticated;
grant execute on function public.revert_climbing_identity_merge(uuid,text,integer)
  to authenticated;

comment on table public.climbing_identity_merges is
  'Owner-review identity merge proposals. Only community-to-vetted-G1 overlay; source Atlas untouched.';
comment on table public.climbing_identity_aliases is
  'Public, non-PII reversible alias projection. Its source entity remains immutable and recoverable.';
comment on table public.climbing_identity_merge_events is
  'Admin-only append-only audit of all merge approval/rejection/rollback transitions.';
