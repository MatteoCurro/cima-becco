-- Keep the crag key used by gallery thumbnails. A sector is optional for older photographs.
alter table public.cima_climbing_photos add column sector_id text;

create function cima_social_private.wall_crag(subject text) returns text
language sql stable set search_path='' as $$
  with recursive ancestry(id,depth) as (
    select subject,0 union all
    select s.facts->>'parentId',depth+1 from ancestry a
    join public.climbing_entity_state s on s.entity_id=a.id
    where depth<6 and s.entity_kind in ('sector','subsector','route')
    and coalesce(s.facts->>'__withdrawn','false')<>'true'
  ), roots(id) as (
    select s.entity_id from ancestry a join public.climbing_entity_state s on s.entity_id=a.id
    where s.entity_kind='site' and coalesce(s.facts->>'__withdrawn','false')<>'true'
    union
    select root.atlas_id from ancestry a join public.cima_atlas_entities e on e.atlas_id=a.id
    join public.cima_atlas_entities root on root.path='/falesie/'||split_part(e.path,'/',3)||'/'
    where e.kind in ('climbing_crag','climbing_sector','climbing_route') and root.kind='climbing_crag'
    and e.publication_state='published' and root.publication_state='published'
  ) select id from roots limit 1
$$;
revoke all on function cima_social_private.wall_crag(text) from public,anon,authenticated;

create function public.cima_wall_photo_reserve(p_user uuid,p_site text,p_id uuid,p_caption text,p_sector text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_sector is not null and cima_social_private.wall_crag(p_sector) is distinct from p_site then return false; end if;
  if not public.cima_climbing_photo_reserve(p_user,p_site,p_id,p_caption) then return false; end if;
  if p_sector is not null then update public.cima_climbing_photos set sector_id=p_sector where id=p_id; end if;
  return true;
end $$;
revoke all on function public.cima_wall_photo_reserve(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cima_wall_photo_reserve(uuid,text,uuid,text,text) to service_role;

create function public.cima_wall_caption(p_photo uuid,p_caption text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_caption is null or length(p_caption)>300 then raise exception 'Invalid caption'; end if;
  update public.cima_climbing_photos set caption=trim(p_caption) where id=p_photo and owner_id=auth.uid();
  if not found then raise exception 'Photo not available'; end if;
end $$;
revoke all on function public.cima_wall_caption(uuid,text) from public,anon,authenticated;
grant execute on function public.cima_wall_caption(uuid,text) to authenticated;

create or replace function public.save_climbing_topo_v2(p_route_id text,p_commons_file text,p_path text,p_document jsonb,p_expected_revision integer) returns integer language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); rev integer; pid uuid; existing uuid; photo_site text; community_id text;
begin
 if uid is null or not exists(select 1 from auth.users u where u.id=uid and not u.is_anonymous) then raise exception 'Registered account required'; end if;
 rev:=public.cima_save_climbing_topo_v2_draft(p_route_id,p_commons_file,p_path,p_document,p_expected_revision);
 if p_commons_file ~ '^community-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
   pid:=substring(p_commons_file from 11 for 36)::uuid;
   select p.site_id into photo_site from public.cima_climbing_photos p where p.id=pid and p.status='approved';
   if photo_site is null then raise exception 'Photo not available'; end if;
   if p_route_id ~ '^cragguide:community:route:[0-9a-f-]{36}$' then
     community_id:=substring(p_route_id from 11);
     if not exists(select 1 from public.climbing_entity_state e where e.entity_id=community_id and e.entity_kind='route' and cima_social_private.wall_crag(e.facts->>'parentId')=photo_site and coalesce(e.facts->>'__withdrawn','false')<>'true') then raise exception 'Community route not available at this crag'; end if;
   elsif not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=p_route_id and e.kind='climbing_route' and e.publication_state='published') then raise exception 'Route not available'; end if;
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(pid::text||p_route_id,8));
   if exists(select 1 from cima_social_private.climbing_topo_blocks b where b.photo_id=pid and b.route_id=p_route_id) then raise exception 'Line withdrawn by moderator'; end if;
   select contributor_id into existing from public.cima_climbing_topo_published where photo_id=pid and route_id=p_route_id for update;
   if found and existing is distinct from uid then raise exception 'Another user already published this line'; end if;
   insert into public.cima_climbing_topo_published(photo_id,route_id,path,contributor_id) values(pid,p_route_id,p_path,uid)
     on conflict(photo_id,route_id) do update set path=excluded.path,contributor_id=excluded.contributor_id,created_at=now();
 end if;
 return rev;
