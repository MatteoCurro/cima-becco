-- Immutable-source Atlas + versioned community corrections (reviewed publication only).
-- Existing climbing_review_queue remains the private importer/editorial queue.
create table if not exists public.climbing_contributions (
 id uuid primary key default gen_random_uuid(),
 author_id uuid references auth.users(id) on delete set null,
 entity_id text not null,
 entity_kind text not null check(entity_kind in ('site','sector','subsector','route')),
 action text not null check(action in ('create','edit','claim')),
 patch jsonb not null default '{}'::jsonb check(jsonb_typeof(patch)='object'),
 source_url text,
 note text not null default '',
 base_version integer not null check(base_version>=0),
 status text not null default 'pending' check(status in ('pending','approved','rejected','superseded')),
 reviewer_id uuid references auth.users(id) on delete set null,
 review_note text,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 check(char_length(entity_id) between 8 and 130),
 check(char_length(note)<=1600),
 check(source_url is null or (source_url ~ '^https://[^[:space:]]+$' and length(source_url)<=700))
);
create index if not exists climbing_contributions_author_created_idx
 on public.climbing_contributions(author_id,created_at desc);
create index if not exists climbing_contributions_pending_idx
 on public.climbing_contributions(created_at) where status='pending';
create index if not exists climbing_contributions_entity_idx
 on public.climbing_contributions(entity_id,created_at desc);

create table if not exists public.climbing_entity_state (
 entity_id text primary key,
 entity_kind text not null check(entity_kind in ('site','sector','subsector','route')),
 version integer not null check(version>=1),
 facts jsonb not null default '{}'::jsonb check(jsonb_typeof(facts)='object'),
 last_contribution_id uuid references public.climbing_contributions(id),
 updated_at timestamptz not null default now()
);
create index if not exists climbing_entity_state_kind_idx
 on public.climbing_entity_state(entity_kind,updated_at desc);

create table if not exists public.climbing_entity_revisions (
 id bigint generated always as identity primary key,
 entity_id text not null,
 entity_kind text not null,
 version integer not null,
 contribution_id uuid references public.climbing_contributions(id),
 change_type text not null check(change_type in ('approve','revert')),
 previous_facts jsonb not null,
 next_facts jsonb not null,
 author_id uuid references auth.users(id) on delete set null,
 reviewer_id uuid references auth.users(id) on delete set null,
 reason text,
 created_at timestamptz not null default now(),
 unique(entity_id,version)
);
create index if not exists climbing_entity_revisions_entity_idx
 on public.climbing_entity_revisions(entity_id,version desc);
create index if not exists climbing_entity_revisions_author_idx
 on public.climbing_entity_revisions(author_id,created_at desc);

create table if not exists public.climbing_contribution_events (
 id bigint generated always as identity primary key,
 contribution_id uuid not null references public.climbing_contributions(id) on delete cascade,
 event text not null check(event in ('submitted','approved','rejected','conflict')),
 actor_id uuid references auth.users(id) on delete set null,
 detail text,
 created_at timestamptz not null default now()
);
create index if not exists climbing_contribution_events_fk_idx
 on public.climbing_contribution_events(contribution_id,id);

create table if not exists public.climbing_approved_credits (
 contribution_id uuid primary key references public.climbing_contributions(id) on delete cascade,
 author_id uuid references auth.users(id) on delete set null,
 entity_id text not null,
 entity_kind text not null,
 action text not null,
 version integer,
 created_at timestamptz not null default now()
);
create index if not exists climbing_approved_credits_author_idx on public.climbing_approved_credits(author_id,created_at desc);
create index if not exists climbing_approved_credits_entity_idx on public.climbing_approved_credits(entity_id,created_at desc);

alter table public.climbing_contributions enable row level security;
alter table public.climbing_entity_state enable row level security;
alter table public.climbing_entity_revisions enable row level security;
alter table public.climbing_contribution_events enable row level security;
alter table public.climbing_approved_credits enable row level security;

