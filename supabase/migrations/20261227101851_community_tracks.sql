begin;
create table public.cima_community_tracks (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 150),
 description text not null default '' check(length(description)<=5000),
 activity text not null check(activity in ('hike','trail','ferrata','climbing','ski_touring','mountaineering')),
 storage_path text not null unique,
 atlas_slug text check(atlas_slug is null or atlas_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 visible boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 check(storage_path=owner_id::text||'/'||id::text||'.gpx.gz')
);
create index cima_community_tracks_owner_date on public.cima_community_tracks(owner_id,created_at desc);
create index cima_community_tracks_public_type on public.cima_community_tracks(activity,created_at desc) where visible;
alter table public.cima_community_tracks enable row level security;
create function cima_social_private.own_track_file_exists(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and p_path like (select auth.uid())::text||'/%' and
 exists(select 1 from storage.objects o where o.bucket_id='community-tracks' and o.name=p_path)
$$;
revoke all on function cima_social_private.own_track_file_exists(text) from public,anon;
grant execute on function cima_social_private.own_track_file_exists(text) to authenticated;
revoke all on public.cima_community_tracks from public,anon,authenticated;
grant select on public.cima_community_tracks to anon,authenticated;
grant insert(id,owner_id,title,description,activity,storage_path,atlas_slug,visible) on public.cima_community_tracks to authenticated;
grant update(title,description,activity,atlas_slug,visible) on public.cima_community_tracks to authenticated;
grant delete on public.cima_community_tracks to authenticated;
create policy community_tracks_select on public.cima_community_tracks for select to anon,authenticated using(owner_id=(select auth.uid()) or (visible and exists(select 1 from public.cima_public_profiles p where p.user_id=owner_id and p.is_public)));
create policy community_tracks_insert on public.cima_community_tracks for insert to authenticated with check(owner_id=(select auth.uid()) and cima_social_private.own_track_file_exists(storage_path));
create policy community_tracks_update on public.cima_community_tracks for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy community_tracks_delete on public.cima_community_tracks for delete to authenticated using(owner_id=(select auth.uid()));
create function public.cima_community_public_tracks(p_activity text[] default null,p_offset integer default 0,p_atlas_slug text default null)
returns table(id uuid,title text,description text,activity text,owner_name text,created_at timestamptz,atlas_slug text)
language sql stable security definer set search_path='' as $$
 select t.id,t.title,t.description,t.activity,p.display_name,t.created_at,t.atlas_slug
 from public.cima_community_tracks t join public.cima_public_profiles p on p.user_id=t.owner_id and p.is_public
 where t.visible and (p_activity is null or t.activity=any(p_activity)) and (p_atlas_slug is null or t.atlas_slug=p_atlas_slug)
 order by t.created_at desc,t.id desc limit 50 offset least(greatest(coalesce(p_offset,0),0),50000)
$$;
revoke all on function public.cima_community_public_tracks(text[],integer,text) from public,anon,authenticated;
grant execute on function public.cima_community_public_tracks(text[],integer,text) to anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('community-tracks','community-tracks',false,32000000,array['application/gzip']);
create table cima_social_private.track_upload_attempts(owner_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default clock_timestamp());
alter table cima_social_private.track_upload_attempts enable row level security;
revoke all on cima_social_private.track_upload_attempts from public,anon,authenticated;
create index community_track_upload_attempts_owner on cima_social_private.track_upload_attempts(owner_id,created_at desc);
create function cima_social_private.reserve_track_upload() returns boolean language plpgsql volatile security definer set search_path='' as $$
declare owner uuid:=(select auth.uid());
begin
 if owner is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text,2));
 if (select count(*) from cima_social_private.track_upload_attempts a where a.owner_id=owner and a.created_at>clock_timestamp()-interval '1 day')>=20 then return false; end if;
 if (select count(*) from storage.objects o where o.bucket_id='community-tracks' and (storage.foldername(o.name))[1]=owner::text)>=200 then return false; end if;
 insert into cima_social_private.track_upload_attempts(owner_id) values(owner);
 return true;
end $$;
revoke all on function cima_social_private.reserve_track_upload() from public,anon;
grant execute on function cima_social_private.reserve_track_upload() to authenticated;
create policy community_track_upload on storage.objects for insert to authenticated with check(bucket_id='community-tracks' and (storage.foldername(name))[1]=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.gpx\.gz$' and cima_social_private.reserve_track_upload());
create policy community_track_owner_read on storage.objects for select to authenticated using(bucket_id='community-tracks' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy community_track_public_read on storage.objects for select to anon,authenticated using(bucket_id='community-tracks' and exists(select 1 from public.cima_community_tracks t where t.storage_path=name and t.visible));
create policy community_track_owner_remove on storage.objects for delete to authenticated using(bucket_id='community-tracks' and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
