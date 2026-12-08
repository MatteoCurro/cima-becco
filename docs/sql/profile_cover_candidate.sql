-- CANDIDATE ONLY. Not a migration; do not apply to production until the
-- server-side approval workflow and local Storage / PostgREST tests are complete.
begin;
alter table public.cima_public_profiles add column cover_path text;
alter table public.cima_public_profiles add constraint cima_profile_cover_owned_path
check (cover_path is null or (
  split_part(cover_path,'/',1)=user_id::text and
  cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('profile-covers','profile-covers',false,2097152,array['image/jpeg']);
create policy cima_profile_cover_owner_read on storage.objects for select to authenticated
using(bucket_id='profile-covers' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cima_profile_cover_owner_insert on storage.objects for insert to authenticated
with check(bucket_id='profile-covers' and (storage.foldername(name))[1]=(select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
create policy cima_profile_cover_owner_delete on storage.objects for delete to authenticated
using(bucket_id='profile-covers' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- Scope public reads to downloads, not list or signed URL creation.
-- Verify helper availability and exact operation names on target Storage version.
create policy cima_profile_cover_visible_read on storage.objects for select to anon,authenticated
using(bucket_id='profile-covers'
  and storage.allow_any_operation(array['object.get_authenticated_info','object.get_authenticated'])
  and exists(select 1 from public.cima_public_profiles p
    where p.is_public and p.cover_path=storage.objects.name));
commit;