-- A proposal and its review evidence are visible ONLY to its author or server-authorized moderators.
create policy climbing_contributions_read_own_or_admin on public.climbing_contributions for select to authenticated
 using (author_id=(select auth.uid()) or (
 ((auth.jwt()->'app_metadata'->>'cimabecco_role')='admin')
 and ((auth.jwt()->'app_metadata'->>'cimabecco_owner')='true')));
create policy climbing_state_read_public on public.climbing_entity_state for select to anon,authenticated using (true);
create policy climbing_revisions_read_public on public.climbing_entity_revisions for select to anon,authenticated using (true);
create policy climbing_events_read_own_or_admin on public.climbing_contribution_events for select to authenticated
 using (exists(select 1 from public.climbing_contributions p
 where p.id=contribution_id and (
 p.author_id=(select auth.uid()) or (
 ((auth.jwt()->'app_metadata'->>'cimabecco_role')='admin')
 and ((auth.jwt()->'app_metadata'->>'cimabecco_owner')='true')))));
create policy climbing_credits_public_author on public.climbing_approved_credits for select to anon,authenticated
 using (author_id=(select auth.uid()) or
 exists(select 1 from public.cima_public_profiles pp
 where pp.user_id=author_id and pp.is_public=true) or (
 ((auth.jwt()->'app_metadata'->>'cimabecco_role')='admin')
 and ((auth.jwt()->'app_metadata'->>'cimabecco_owner')='true')));

revoke all on public.climbing_contributions,public.climbing_entity_state,
 public.climbing_entity_revisions,public.climbing_contribution_events,
 public.climbing_approved_credits from anon,authenticated;
grant select on public.climbing_contributions,public.climbing_contribution_events to authenticated;
grant select on public.climbing_entity_state,public.climbing_entity_revisions,
 public.climbing_approved_credits to anon,authenticated;

-- Only the reviewed patch goes into the public overlay; no imported G1 file gets rewritten.
create or replace function public.submit_climbing_contribution(
 p_entity_id text,p_kind text,p_action text,p_patch jsonb,
 p_source_url text default null,p_note text default '',
 p_expected_version integer default 0
) returns uuid language plpgsql security definer set search_path=''
as $$
declare user_id uuid:=auth.uid(); out_id uuid; target text; k text; v jsonb; current_version integer;
allowed text[]:=array['name','parentId','gradeReported','gradeSystemReported','lengthReportedM',
 'boltsCountReported','pitchesReported','rockTypeReported','boltingTypeReported','orientation',
 'exposure','routeType','routeDescription','routeHeightM','approachNotes','parkingNotes',
 'latitude','longitude','coordinateRole','topoNotes','accessNotes','claimRole'];
