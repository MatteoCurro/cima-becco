begin;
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
     if not exists(select 1 from public.climbing_entity_state e where e.entity_id=community_id and e.entity_kind='route' and e.facts->>'parentId'=photo_site and coalesce(e.facts->>'__withdrawn','false')<>'true') then raise exception 'Community route not available at this crag'; end if;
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
drop policy climbing_topo_published_read on public.cima_climbing_topo_published;
create policy climbing_topo_published_read on public.cima_climbing_topo_published for select to anon,authenticated using (
 exists(select 1 from public.cima_climbing_photos p where p.id=photo_id and p.status='approved')
 and (route_id !~ '^cragguide:community:route:' or exists(select 1 from public.climbing_entity_state e where e.entity_id=substring(route_id from 11) and e.entity_kind='route' and coalesce(e.facts->>'__withdrawn','false')<>'true'))
);
commit;
