begin;
alter function public.submit_climbing_contribution(text,text,text,jsonb,text,text,integer) rename to cima_submit_climbing_contribution_pending;
revoke all on function public.cima_submit_climbing_contribution_pending(text,text,text,jsonb,text,text,integer) from public,anon,authenticated;
create function public.submit_climbing_contribution(p_entity_id text,p_kind text,p_action text,p_patch jsonb,p_source_url text default null,p_note text default '',p_expected_version integer default 0) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cid uuid; c public.climbing_contributions%rowtype; previous jsonb; next_facts jsonb; ver integer; parent text;
begin
 if uid is null or not exists(select 1 from auth.users u where u.id=uid and not u.is_anonymous) then raise exception 'Registered account required'; end if;
 if p_action='create' and p_kind<>'site' then
   parent:=p_patch->>'parentId';
   if not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=parent and e.kind in ('climbing_crag','climbing_sector') and e.publication_state='published') and not exists(select 1 from public.climbing_entity_state e where e.entity_id=parent and e.entity_kind in ('site','sector','subsector') and coalesce(e.facts->>'__withdrawn','false')<>'true') then raise exception 'Parent not available'; end if;
 elsif p_action in ('edit','claim') then
   if not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=p_entity_id and e.kind=case when p_kind='site' then 'climbing_crag' when p_kind in ('sector','subsector') then 'climbing_sector' else 'climbing_route' end and e.publication_state='published') and not exists(select 1 from public.climbing_entity_state e where e.entity_id=p_entity_id and e.entity_kind=p_kind and coalesce(e.facts->>'__withdrawn','false')<>'true') then raise exception 'Entity not available'; end if;
 end if;
 cid:=public.cima_submit_climbing_contribution_pending(p_entity_id,p_kind,p_action,p_patch,p_source_url,p_note,p_expected_version);
 if p_action='claim' then return cid; end if;
 select * into c from public.climbing_contributions where id=cid;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c.entity_id,0));
 select facts,version into previous,ver from public.climbing_entity_state where entity_id=c.entity_id for update;
 previous:=coalesce(previous,'{}'::jsonb);ver:=coalesce(ver,0);
 if ver<>c.base_version then raise exception 'Entity changed; reload'; end if;
 next_facts:=previous||c.patch;
 insert into public.climbing_entity_state(entity_id,entity_kind,version,facts,last_contribution_id) values(c.entity_id,c.entity_kind,ver+1,next_facts,cid)
 on conflict(entity_id) do update set version=excluded.version,facts=excluded.facts,last_contribution_id=excluded.last_contribution_id,updated_at=now();
 insert into public.climbing_entity_revisions(entity_id,entity_kind,version,contribution_id,change_type,previous_facts,next_facts,author_id,reason) values(c.entity_id,c.entity_kind,ver+1,cid,'approve',previous,next_facts,uid,'Pubblicazione automatica community');
 update public.climbing_contributions set status='approved',review_note='Pubblicazione automatica',reviewed_at=now() where id=cid;
 insert into public.climbing_contribution_events(contribution_id,event,actor_id,detail) values(cid,'approved',uid,'Pubblicazione automatica community');
 insert into public.climbing_approved_credits(contribution_id,author_id,entity_id,entity_kind,action,version) values(cid,uid,c.entity_id,c.entity_kind,c.action,ver+1);
 return cid;
end $$;
revoke all on function public.submit_climbing_contribution(text,text,text,jsonb,text,text,integer) from public,anon,authenticated;
grant execute on function public.submit_climbing_contribution(text,text,text,jsonb,text,text,integer) to authenticated;
create function public.cima_revoke_climbing_contribution(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare c public.climbing_contributions%rowtype; st public.climbing_entity_state%rowtype; previous jsonb; snapshot jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.cima_admins a where a.user_id=auth.uid()) then raise exception 'not authorized'; end if;
 select * into c from public.climbing_contributions where id=p_id and status='approved' and action<>'claim' for update;
 if not found then raise exception 'Contribution not available'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(c.entity_id,0));
 select * into st from public.climbing_entity_state where entity_id=c.entity_id for update;
 if not found or st.last_contribution_id is distinct from c.id then raise exception 'Newer changes exist'; end if;
 select previous_facts into previous from public.climbing_entity_revisions where contribution_id=c.id order by version desc limit 1;
 snapshot:=case when c.action='create' then coalesce(previous,'{}'::jsonb)||'{"__withdrawn":true}'::jsonb else coalesce(previous,'{}'::jsonb) end;
 update public.climbing_entity_state set facts=snapshot,version=st.version+1,last_contribution_id=null,updated_at=now() where entity_id=c.entity_id;
 insert into public.climbing_entity_revisions(entity_id,entity_kind,version,change_type,previous_facts,next_facts,reviewer_id,reason) values(c.entity_id,c.entity_kind,st.version+1,'revert',st.facts,snapshot,auth.uid(),'Revoca amministrativa');
 update public.climbing_contributions set status='superseded',reviewer_id=auth.uid(),review_note='Revocata dall’amministrazione',reviewed_at=now() where id=c.id;
 delete from public.climbing_approved_credits where contribution_id=c.id;
 return true;
