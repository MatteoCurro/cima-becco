begin;
create table public.cima_climbing_photos (
 id uuid primary key, site_id text not null check(length(site_id) between 4 and 200),
 owner_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null unique, caption text not null default '' check(length(caption)<=300),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 rights_confirmed_at timestamptz not null default now(),created_at timestamptz not null default now(),
 check(storage_path=owner_id::text||'/'||id::text||'.jpg')
);
create index cima_climbing_photos_site_status on public.cima_climbing_photos(site_id,status,created_at desc);
alter table public.cima_climbing_photos enable row level security;
revoke all on public.cima_climbing_photos from public,anon,authenticated;
grant select on public.cima_climbing_photos to anon,authenticated;
grant delete on public.cima_climbing_photos to authenticated;
grant update(status) on public.cima_climbing_photos to authenticated;
create policy climbing_photo_read on public.cima_climbing_photos for select to anon,authenticated using (status='approved' or owner_id=(select auth.uid()) or exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create policy climbing_photo_delete on public.cima_climbing_photos for delete to authenticated using (owner_id=(select auth.uid()));
create policy climbing_photo_review on public.cima_climbing_photos for update to authenticated using (exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid()))) with check (exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('community-climbing-photos','community-climbing-photos',false,2097152,array['image/jpeg']);
create policy climbing_photo_object_read on storage.objects for select to anon,authenticated using (bucket_id='community-climbing-photos' and exists(select 1 from public.cima_climbing_photos p where p.storage_path=name));
create policy climbing_photo_object_delete on storage.objects for delete to authenticated using (bucket_id='community-climbing-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create table cima_social_private.climbing_photo_attempts(owner_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default now());
alter table cima_social_private.climbing_photo_attempts enable row level security;
revoke all on cima_social_private.climbing_photo_attempts from public,anon,authenticated;
create index climbing_photo_attempts_owner on cima_social_private.climbing_photo_attempts(owner_id,created_at desc);
create function public.cima_climbing_photo_reserve(p_user uuid,p_site text,p_id uuid,p_caption text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_user is null or p_id is null or p_site is null or p_caption is null or length(p_caption)>300 then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,7));
 if not exists(select 1 from public.cima_atlas_entities e where e.atlas_id=p_site and e.kind='climbing_crag' and e.publication_state='published') and not exists(select 1 from public.climbing_entity_state e where e.entity_id=p_site and e.entity_kind='site' and e.entity_id like 'community:site:%') then return false; end if;
 if (select count(*) from cima_social_private.climbing_photo_attempts where owner_id=p_user and created_at>now()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from public.cima_climbing_photos where site_id=p_site and status in ('pending','approved'))>=100 then return false; end if;
 insert into cima_social_private.climbing_photo_attempts(owner_id) values(p_user);
 insert into public.cima_climbing_photos(id,site_id,owner_id,storage_path,caption) values(p_id,p_site,p_user,p_user::text||'/'||p_id::text||'.jpg',p_caption);
 return true;
end $$;
revoke all on function public.cima_climbing_photo_reserve(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.cima_climbing_photo_reserve(uuid,text,uuid,text) to service_role;
create function public.cima_climbing_public_people(p_routes text[]) returns table(display_name text,avatar_path text) language plpgsql volatile security definer set search_path='' as $$
begin
 perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
 if p_routes is null or cardinality(p_routes)>2000 then return; end if;
 return query select distinct p.display_name,pr.avatar_path from public.climbing_route_ticks t join public.cima_public_profiles p on p.user_id=t.user_id and p.is_public join public.profiles pr on pr.id=t.user_id where t.profile_public and t.route_id=any(p_routes) order by p.display_name limit 24;
end $$;
revoke all on function public.cima_climbing_public_people(text[]) from public,anon,authenticated;
grant execute on function public.cima_climbing_public_people(text[]) to anon,authenticated;
commit;
