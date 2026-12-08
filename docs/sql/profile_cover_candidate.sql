-- CANDIDATE ONLY. Requires real local Storage / PostgREST / Edge tests.
begin;
alter table public.cima_public_profiles add column cover_path text;
alter table public.cima_public_profiles add constraint cima_profile_cover_owned_path
check (cover_path is null or (
  split_part(cover_path,'/',1)=user_id::text and
  cover_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
));
-- Existing authenticated profile upserts are allowed when cover_path is absent
-- or unchanged. Only the trusted Edge handler may attach a new file.
create function public.cima_profile_cover_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_user in ('postgres','service_role') then return new; end if;
  if tg_op='INSERT' then
    if new.cover_path is not null then raise insufficient_privilege using message='Cover requires server approval'; end if;
  elsif new.cover_path is distinct from old.cover_path then
    raise insufficient_privilege using message='Cover requires server approval';
  end if;
  return new;
end $$;
revoke all on function public.cima_profile_cover_guard() from public,anon,authenticated;
create trigger cima_profile_cover_guard before insert or update of cover_path on public.cima_public_profiles
for each row execute function public.cima_profile_cover_guard();
grant select(user_id,cover_path),update(cover_path) on public.cima_public_profiles to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('profile-covers','profile-covers',false,2097152,array['image/jpeg']);
-- No authenticated INSERT, UPDATE or DELETE policy: only the service role
-- uploads moderated JPEGs and deletes old files.
create policy cima_profile_cover_owner_read on storage.objects for select to authenticated
using(bucket_id='profile-covers'
  and storage.allow_any_operation(array['object.get_authenticated_info','object.get_authenticated'])
  and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy cima_profile_cover_visible_read on storage.objects for select to anon,authenticated
using(bucket_id='profile-covers'
  and storage.allow_any_operation(array['object.get_authenticated_info','object.get_authenticated'])
  and exists(select 1 from public.cima_public_profiles p
    where p.is_public and p.cover_path=storage.objects.name));
-- Verify operation names in actual Storage, including anonymous download;
-- signed URLs/list operations must remain denied.

create table public.cima_profile_cover_rate(
 user_id uuid primary key references auth.users(id) on delete cascade,
 window_start timestamptz not null,
 attempts integer not null check(attempts between 1 and 10),
 last_attempt timestamptz not null
);
alter table public.cima_profile_cover_rate enable row level security;
revoke all on public.cima_profile_cover_rate from public,anon,authenticated;
grant select,insert,update on public.cima_profile_cover_rate to service_role;
create function public.cima_profile_cover_reserve(p_user_id uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n timestamptz:=clock_timestamp(); accepted boolean;
begin
 insert into public.cima_profile_cover_rate as r(user_id,window_start,attempts,last_attempt)
 values(p_user_id,n,1,n)
 on conflict(user_id) do update set
 window_start=case when r.window_start<=n-interval '1 day' then n else r.window_start end,
 attempts=case when r.window_start<=n-interval '1 day' then 1 else r.attempts+1 end,
 last_attempt=n
 where r.last_attempt<=n-interval '30 seconds'
   and (r.window_start<=n-interval '1 day' or r.attempts<10)
 returning true into accepted;
 return coalesce(accepted,false);
end $$;
revoke all on function public.cima_profile_cover_reserve(uuid) from public,anon,authenticated;
grant execute on function public.cima_profile_cover_reserve(uuid) to service_role;
commit;
