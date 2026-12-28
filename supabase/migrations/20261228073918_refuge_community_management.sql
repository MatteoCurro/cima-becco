begin;
-- Rifugi use the same verified-account claims and scoped assignments as gyms.
alter table public.cima_org_targets drop constraint cima_org_targets_kind_check;
alter table public.cima_org_targets drop constraint cima_org_targets_check;
alter table public.cima_org_targets add constraint cima_org_targets_kind_check check (kind in ('gym','cai','refuge'));
alter table public.cima_org_targets add constraint cima_org_targets_check check (
  case kind when 'gym' then atlas_id ~ '^it-gym-[0-9]+$'
  when 'cai' then atlas_id ~ '^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$'
  when 'refuge' then atlas_id ~ '^(osm:(node|way|relation):[1-9][0-9]*|cai:[1-9][0-9]*)$'
  else false end);

-- Only an existing published canonical record can become a claim target.
create function cima_org_private.ensure_refuge_target(p_atlas_id text)
returns boolean language plpgsql security definer set search_path='' as $$
declare e record; v_slug text;
begin
  if auth.uid() is null or not exists(select 1 from auth.users u where u.id=auth.uid()
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then
    raise exception 'verified account required' using errcode='42501';
  end if;
  select atlas_id,display_name,path into e from public.cima_atlas_entities
    where kind='refuge' and atlas_id=p_atlas_id and publication_state='published';
  if not found or e.atlas_id !~ '^(osm:(node|way|relation):[1-9][0-9]*|cai:[1-9][0-9]*)$'
    or e.path !~ '^/rifugi/[a-z0-9]+(-[a-z0-9]+)*/$' or length(e.display_name)>200 then return false; end if;
  v_slug:=split_part(e.path,'/',3);
  insert into public.cima_org_targets(kind,atlas_id,slug,display_name,active)
    values('refuge',e.atlas_id,v_slug,e.display_name,true)
    on conflict(kind,atlas_id) do nothing;
  return exists(select 1 from public.cima_org_targets t where t.kind='refuge' and t.atlas_id=e.atlas_id and t.active);
end $$;
revoke all on function cima_org_private.ensure_refuge_target(text) from public,anon;
grant execute on function cima_org_private.ensure_refuge_target(text) to authenticated;
create function public.cima_org_ensure_refuge_target(p_atlas_id text)
returns boolean language sql security invoker set search_path='' as $$
 select cima_org_private.ensure_refuge_target(p_atlas_id);
$$;
revoke all on function public.cima_org_ensure_refuge_target(text) from public,anon;
grant execute on function public.cima_org_ensure_refuge_target(text) to authenticated;

-- Manager declarations are separate from canonical Atlas facts. A revoked or
-- expired assignment immediately removes its declarations from public view.
create table public.cima_refuge_services (
  kind text not null default 'refuge' check(kind='refuge'),
  atlas_id text not null,
  service text not null check(service in ('meals','wifi','showers','cardPayments','electricity','kitchen','pets','accessibility','defibrillator','waterAvailableReported','drinkingWater','hotWater','mobileSignal','accessibleToilets','outsideWater','sleepingBagLiner','solarPower','hydropower','generatorPower')),
  available boolean not null,
  assignment_id uuid not null references public.cima_org_assignments(id) on delete cascade,
  updated_by uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(atlas_id,service),
  foreign key(kind,atlas_id) references public.cima_org_targets(kind,atlas_id)
);
alter table public.cima_refuge_services enable row level security;
revoke all on public.cima_refuge_services from public,anon,authenticated;
grant select(kind,atlas_id,service,available,updated_at) on public.cima_refuge_services to anon,authenticated;
-- A dedicated schema exposes only the narrow predicate required by policies.
create schema cima_refuge_policy_private;
revoke all on schema cima_refuge_policy_private from public,anon,authenticated;
grant usage on schema cima_refuge_policy_private to anon,authenticated;
create function cima_refuge_policy_private.refuge_service_assignment(p_assignment uuid,p_atlas_id text,p_user uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.cima_org_assignments a join public.cima_org_targets t
   on (t.kind,t.atlas_id)=(a.kind,a.atlas_id)
   where a.id=p_assignment and a.kind='refuge' and a.atlas_id=p_atlas_id and t.active
   and a.role in ('manager','editor') and a.revoked_at is null and a.valid_from<=now()
   and (a.valid_until is null or a.valid_until>now()) and (p_user is null or a.user_id=p_user));
$$;
revoke all on function cima_refuge_policy_private.refuge_service_assignment(uuid,text,uuid) from public;
grant execute on function cima_refuge_policy_private.refuge_service_assignment(uuid,text,uuid) to anon,authenticated;
create policy refuge_services_read on public.cima_refuge_services for select to anon,authenticated
 using (cima_refuge_policy_private.refuge_service_assignment(assignment_id,atlas_id,null));
-- Writes are scoped to a confirmed account and its current assignment. The
-- RPC can replace stale declarations from an earlier, revoked assignment.
create function cima_org_private.set_refuge_service(p_atlas_id text,p_service text,p_available boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_assignment uuid; v_user uuid:=auth.uid();
begin
  if v_user is null or not exists(select 1 from auth.users u where u.id=v_user
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then
    raise exception 'verified account required' using errcode='42501'; end if;
  select a.id into v_assignment from public.cima_org_assignments a
    where a.user_id=v_user and a.kind='refuge' and a.atlas_id=p_atlas_id
    and cima_refuge_policy_private.refuge_service_assignment(a.id,a.atlas_id,v_user)
    order by case a.role when 'manager' then 0 else 1 end limit 1;
  if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  if p_service is null or p_service not in ('meals','wifi','showers','cardPayments','electricity','kitchen','pets','accessibility','defibrillator','waterAvailableReported','drinkingWater','hotWater','mobileSignal','accessibleToilets','outsideWater','sleepingBagLiner','solarPower','hydropower','generatorPower') then
    raise exception 'invalid service' using errcode='22023'; end if;
  if p_available is null then
    delete from public.cima_refuge_services where atlas_id=p_atlas_id and service=p_service;
  else
    insert into public.cima_refuge_services(atlas_id,service,available,assignment_id,updated_by)
      values(p_atlas_id,p_service,p_available,v_assignment,v_user)
      on conflict(atlas_id,service) do update set available=excluded.available,
        assignment_id=excluded.assignment_id,updated_by=excluded.updated_by;
  end if;
end $$;
revoke all on function cima_org_private.set_refuge_service(text,text,boolean) from public,anon;
grant execute on function cima_org_private.set_refuge_service(text,text,boolean) to authenticated;
create function public.cima_org_set_refuge_service(p_atlas_id text,p_service text,p_available boolean)
returns void language sql security invoker set search_path='' as $$
 select cima_org_private.set_refuge_service(p_atlas_id,p_service,p_available);
$$;
revoke all on function public.cima_org_set_refuge_service(text,text,boolean) from public,anon;
grant execute on function public.cima_org_set_refuge_service(text,text,boolean) to authenticated;
create function cima_org_private.refuge_service_timestamp() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=now(); return new; end $$;
create trigger refuge_service_timestamp before insert or update on public.cima_refuge_services
 for each row execute function cima_org_private.refuge_service_timestamp();
-- Community submissions are private until an editor reviews them. They do
-- not overwrite Atlas facts, GPX, or published entities.
create table public.cima_community_suggestions (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('refuge','bivouac','gym','summit','lake','pass','ferrata','trail','trekking','settlement','other')),
 name text not null check(length(btrim(name)) between 3 and 150),
 latitude numeric, longitude numeric,
 note text not null default '' check(length(note)<=1200),
 status text not null default 'pending' check(status in ('pending','processed','rejected')),
 created_at timestamptz not null default now(), reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 check((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between 35 and 49 and longitude between 5 and 20))
);
create index cima_community_suggestions_author on public.cima_community_suggestions(author_id,created_at desc);
create index cima_community_suggestions_queue on public.cima_community_suggestions(status,created_at);
alter table public.cima_community_suggestions enable row level security;
revoke all on public.cima_community_suggestions from public,anon,authenticated;
grant select on public.cima_community_suggestions to authenticated;
create policy suggestions_read on public.cima_community_suggestions for select to authenticated
 using(author_id=(select auth.uid()) or (select cima_org_private.is_admin()));
create function cima_org_private.submit_community_suggestion(p_kind text,p_name text,p_latitude numeric,p_longitude numeric,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
 if v_user is null or not exists(select 1 from auth.users u where u.id=v_user
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then
  raise exception 'verified account required' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text,781));
 if (select count(*) from public.cima_community_suggestions where author_id=v_user and created_at>now()-interval '1 day')>=20 then
  raise exception 'daily contribution limit reached' using errcode='22023';end if;
 insert into public.cima_community_suggestions(author_id,kind,name,latitude,longitude,note)
 values(v_user,p_kind,btrim(p_name),p_latitude,p_longitude,coalesce(btrim(p_note),'')) returning id into v_id;
 return v_id;
end $$;
revoke all on function cima_org_private.submit_community_suggestion(text,text,numeric,numeric,text) from public,anon;
grant execute on function cima_org_private.submit_community_suggestion(text,text,numeric,numeric,text) to authenticated;
create function public.cima_submit_community_suggestion(p_kind text,p_name text,p_latitude numeric,p_longitude numeric,p_note text)
returns uuid language sql security invoker set search_path='' as $$
 select cima_org_private.submit_community_suggestion(p_kind,p_name,p_latitude,p_longitude,p_note);
$$;
revoke all on function public.cima_submit_community_suggestion(text,text,numeric,numeric,text) from public,anon;
grant execute on function public.cima_submit_community_suggestion(text,text,numeric,numeric,text) to authenticated;
create function cima_org_private.review_community_suggestion(p_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501';end if;
 if p_status is null or p_status not in ('processed','rejected') then raise exception 'invalid status' using errcode='22023';end if;
 update public.cima_community_suggestions set status=p_status,reviewed_at=now(),reviewed_by=auth.uid() where id=p_id and status='pending';
 return found;
end $$;
revoke all on function cima_org_private.review_community_suggestion(uuid,text) from public,anon;
grant execute on function cima_org_private.review_community_suggestion(uuid,text) to authenticated;
create function public.cima_review_community_suggestion(p_id uuid,p_status text)
returns boolean language sql security invoker set search_path='' as $$
 select cima_org_private.review_community_suggestion(p_id,p_status);
$$;
revoke all on function public.cima_review_community_suggestion(uuid,text) from public,anon;
grant execute on function public.cima_review_community_suggestion(uuid,text) to authenticated;
commit;
