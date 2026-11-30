-- M5 follow-up: canonical IDs in real 22,888-row G1 include
-- cragguide:/crags/<site>/<sector>; keep the strict route-style form too.
-- This is additive; no rows exist to backfill or mutate.
alter table public.climbing_identity_merges
  drop constraint climbing_identity_merges_target_id_check;
alter table public.climbing_identity_merges
  add constraint climbing_identity_merges_target_id_check
  check(target_id ~ '^cragguide:(/crags/[a-z0-9-]+(/[a-z0-9-]+)*|[a-z0-9:_-]+)$');
alter table public.climbing_identity_aliases
  drop constraint climbing_identity_aliases_target_id_check;
alter table public.climbing_identity_aliases
  add constraint climbing_identity_aliases_target_id_check
  check(target_id ~ '^cragguide:(/crags/[a-z0-9-]+(/[a-z0-9-]+)*|[a-z0-9:_-]+)$');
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
     p_target_id is null or p_target_id !~ '^cragguide:(/crags/[a-z0-9-]+(/[a-z0-9-]+)*|[a-z0-9:_-]+)$'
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