end $$;
revoke all on function public.save_climbing_topo_v2(text,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.save_climbing_topo_v2(text,text,text,jsonb,integer) to authenticated;

-- Return a receipt across lost responses and concurrent retries. Both creation and
-- line publication roll back together if the existing versioned writer rejects either.
create table cima_social_private.wall_save_requests(
  owner_id uuid not null references auth.users on delete cascade,
  request_id uuid not null, photo_id uuid not null references public.cima_climbing_photos on delete cascade,
  route_id text not null, revision integer not null, primary key(owner_id,request_id)
);
revoke all on cima_social_private.wall_save_requests from public,anon,authenticated;

create function public.cima_wall_save(p_request uuid,p_photo uuid,p_parent text,p_route text,
  p_name text,p_grade text,p_path text,p_document jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid(); site text; sector text; rid text:=p_route; cid uuid; rev integer;
  receipt cima_social_private.wall_save_requests%rowtype;
  filename text:='community-'||p_photo::text||'.jpg';
begin
  if uid is null or p_request is null then raise exception 'Sign-in required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||p_request::text,11));
  select * into receipt from cima_social_private.wall_save_requests where owner_id=uid and request_id=p_request;
  if found then
    if receipt.photo_id<>p_photo then raise exception 'Invalid request'; end if;
    return jsonb_build_object('route_id',receipt.route_id,'revision',receipt.revision);
  end if;
  select site_id,sector_id into strict site,sector from public.cima_climbing_photos where id=p_photo and status='approved';
  if rid is null then
    if length(trim(coalesce(p_name,''))) not between 3 and 150 or cima_social_private.wall_crag(p_parent) is distinct from site
      or (sector is not null and p_parent<>sector) then raise exception 'Invalid route or sector'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_parent||lower(trim(p_name)),12));
    if exists(select from public.climbing_entity_state where entity_kind='route' and facts->>'parentId'=p_parent
        and lower(trim(facts->>'name'))=lower(trim(p_name)) and coalesce(facts->>'__withdrawn','false')<>'true') then
      raise exception 'Route already exists'; end if;
    cid:=public.submit_climbing_contribution(null,'route','create',jsonb_strip_nulls(jsonb_build_object(
      'parentId',p_parent,'name',trim(p_name),'gradeReported',nullif(trim(p_grade),''),
      'gradeSystemReported',case when nullif(trim(p_grade),'') is not null then 'Francese' end)),null,'',0);
    select 'cragguide:'||entity_id into strict rid from public.climbing_contributions where id=cid;
  elsif cima_social_private.wall_crag(case when rid like 'cragguide:community:%' then substr(rid,11) else rid end) is distinct from site then
    raise exception 'Route not available at this crag';
  end if;
  rev:=public.save_climbing_topo_v2(rid,filename,p_path,p_document||jsonb_build_object('routeId',rid,'commonsFile',filename),p_revision);
  insert into cima_social_private.wall_save_requests values(uid,p_request,p_photo,rid,rev);
  return jsonb_build_object('route_id',rid,'revision',rev);
end $$;
revoke all on function public.cima_wall_save(uuid,uuid,text,text,text,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.cima_wall_save(uuid,uuid,text,text,text,text,text,jsonb,integer) to authenticated;

create function public.cima_my_wall_lines(p_photos uuid[]) returns table(photo_id uuid,route_id text)
language sql stable security definer set search_path='' as $$
  select l.photo_id,l.route_id from public.cima_climbing_topo_published l
  where l.contributor_id=auth.uid() and l.photo_id=any(p_photos)
$$;
revoke all on function public.cima_my_wall_lines(uuid[]) from public,anon,authenticated;
grant execute on function public.cima_my_wall_lines(uuid[]) to authenticated;

-- Fetch the small community overlay for the current dossier, including nested sectors.
create function public.cima_wall_catalog(p_parents text[],p_routes text[])
returns table(entity_id text,entity_kind text,version integer,facts jsonb)
language sql stable security invoker set search_path='' as $$
  with recursive parents(id) as (
    select unnest(p_parents)
    union
    select s.entity_id from parents p join public.climbing_entity_state s on s.facts->>'parentId'=p.id
    where s.entity_kind in ('sector','subsector') and coalesce(s.facts->>'__withdrawn','false')<>'true'
  ) select s.entity_id,s.entity_kind,s.version,s.facts from public.climbing_entity_state s
    where (s.facts->>'parentId' in (select id from parents) or s.entity_id=any(p_routes))
    and coalesce(s.facts->>'__withdrawn','false')<>'true'
$$;
revoke all on function public.cima_wall_catalog(text[],text[]) from public;
grant execute on function public.cima_wall_catalog(text[],text[]) to anon,authenticated;