begin
 if user_id is null or p_kind not in ('site','sector','subsector','route')
 or p_action not in ('create','edit','claim') then raise exception 'Invalid contribution or login'; end if;
 if not exists(select 1 from public.profiles where id=user_id) then raise exception 'Profile not found'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or length(p_patch::text)>6500
 or p_expected_version is null or p_expected_version<0 then raise exception 'Invalid patch'; end if;
 if p_note is null or length(p_note)>1600 or
 (p_source_url is not null and (p_source_url !~ '^https://[^[:space:]]+$' or length(p_source_url)>700))
 then raise exception 'Invalid evidence'; end if;
 if (select count(*) from public.climbing_contributions
   where author_id=user_id and created_at>now()-interval '24 hours')>=30 then
   raise exception 'Daily proposal limit reached'; end if;
 for k,v in select key,value from jsonb_each(p_patch) loop
   if not(k=any(allowed)) then raise exception 'Unknown climbing fact %',k;end if;
   if jsonb_typeof(v) not in ('string','number','null') then raise exception 'Invalid fact type %',k;end if;
   if jsonb_typeof(v)='string' and length(v#>>'{}')>1400 then raise exception 'Fact too long';end if;
   if k in ('lengthReportedM','boltsCountReported','pitchesReported','routeHeightM',
            'latitude','longitude') and jsonb_typeof(v) not in ('number','null') then
        raise exception 'Expected numeric fact %',k;end if;
   if k in ('latitude','longitude') and jsonb_typeof(v)='number' and
      ((k='latitude' and (v::text)::numeric not between 35 and 49)
      or (k='longitude' and (v::text)::numeric not between 5 and 20)) then
      raise exception 'Coordinate outside the permitted area';end if;
   if k in ('lengthReportedM','boltsCountReported','pitchesReported','routeHeightM') and
      jsonb_typeof(v)='number' and (
        (v::text)::numeric<0 or (v::text)::numeric>2500 or
        (v::text)::numeric<>trunc((v::text)::numeric)) then
       raise exception 'Invalid length or count';end if;
 end loop;
 if p_action='claim' then
   if p_kind<>'route' or p_patch->>'claimRole'<>'route_setter'
     or (p_source_url is null and length(btrim(p_note))<30) then
      raise exception 'Route setter claims require verifiable evidence';end if;
 elsif p_patch ? 'claimRole' then raise exception 'Claim field outside a claim';end if;
 if p_action='create' then
   if p_patch->>'name' is null or length(btrim(p_patch->>'name'))<3 then
     raise exception 'New entity requires a name';end if;
   if p_kind<>'site' and coalesce(p_patch->>'parentId','')='' then
     raise exception 'New sector or route requires a parent ID';end if;
   if p_kind='site' and (
      jsonb_typeof(p_patch->'latitude')<>'number' or
      jsonb_typeof(p_patch->'longitude')<>'number') then
     raise exception 'New crag requires a geographic point';end if;
   target:='community:'||p_kind||':'||gen_random_uuid()::text;
   current_version:=0;
 else
   if p_entity_id is null or
     (p_entity_id !~ '^cragguide:[a-z0-9:_-]+$' and
      p_entity_id !~ '^community:(site|sector|subsector|route):[a-f0-9-]{36}$') then
      raise exception 'Unrecognized Atlas identity';end if;
   target:=p_entity_id;
   select version into current_version from public.climbing_entity_state where entity_id=target;
   current_version:=coalesce(current_version,0);
 end if;
 if p_expected_version<>current_version then raise exception 'Entity changed; reload before proposing an edit';end if;
 insert into public.climbing_contributions(author_id,entity_id,entity_kind,action,patch,source_url,note,base_version)
 values(user_id,target,p_kind,p_action,p_patch,p_source_url,p_note,p_expected_version)
 returning id into out_id;
 insert into public.climbing_contribution_events(contribution_id,event,actor_id)
 values(out_id,'submitted',user_id);
 return out_id;
end;
$$;
revoke all on function public.submit_climbing_contribution(text,text,text,jsonb,text,text,integer) from public,anon;
grant execute on function public.submit_climbing_contribution(text,text,text,jsonb,text,text,integer) to authenticated;

create or replace function public.review_climbing_contribution(
 p_id uuid,p_decision text,p_note text default ''
) returns integer language plpgsql security definer set search_path=''
as $$
declare reviewer uuid:=auth.uid(); proposal public.climbing_contributions%rowtype;
 old_state jsonb; next_state jsonb; v integer;
begin
 if reviewer is null or (auth.jwt()->'app_metadata'->>'cimabecco_role')<>'admin'
 or (auth.jwt()->'app_metadata'->>'cimabecco_owner')<>'true'
 then raise exception 'Moderator privilege required';end if;
 if p_decision not in ('approved','rejected') or p_note is null or length(p_note)>1600
 then raise exception 'Invalid decision';end if;
 select * into proposal from public.climbing_contributions where id=p_id for update;
 if not found or proposal.status<>'pending' then raise exception 'Proposal already reviewed or missing';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(proposal.entity_id,0));
 select facts,version into old_state,v from public.climbing_entity_state
 where entity_id=proposal.entity_id for update;
 old_state:=coalesce(old_state,'{}'::jsonb);v:=coalesce(v,0);
 if p_decision='approved' and proposal.action<>'claim' and proposal.base_version<>v then
  raise exception 'Stale proposal. Review against current entity version';end if;
 if p_decision='approved' and proposal.action<>'claim' then
   next_state:=old_state||proposal.patch;
   insert into public.climbing_entity_state(entity_id,entity_kind,version,facts,last_contribution_id)
   values(proposal.entity_id,proposal.entity_kind,v+1,next_state,proposal.id)
   on conflict(entity_id) do update set version=excluded.version,facts=excluded.facts,
     last_contribution_id=excluded.last_contribution_id,updated_at=now();
   insert into public.climbing_entity_revisions(
      entity_id,entity_kind,version,contribution_id,change_type,previous_facts,
      next_facts,author_id,reviewer_id,reason)
     values(proposal.entity_id,proposal.entity_kind,v+1,proposal.id,'approve',
            old_state,next_state,proposal.author_id,reviewer,p_note);
   v:=v+1;
 end if;
 update public.climbing_contributions set status=p_decision,reviewer_id=reviewer,
   review_note=p_note,reviewed_at=now() where id=p_id;
 insert into public.climbing_contribution_events(contribution_id,event,actor_id,detail)
 values(p_id,p_decision,reviewer,p_note);
 if p_decision='approved' then
   insert into public.climbing_approved_credits(contribution_id,author_id,entity_id,entity_kind,action,version)
   values(p_id,proposal.author_id,proposal.entity_id,proposal.entity_kind,proposal.action,
    case when proposal.action='claim' then null else v end);
 end if;
 return v;
