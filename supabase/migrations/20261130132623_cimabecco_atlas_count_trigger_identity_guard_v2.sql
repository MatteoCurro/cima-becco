create or replace function cima_private.refresh_completion_count()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_kind text; v_id text; v_people integer;
begin
 if tg_op='UPDATE' then
   if old.user_id is distinct from new.user_id then
      raise exception 'Completion owner is immutable';
   end if;
   if tg_table_name='climbing_route_ticks' then
      if old.route_id is distinct from new.route_id then
        raise exception 'Climbing completion identity is immutable';
      end if;
   else
      if old.entity_kind is distinct from new.entity_kind or
         old.entity_id is distinct from new.entity_id then
         raise exception 'Atlas completion identity is immutable';
      end if;
   end if;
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