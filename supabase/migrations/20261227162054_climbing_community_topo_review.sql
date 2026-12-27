begin;
create policy climbing_topo_admin_read on public.climbing_topo_drafts for select to authenticated using (commons_file ~ '^community-[0-9a-f-]{36}\.jpg$' and exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create table public.cima_climbing_topo_reviews (
 owner_id uuid not null references auth.users(id) on delete cascade,route_id text not null,commons_file text not null,revision integer not null,
 decision text not null check(decision in ('approved','rejected')),reviewer_id uuid references auth.users(id) on delete set null,reviewed_at timestamptz not null default now(),
 primary key(owner_id,route_id,commons_file,revision)
);
alter table public.cima_climbing_topo_reviews enable row level security;
revoke all on public.cima_climbing_topo_reviews from public,anon,authenticated;
grant select on public.cima_climbing_topo_reviews to authenticated;
create policy climbing_topo_review_admin_read on public.cima_climbing_topo_reviews for select to authenticated using (exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create table public.cima_climbing_topo_published (
 photo_id uuid not null references public.cima_climbing_photos(id) on delete cascade,
 route_id text not null, path text not null check(length(path) between 7 and 16000),
 created_at timestamptz not null default now(),primary key(photo_id,route_id)
);
alter table public.cima_climbing_topo_published enable row level security;
revoke all on public.cima_climbing_topo_published from public,anon,authenticated;
grant select on public.cima_climbing_topo_published to anon,authenticated;
create policy climbing_topo_published_read on public.cima_climbing_topo_published for select to anon,authenticated using (exists(select 1 from public.cima_climbing_photos p where p.id=photo_id and p.status='approved'));
create function public.cima_review_climbing_topo(p_owner uuid,p_route text,p_photo uuid,p_revision integer,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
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
   insert into public.cima_climbing_topo_published(photo_id,route_id,path) values(p_photo,p_route,d.path)
   on conflict(photo_id,route_id) do update set path=excluded.path,created_at=now();
 end if;
 return true;
end $$;
revoke all on function public.cima_review_climbing_topo(uuid,text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.cima_review_climbing_topo(uuid,text,uuid,integer,text) to authenticated;
commit;
