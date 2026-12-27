begin;
create schema if not exists cima_social_private;
revoke all on schema cima_social_private from public,anon,authenticated;
grant usage on schema cima_social_private to authenticated;

create table public.cima_social_blocks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(owner_id,blocked_id), check(owner_id<>blocked_id)
);
alter table public.cima_social_blocks enable row level security;
revoke all on public.cima_social_blocks from public,anon,authenticated;
grant select,insert,delete on public.cima_social_blocks to authenticated;
create policy social_block_own_select on public.cima_social_blocks for select to authenticated using(owner_id=(select auth.uid()));
create policy social_block_own_insert on public.cima_social_blocks for insert to authenticated with check(owner_id=(select auth.uid()));
create policy social_block_own_delete on public.cima_social_blocks for delete to authenticated using(owner_id=(select auth.uid()));

create function cima_social_private.unblocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.cima_social_blocks where (owner_id=a and blocked_id=b) or (owner_id=b and blocked_id=a))
$$;
revoke all on function cima_social_private.unblocked(uuid,uuid) from public,anon;
grant execute on function cima_social_private.unblocked(uuid,uuid) to authenticated;

create table public.cima_friendships (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 receiver_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted')),
 created_at timestamptz not null default now(), accepted_at timestamptz,
 check(sender_id<>receiver_id),check((status='pending' and accepted_at is null) or (status='accepted' and accepted_at is not null))
);
create unique index cima_friends_pair on public.cima_friendships(least(sender_id,receiver_id),greatest(sender_id,receiver_id));
alter table public.cima_friendships enable row level security;
revoke all on public.cima_friendships from public,anon,authenticated;
grant select,delete on public.cima_friendships to authenticated;
grant insert(sender_id,receiver_id) on public.cima_friendships to authenticated;
grant update(status,accepted_at) on public.cima_friendships to authenticated;
create policy friend_select on public.cima_friendships for select to authenticated using((sender_id=(select auth.uid()) or receiver_id=(select auth.uid())) and cima_social_private.unblocked(sender_id,receiver_id));
create policy friend_insert on public.cima_friendships for insert to authenticated with check(sender_id=(select auth.uid()) and status='pending' and cima_social_private.unblocked(sender_id,receiver_id) and exists(select 1 from public.cima_public_profiles p where p.user_id=receiver_id and p.is_public));
create policy friend_accept on public.cima_friendships for update to authenticated using(receiver_id=(select auth.uid()) and status='pending' and cima_social_private.unblocked(sender_id,receiver_id)) with check(receiver_id=(select auth.uid()) and status='accepted' and accepted_at is not null and cima_social_private.unblocked(sender_id,receiver_id));
create policy friend_remove on public.cima_friendships for delete to authenticated using(sender_id=(select auth.uid()) or receiver_id=(select auth.uid()));
create table cima_social_private.friendship_attempts(owner_id uuid not null references auth.users(id) on delete cascade,created_at timestamptz not null default clock_timestamp());
alter table cima_social_private.friendship_attempts enable row level security;
revoke all on cima_social_private.friendship_attempts from public,anon,authenticated;
create index friendship_attempts_owner on cima_social_private.friendship_attempts(owner_id,created_at desc);
create function cima_social_private.friendship_rate_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from new.sender_id then raise exception 'authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.sender_id::text,3));
 if (select count(*) from cima_social_private.friendship_attempts where owner_id=new.sender_id and created_at>clock_timestamp()-interval '1 day')>=20 then raise exception 'Troppi inviti, riprova domani'; end if;
 insert into cima_social_private.friendship_attempts(owner_id) values(new.sender_id);
 return new;
end $$;
revoke all on function cima_social_private.friendship_rate_limit() from public,anon,authenticated;
create trigger friendship_rate_limit before insert on public.cima_friendships for each row execute function cima_social_private.friendship_rate_limit();
create function cima_social_private.end_blocked_friendship() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.cima_friendships f where (f.sender_id=new.owner_id and f.receiver_id=new.blocked_id) or (f.sender_id=new.blocked_id and f.receiver_id=new.owner_id);
 return new;
