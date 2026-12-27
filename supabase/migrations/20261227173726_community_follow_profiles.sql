begin;
create table public.cima_user_follows (
 follower_id uuid not null references auth.users(id) on delete cascade,
 followed_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(follower_id,followed_id),check(follower_id<>followed_id)
);
alter table public.cima_user_follows enable row level security;
revoke all on public.cima_user_follows from public,anon,authenticated;
grant select,insert,delete on public.cima_user_follows to authenticated;
create policy follow_own_read on public.cima_user_follows for select to authenticated using (follower_id=(select auth.uid()) and cima_social_private.unblocked(follower_id,followed_id));
create policy follow_own_insert on public.cima_user_follows for insert to authenticated with check (follower_id=(select auth.uid()) and cima_social_private.unblocked(follower_id,followed_id) and exists(select 1 from public.cima_public_profiles p where p.user_id=followed_id and p.is_public));
create policy follow_own_delete on public.cima_user_follows for delete to authenticated using (follower_id=(select auth.uid()));
create function cima_social_private.end_blocked_follow() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.cima_user_follows f where (f.follower_id=new.owner_id and f.followed_id=new.blocked_id) or (f.follower_id=new.blocked_id and f.followed_id=new.owner_id);
 return new;
end $$;
revoke all on function cima_social_private.end_blocked_follow() from public,anon,authenticated;
create trigger end_blocked_follow after insert on public.cima_social_blocks for each row execute function cima_social_private.end_blocked_follow();
commit;
