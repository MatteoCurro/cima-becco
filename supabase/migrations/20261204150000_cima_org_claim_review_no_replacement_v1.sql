-- Selected-target pilot only. Retain the API signatures/RLS and all existing grants.
-- There is no manager replacement or downgrade workflow in this release.
begin;
create or replace function cima_org_private.assign(
    p_kind text,p_atlas_id text,p_user_id uuid,p_role text,p_reason text)
returns public.cima_org_assignments language plpgsql security definer set search_path='' as $$
declare v_actor uuid := auth.uid(); v_assignment public.cima_org_assignments; v_old uuid;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_role is null or p_role not in ('manager','editor') or p_reason is null
      or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'role and reason required' using errcode='22023';
  end if;
  if not exists(select 1 from auth.users u where u.id=p_user_id and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false)) then
    raise exception 'verified account required' using errcode='22023';
  end if;
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  if not found then raise exception 'unknown target' using errcode='22023'; end if;
  select a.* into v_assignment from public.cima_org_assignments a
    where (a.kind,a.atlas_id,a.user_id,a.role)=(p_kind,p_atlas_id,p_user_id,p_role)
      and a.revoked_at is null and a.valid_from<=now() and (a.valid_until is null or a.valid_until>now());
  -- The target lock also covers the occupancy check. Existing manager grants
  -- can only be closed explicitly; there is no replacement workflow here.
  if p_role='manager' and exists(
    select 1 from public.cima_org_assignments a
    where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.role='manager' and a.revoked_at is null
      and a.id is distinct from v_assignment.id
  ) then
    raise exception 'active manager; use explicit reassignment' using errcode='22023';
  end if;
  if p_role='editor' and exists(
    select 1 from public.cima_org_assignments a where (a.kind,a.atlas_id,a.user_id)=(p_kind,p_atlas_id,p_user_id)
      and a.role='manager' and a.revoked_at is null and a.valid_from<=now()
      and (a.valid_until is null or a.valid_until>now())
  ) then
    raise exception 'account is already an active manager for this target' using errcode='22023';
  end if;
  if v_assignment.id is not null then return v_assignment; end if;
  for v_old in update public.cima_org_assignments a set revoked_at=now()
    where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.revoked_at is null
      and p_role='editor' and a.user_id=p_user_id and a.role='editor'
    returning id
  loop
    insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id,reason)
      values(v_actor,p_kind,p_atlas_id,'assignment_replaced',v_old,btrim(p_reason));
  end loop;
  insert into public.cima_org_assignments(kind,atlas_id,user_id,role)
    values(p_kind,p_atlas_id,p_user_id,p_role) returning * into v_assignment;
  insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id,reason)
    values(v_actor,p_kind,p_atlas_id,'assignment_granted',v_assignment.id,btrim(p_reason));
  return v_assignment;
end;
$$;

create or replace function public.cima_org_assign(p_kind text,p_atlas_id text,p_user_id uuid,p_role text,p_reason text)
returns public.cima_org_assignments language plpgsql security invoker set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_role is distinct from 'editor' then raise exception 'direct office assignment is editor only' using errcode='22023'; end if;
  return cima_org_private.assign(p_kind,p_atlas_id,p_user_id,p_role,p_reason);
end;
$$;
commit;