end $$;
revoke all on function cima_social_private.end_blocked_friendship() from public,anon,authenticated;
create trigger end_blocked_friendship after insert on public.cima_social_blocks for each row execute function cima_social_private.end_blocked_friendship();
create function cima_social_private.connected(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select cima_social_private.unblocked(a,b) and exists(select 1 from public.cima_friendships f where f.status='accepted' and ((f.sender_id=a and f.receiver_id=b) or (f.sender_id=b and f.receiver_id=a)))
$$;
revoke all on function cima_social_private.connected(uuid,uuid) from public,anon;
grant execute on function cima_social_private.connected(uuid,uuid) to authenticated;

create table public.cima_private_messages (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references auth.users(id) on delete cascade,
 receiver_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(),
 check(sender_id<>receiver_id)
);
create index cima_messages_sender_time on public.cima_private_messages(sender_id,receiver_id,created_at desc);
create index cima_messages_receiver_time on public.cima_private_messages(receiver_id,sender_id,created_at desc);
alter table public.cima_private_messages enable row level security;
revoke all on public.cima_private_messages from public,anon,authenticated;
grant select on public.cima_private_messages to authenticated;
grant insert(sender_id,receiver_id,body) on public.cima_private_messages to authenticated;
create policy social_messages_read on public.cima_private_messages for select to authenticated using((sender_id=(select auth.uid()) or receiver_id=(select auth.uid())) and cima_social_private.unblocked(sender_id,receiver_id));
create policy social_messages_send on public.cima_private_messages for insert to authenticated with check(sender_id=(select auth.uid()) and cima_social_private.connected(sender_id,receiver_id));
create function cima_social_private.message_rate_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.sender_id::text,0));
 if (select count(*) from public.cima_private_messages m where m.sender_id=new.sender_id and m.created_at>clock_timestamp()-interval '1 minute')>=20 then
  raise exception 'Troppi messaggi, riprova tra poco';
 end if;
 return new;
end $$;
revoke all on function cima_social_private.message_rate_limit() from public,anon,authenticated;
create trigger social_message_rate_limit before insert on public.cima_private_messages for each row execute function cima_social_private.message_rate_limit();
create table public.cima_social_reports (
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reported_id uuid not null references auth.users(id) on delete cascade,
 message_id uuid references public.cima_private_messages(id) on delete set null,
 reason text not null check(length(btrim(reason)) between 5 and 500),
 resolved_at timestamptz,
 created_at timestamptz not null default now(),check(reporter_id<>reported_id)
);
alter table public.cima_social_reports enable row level security;
revoke all on public.cima_social_reports from public,anon,authenticated;
grant insert(reporter_id,reported_id,message_id,reason) on public.cima_social_reports to authenticated;
grant select on public.cima_social_reports to authenticated;
grant update(resolved_at) on public.cima_social_reports to authenticated;
create policy social_report_own on public.cima_social_reports for insert to authenticated with check(reporter_id=(select auth.uid()) and (message_id is null or exists(select 1 from public.cima_private_messages m where m.id=message_id and m.sender_id=reported_id and m.receiver_id=(select auth.uid()))));
create policy social_report_admin_read on public.cima_social_reports for select to authenticated using(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create policy social_report_admin_resolve on public.cima_social_reports for update to authenticated using(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid()))) with check(exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())));
create function cima_social_private.can_review_message(message_uuid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.cima_admins a where a.user_id=(select auth.uid())) and
 exists(select 1 from public.cima_social_reports r where r.message_id=message_uuid)
$$;
revoke all on function cima_social_private.can_review_message(uuid) from public,anon;
grant execute on function cima_social_private.can_review_message(uuid) to authenticated;
create policy social_reported_message_admin on public.cima_private_messages for select to authenticated using(cima_social_private.can_review_message(id));
commit;
