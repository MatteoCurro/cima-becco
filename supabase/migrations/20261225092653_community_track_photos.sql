begin;
create table public.cima_community_track_photos(
 id uuid primary key,track_id uuid not null references public.cima_community_tracks(id) on delete no action deferrable initially deferred,
 owner_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null unique,segment_index integer not null check(segment_index between 0 and 21),
 point_index integer not null check(point_index between 0 and 499999),
 caption text not null default '' check(length(caption)<=300),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 rights_confirmed_at timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp(),
 check(storage_path=owner_id::text||'/'||id::text||'.jpg')
);
create index community_photo_track on public.cima_community_track_photos(track_id,created_at);
alter table public.cima_community_track_photos enable row level security;
revoke all on public.cima_community_track_photos from public,anon,authenticated;
grant select on public.cima_community_track_photos to anon,authenticated;
grant delete on public.cima_community_track_photos to authenticated;
grant update(status) on public.cima_community_track_photos to authenticated;
create policy track_photos_read on public.cima_community_track_photos for select to anon,authenticated using(owner_id=(select auth.uid()) or (status='approved' and exists(select 1 from public.cima_community_tracks t join public.cima_public_profiles p on p.user_id=t.owner_id and p.is_public where t.id=track_id and t.visible)));
create policy track_photos_admin_read on public.cima_community_track_photos for select to authenticated using(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create policy track_photos_delete on public.cima_community_track_photos for delete to authenticated using(owner_id=(select auth.uid()));
create policy track_photos_review on public.cima_community_track_photos for update to authenticated using(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid()))) with check(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('community-track-photos','community-track-photos',false,2097152,array['image/jpeg']) on conflict(id) do nothing;
create policy community_photo_read on storage.objects for select to anon,authenticated using(bucket_id='community-track-photos' and exists(select 1 from public.cima_community_track_photos p where p.storage_path=name));
create policy community_photo_delete on storage.objects for delete to authenticated using(bucket_id='community-track-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create table cima_social_private.photo_attempts(owner_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default clock_timestamp());
alter table cima_social_private.photo_attempts enable row level security;
revoke all on cima_social_private.photo_attempts from public,anon,authenticated;
create index community_photo_attempts_owner on cima_social_private.photo_attempts(owner_id,created_at desc);
create function public.cima_community_photo_reserve(p_user uuid,p_track uuid,p_id uuid,p_segment integer,p_point integer,p_caption text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,1));
 if not exists(select 1 from public.cima_community_tracks where id=p_track and owner_id=p_user) then return false; end if;
 if (select count(*) from cima_social_private.photo_attempts where owner_id=p_user and created_at>clock_timestamp()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from public.cima_community_track_photos where track_id=p_track)>=50 then return false; end if;
 insert into cima_social_private.photo_attempts(owner_id) values(p_user);
 insert into public.cima_community_track_photos(id,track_id,owner_id,storage_path,segment_index,point_index,caption)
 values(p_id,p_track,p_user,p_user::text||'/'||p_id::text||'.jpg',p_segment,p_point,p_caption);
 return true;
end $$;
revoke all on function public.cima_community_photo_reserve(uuid,uuid,uuid,integer,integer,text) from public,anon,authenticated;
grant execute on function public.cima_community_photo_reserve(uuid,uuid,uuid,integer,integer,text) to service_role;
commit;