end $$;
revoke all on function public.cima_revoke_climbing_contribution(uuid) from public,anon,authenticated;
grant execute on function public.cima_revoke_climbing_contribution(uuid) to authenticated;
create table cima_social_private.climbing_topo_blocks(photo_id uuid not null references public.cima_climbing_photos(id) on delete cascade,route_id text not null,blocked_at timestamptz not null default now(),primary key(photo_id,route_id));
alter table cima_social_private.climbing_topo_blocks enable row level security;
revoke all on cima_social_private.climbing_topo_blocks from public,anon,authenticated;
create function public.cima_admin_live_climbing() returns table(id uuid,entity_id text,entity_kind text,action text,created_at timestamptz,can_revoke boolean) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.cima_admins a where a.user_id=auth.uid()) then raise exception 'not authorized'; end if;
 return query select c.id,c.entity_id,c.entity_kind,c.action,c.created_at,(s.last_contribution_id=c.id) from public.climbing_contributions c left join public.climbing_entity_state s on s.entity_id=c.entity_id where c.status='approved' and c.action<>'claim' and c.review_note='Pubblicazione automatica' order by c.created_at desc limit 100;
end $$;
revoke all on function public.cima_admin_live_climbing() from public,anon,authenticated;
grant execute on function public.cima_admin_live_climbing() to authenticated;
alter function public.save_climbing_topo_v2(text,text,text,jsonb,integer) rename to cima_save_climbing_topo_v2_draft;
revoke all on function public.cima_save_climbing_topo_v2_draft(text,text,text,jsonb,integer) from public,anon,authenticated;
create function public.save_climbing_topo_v2(p_route_id text,p_commons_file text,p_path text,p_document jsonb,p_expected_revision integer) returns integer language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); rev integer; pid uuid; existing uuid;
begin
 if uid is null or not exists(select 1 from auth.users u where u.id=uid and not u.is_anonymous) then raise exception 'Registered account required'; end if;
 rev:=public.cima_save_climbing_topo_v2_draft(p_route_id,p_commons_file,p_path,p_document,p_expected_revision);
 if p_commons_file ~ '^community-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then
   pid:=substring(p_commons_file from 11 for 36)::uuid;
   if not exists(select 1 from public.cima_climbing_photos p where p.id=pid and p.status='approved') then raise exception 'Photo not available'; end if;
   if not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=p_route_id and e.kind='climbing_route' and e.publication_state='published') then raise exception 'Route not available'; end if;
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
create function public.cima_revoke_climbing_topo(p_photo uuid,p_route text) returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or not exists(select 1 from public.cima_admins a where a.user_id=auth.uid()) then raise exception 'not authorized'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_photo::text||p_route,8));
 delete from public.cima_climbing_topo_published where photo_id=p_photo and route_id=p_route;
 get diagnostics n=row_count;
 if n=1 then insert into cima_social_private.climbing_topo_blocks(photo_id,route_id) values(p_photo,p_route) on conflict do nothing; end if;
 return n=1;
end $$;
revoke all on function public.cima_revoke_climbing_topo(uuid,text) from public,anon,authenticated;
grant execute on function public.cima_revoke_climbing_topo(uuid,text) to authenticated;
create or replace function cima_gallery_private.require_admin(p_atlas_id text) returns void language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or not (cima_org_private.is_admin() or exists(select 1 from public.cima_org_assignments a join auth.users u on u.id=a.user_id where a.kind='gym' and a.atlas_id=p_atlas_id and a.user_id=auth.uid() and a.role='manager' and a.revoked_at is null and a.valid_from<=now() and (a.valid_until is null or a.valid_until>now()) and not u.is_anonymous)) then raise exception 'authorized manager required' using errcode='42501'; end if;
 if not exists(select 1 from public.cima_org_targets t where t.kind='gym' and t.atlas_id=p_atlas_id and t.active) then raise exception 'active gym not found' using errcode='22023'; end if;
end $$;
create or replace function public.cima_climbing_photo_reserve(p_user uuid,p_site text,p_id uuid,p_caption text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_id is null or p_site is null or p_caption is null or length(p_caption)>300 then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,7));
 if not exists(select 1 from public.cima_atlas_entities e where e.publication_state='published' and ((e.atlas_id=p_site and e.kind='climbing_crag') or ('atlas|'||e.kind||'|'||e.atlas_id=p_site))) and not exists(select 1 from public.climbing_entity_state e where e.entity_id=p_site and e.entity_kind='site' and e.entity_id like 'community:site:%' and coalesce(e.facts->>'__withdrawn','false')<>'true') then return false; end if;
 if (select count(*) from cima_social_private.climbing_photo_attempts where owner_id=p_user and created_at>now()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from public.cima_climbing_photos where site_id=p_site and status in ('pending','approved'))>=100 then return false; end if;
 insert into cima_social_private.climbing_photo_attempts(owner_id) values(p_user);
 insert into public.cima_climbing_photos(id,site_id,owner_id,storage_path,caption) values(p_id,p_site,p_user,p_user::text||'/'||p_id::text||'.jpg',p_caption);
 return true;
end $$;
update public.cima_community_track_photos p set status='approved' where p.status='pending' and exists(select 1 from storage.objects o where o.bucket_id='community-track-photos' and o.name=p.storage_path);
update public.cima_climbing_photos p set status='approved' where p.status='pending' and exists(select 1 from storage.objects o where o.bucket_id='community-climbing-photos' and o.name=p.storage_path);
commit;
