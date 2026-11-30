-- Cima Becco: tick di sentieri/ferrate privati e contatori anonimi solo su consenso esplicito.
alter table public.climbing_route_ticks add column if not exists count_public boolean not null default false;

create table if not exists public.atlas_completed_ticks (
 user_id uuid not null references auth.users(id) on delete cascade,
 entity_kind text not null check (entity_kind in ('trail','ferrata')),
 entity_id text not null check (char_length(entity_id) between 2 and 200 and entity_id !~ '[[:cntrl:]]'),
 completed_at timestamptz not null default now(),
 count_public boolean not null default false,
 created_at timestamptz not null default now(),
 primary key (user_id,entity_kind,entity_id)
);
alter table public.atlas_completed_ticks enable row level security;
revoke all on public.atlas_completed_ticks from public,anon;
grant select,insert,update,delete on public.atlas_completed_ticks to authenticated;
create policy atlas_ticks_select_self on public.atlas_completed_ticks
 for select to authenticated using ((select auth.uid())=user_id);
create policy atlas_ticks_insert_self on public.atlas_completed_ticks
 for insert to authenticated with check ((select auth.uid())=user_id);
create policy atlas_ticks_update_self on public.atlas_completed_ticks
 for update to authenticated using ((select auth.uid())=user_id)
 with check ((select auth.uid())=user_id);
create policy atlas_ticks_delete_self on public.atlas_completed_ticks
 for delete to authenticated using ((select auth.uid())=user_id);

create table if not exists public.atlas_completion_counts (
 entity_kind text not null check (entity_kind in ('climbing_route','trail','ferrata')),
 entity_id text not null,
 people integer not null check (people>0),
 primary key(entity_kind,entity_id)
);
alter table public.atlas_completion_counts enable row level security;
revoke all on public.atlas_completion_counts from public,anon,authenticated;
grant select on public.atlas_completion_counts to anon,authenticated;
create policy atlas_counts_public_nonzero on public.atlas_completion_counts
 for select to anon,authenticated using (people>0);
create index if not exists climbing_ticks_public_count_idx
 on public.climbing_route_ticks(route_id) where count_public;
create index if not exists atlas_ticks_public_count_idx
 on public.atlas_completed_ticks(entity_kind,entity_id) where count_public;

create schema if not exists cima_private;
revoke all on schema cima_private from public,anon,authenticated;
create or replace function cima_private.refresh_completion_count()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_kind text; v_id text; v_people integer;
begin
 if tg_op='UPDATE' and (
   old.user_id is distinct from new.user_id or
   (tg_table_name='climbing_route_ticks' and old.route_id is distinct from new.route_id) or
   (tg_table_name='atlas_completed_ticks' and
       (old.entity_kind is distinct from new.entity_kind or old.entity_id is distinct from new.entity_id))
 ) then
   raise exception 'Completion identity is immutable';
 end if;
 if tg_table_name='climbing_route_ticks' then
   v_kind:='climbing_route';
   if tg_op='DELETE' then v_id:=old.route_id; else v_id:=new.route_id; end if;
   select count(*)::integer into v_people from public.climbing_route_ticks
    where route_id=v_id and count_public=true;
 else
   if tg_op='DELETE' then v_kind:=old.entity_kind;v_id:=old.entity_id;
   else v_kind:=new.entity_kind;v_id:=new.entity_id; end if;
   select count(*)::integer into v_people from public.atlas_completed_ticks
    where entity_kind=v_kind and entity_id=v_id and count_public=true;
 end if;
 if v_people>0 then
   insert into public.atlas_completion_counts(entity_kind,entity_id,people)
    values(v_kind,v_id,v_people)
    on conflict(entity_kind,entity_id) do update set people=excluded.people;
 else
   delete from public.atlas_completion_counts
    where entity_kind=v_kind and entity_id=v_id;
 end if;
 return null;
end
$$;
revoke all on function cima_private.refresh_completion_count() from public,anon,authenticated;
create trigger climbing_ticks_refresh_count
 after insert or update or delete on public.climbing_route_ticks
 for each row execute function cima_private.refresh_completion_count();
create trigger atlas_ticks_refresh_count
 after insert or update or delete on public.atlas_completed_ticks
 for each row execute function cima_private.refresh_completion_count();
comment on column public.climbing_route_ticks.count_public is 'Opt in individuale al SOLO conteggio anonimo: false per tutti i tick esistenti';
comment on table public.atlas_completed_ticks is 'Spunte personali private di sentieri e ferrate; count_public false per default';
comment on table public.atlas_completion_counts is 'Solo numeri anonimi di utenti che hanno scelto count_public; nessuna identita esposta';