begin;
alter table public.cima_climbing_topo_published add column contributor_id uuid references auth.users(id) on delete cascade;
revoke select on public.cima_climbing_topo_published from public,anon,authenticated;
grant select(photo_id,route_id,path,created_at) on public.cima_climbing_topo_published to anon,authenticated;
create or replace function public.cima_review_climbing_topo(p_owner uuid,p_route text,p_photo uuid,p_revision integer,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
declare d public.climbing_topo_drafts%rowtype; filename text;
begin
 if auth.uid() is null or not exists(select 1 from public.cima_admins a where a.user_id=auth.uid()) then raise exception 'not authorized'; end if;
 if p_decision not in ('approved','rejected') or p_revision<1 then raise exception 'invalid decision'; end if;
 filename='community-'||p_photo::text||'.jpg';
 select * into d from public.climbing_topo_drafts where user_id=p_owner and route_id=p_route and commons_file=filename for update;
 if not found or d.topo_revision<>p_revision then raise exception 'draft changed'; end if;
 if not exists(select 1 from public.cima_climbing_photos p where p.id=p_photo and p.status='approved') then raise exception 'photo not approved'; end if;
 if not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=p_route and e.kind='climbing_route' and e.publication_state='published') then raise exception 'route not published'; end if;
 insert into public.cima_climbing_topo_reviews(owner_id,route_id,commons_file,revision,decision,reviewer_id) values(p_owner,p_route,filename,p_revision,p_decision,auth.uid());
 if p_decision='approved' then
   insert into public.cima_climbing_topo_published(photo_id,route_id,path,contributor_id) values(p_photo,p_route,d.path,p_owner)
   on conflict(photo_id,route_id) do update set path=excluded.path,contributor_id=excluded.contributor_id,created_at=now();
 end if;
 return true;
end $$;
commit;