end;
$$;
revoke all on function public.review_climbing_contribution(uuid,text,text) from public,anon;
grant execute on function public.review_climbing_contribution(uuid,text,text) to authenticated;

create or replace function public.revert_climbing_entity(
 p_entity_id text,p_target_version integer,p_reason text
) returns integer language plpgsql security definer set search_path=''
as $$
declare reviewer uuid:=auth.uid(); current_state public.climbing_entity_state%rowtype;
 snapshot jsonb;
begin
 if reviewer is null or (auth.jwt()->'app_metadata'->>'cimabecco_role')<>'admin'
 or (auth.jwt()->'app_metadata'->>'cimabecco_owner')<>'true'
 then raise exception 'Moderator privilege required';end if;
 if p_reason is null or length(trim(p_reason))<8 or length(p_reason)>1000
 then raise exception 'Revert requires a documented reason';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_entity_id,0));
 select * into current_state from public.climbing_entity_state where entity_id=p_entity_id for update;
 if not found or p_target_version<0 or p_target_version>=current_state.version
 then raise exception 'Invalid restoration version';end if;
 if p_target_version=0 then snapshot:='{}'::jsonb;
 else
 select next_facts into snapshot from public.climbing_entity_revisions
 where entity_id=p_entity_id and version=p_target_version;
 if snapshot is null then raise exception 'Missing target revision';end if;
 end if;
 update public.climbing_entity_state set version=current_state.version+1,
 facts=snapshot,last_contribution_id=null,updated_at=now() where entity_id=p_entity_id;
 insert into public.climbing_entity_revisions(entity_id,entity_kind,version,change_type,
  previous_facts,next_facts,reviewer_id,reason)
 values(p_entity_id,current_state.entity_kind,current_state.version+1,'revert',
 current_state.facts,snapshot,reviewer,p_reason);
 return current_state.version+1;
end;
$$;
revoke all on function public.revert_climbing_entity(text,integer,text) from public,anon;
grant execute on function public.revert_climbing_entity(text,integer,text) to authenticated;

comment on table public.climbing_entity_state is 'Read-only public projection of moderated community facts. The static G1 Atlas remains immutable.';
comment on table public.climbing_entity_revisions is 'Append-only, revertable entity state snapshots for every approved correction.';
