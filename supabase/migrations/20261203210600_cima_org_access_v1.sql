-- Shared scoped assignments. Requires the established public.cima_admins bootstrap.
begin;
create schema cima_org_private;
revoke all on schema cima_org_private from public, anon, authenticated;
grant usage on schema cima_org_private to authenticated;

create table public.cima_org_targets (
  kind text not null check (kind in ('gym','cai')),
  atlas_id text not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 160),
  display_name text not null check (length(btrim(display_name)) between 1 and 200),
  active boolean not null default true,
  primary key (kind, atlas_id),
  unique (kind, slug),
  check (case kind when 'gym' then atlas_id ~ '^it-gym-[0-9]+$'
    when 'cai' then atlas_id ~ '^org:cai:(sezione|sottosezione):[a-zA-Z0-9-]+$' end)
);

create table public.cima_org_claims (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  requester_id uuid not null references auth.users(id) on delete cascade,
  evidence_note text not null check (length(btrim(evidence_note)) between 10 and 1500),
  status text not null default 'requested' check (status in ('requested','approved','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id)
);
create unique index cima_org_claims_pending_unique
  on public.cima_org_claims (kind,atlas_id,requester_id) where status='requested';
create index cima_org_claims_requester_idx on public.cima_org_claims(requester_id,created_at desc);
create index cima_org_claims_queue_idx on public.cima_org_claims(status,created_at);

create table public.cima_org_assignments (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('manager','editor')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz check (valid_until > valid_from),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id)
);
create unique index cima_org_assignments_manager_unique
  on public.cima_org_assignments (kind,atlas_id) where role='manager' and revoked_at is null;
create unique index cima_org_assignments_editor_unique
  on public.cima_org_assignments (kind,atlas_id,user_id) where role='editor' and revoked_at is null;
create index cima_org_assignments_user_idx on public.cima_org_assignments(user_id,kind,atlas_id);

create table cima_org_private.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null,
  atlas_id text not null,
  action text not null,
  object_id uuid,
  reason text
);
alter table cima_org_private.audit enable row level security;

-- Existing site admins are read from the server-managed allowlist, never JWT user_metadata.
create function cima_org_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.cima_admins a where a.user_id=(select auth.uid())
  );
$$;

create function cima_org_private.can_edit(p_kind text,p_atlas_id text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists(select 1 from public.cima_org_targets t
      where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active)
    and (cima_org_private.is_admin() or exists(
      select 1 from public.cima_org_assignments a
      where (a.kind,a.atlas_id)=(p_kind,p_atlas_id)
        and a.user_id=(select auth.uid()) and a.valid_from<=now()
        and (a.valid_until is null or now()<a.valid_until) and a.revoked_at is null
    ));
$$;

alter table public.cima_org_targets enable row level security;
alter table public.cima_org_claims enable row level security;
alter table public.cima_org_assignments enable row level security;
revoke all on public.cima_org_targets,public.cima_org_claims,public.cima_org_assignments from public,anon,authenticated;
grant select on public.cima_org_targets to anon,authenticated;
grant select on public.cima_org_claims,public.cima_org_assignments to authenticated;

create policy cima_org_targets_public_access on public.cima_org_targets
  for select to anon,authenticated using (active);
create policy cima_org_claims_owner_or_admin_access on public.cima_org_claims
  for select to authenticated using (requester_id=(select auth.uid()) or (select cima_org_private.is_admin()));
create policy cima_org_assignments_owner_or_admin_access on public.cima_org_assignments
  for select to authenticated using (user_id=(select auth.uid()) or (select cima_org_private.is_admin()));

create function cima_org_private.request_claim(p_kind text,p_atlas_id text,p_evidence_note text)
returns public.cima_org_claims language plpgsql security definer set search_path='' as $$
declare v_actor uuid := auth.uid(); v_claim public.cima_org_claims;
begin
  if v_actor is null or not exists(select 1 from auth.users u
      where u.id=v_actor and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then
    raise exception 'verified account required' using errcode='42501';
  end if;
  -- Same scoped target lock used by assignment/review; no claim can create a registry entry.
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  if not found then raise exception 'unknown target' using errcode='22023'; end if;
  if exists(select 1 from public.cima_org_assignments a
    where (a.kind,a.atlas_id,a.user_id)=(p_kind,p_atlas_id,v_actor) and a.revoked_at is null
      and a.valid_from<=now() and (a.valid_until is null or a.valid_until>now())) then
    raise exception 'account already assigned' using errcode='22023';
  end if;
  insert into public.cima_org_claims(kind,atlas_id,requester_id,evidence_note)
    values(p_kind,p_atlas_id,v_actor,btrim(p_evidence_note)) returning * into v_claim;
  insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id)
    values(v_actor,p_kind,p_atlas_id,'claim_requested',v_claim.id);
  return v_claim;
end;
$$;

create function cima_org_private.assign(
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
  if found then return v_assignment; end if;
  for v_old in update public.cima_org_assignments a set revoked_at=now()
    where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.revoked_at is null
      and ((p_role='manager' and a.role='manager') or (a.user_id=p_user_id and a.role=p_role))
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

create function cima_org_private.review_claim(p_claim_id uuid,p_decision text,p_review_note text,p_role text)
returns public.cima_org_claims language plpgsql security definer set search_path='' as $$
declare v_actor uuid := auth.uid(); v_claim public.cima_org_claims;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_review_note is null
      or length(btrim(p_review_note)) not between 1 and 1000 then
    raise exception 'decision and review note required' using errcode='22023';
  end if;
  select c.* into v_claim from public.cima_org_claims c where c.id=p_claim_id for update;
  if not found or v_claim.status<>'requested' then raise exception 'claim is not pending' using errcode='22023'; end if;
  if p_decision='approved' then
    perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(v_claim.kind,v_claim.atlas_id) and t.active for update;
    if not found then raise exception 'unknown target' using errcode='22023'; end if;
    if p_role='manager' and exists(select 1 from public.cima_org_assignments a
      where (a.kind,a.atlas_id)=(v_claim.kind,v_claim.atlas_id) and a.role='manager'
        and a.user_id<>v_claim.requester_id and a.revoked_at is null
        and a.valid_from<=now() and (a.valid_until is null or a.valid_until>now())) then
      raise exception 'active manager; use explicit reassignment' using errcode='22023';
    end if;
    perform cima_org_private.assign(v_claim.kind,v_claim.atlas_id,v_claim.requester_id,p_role,btrim(p_review_note));
  end if;
  update public.cima_org_claims c set status=p_decision,reviewed_at=now()
    where c.id=p_claim_id returning c.* into v_claim;
  insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id,reason)
    values(v_actor,v_claim.kind,v_claim.atlas_id,'claim_'||p_decision,p_claim_id,btrim(p_review_note));
  return v_claim;
end;
$$;

create function cima_org_private.revoke_assignment(p_assignment_id uuid,p_reason text)
returns public.cima_org_assignments language plpgsql security definer set search_path='' as $$
declare v_actor uuid := auth.uid(); v_assignment public.cima_org_assignments;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'reason required' using errcode='22023';
  end if;
  select a.* into v_assignment from public.cima_org_assignments a where a.id=p_assignment_id;
  if not found then raise exception 'unknown assignment' using errcode='22023'; end if;
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(v_assignment.kind,v_assignment.atlas_id) for update;
  update public.cima_org_assignments a set revoked_at=now()
    where a.id=p_assignment_id and a.revoked_at is null returning a.* into v_assignment;
  if not found then raise exception 'assignment already revoked' using errcode='22023'; end if;
  insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id,reason)
    values(v_actor,v_assignment.kind,v_assignment.atlas_id,'assignment_revoked',p_assignment_id,btrim(p_reason));
  return v_assignment;
end;
$$;

create function cima_org_private.lookup_account(p_email text)
returns table(user_id uuid,email text) language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_email is null or length(btrim(p_email)) not between 3 and 254
      or btrim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
    raise exception 'exact email address required' using errcode='22023';
  end if;
  return query select u.id,u.email::text from auth.users u
    where lower(u.email)=lower(btrim(p_email)) and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false);
end;
$$;

-- The exposed API entry points are invoker wrappers. Privileged implementations live in an unexposed schema
-- and re-check the real caller before each privileged operation.
create function public.cima_org_is_admin() returns boolean language sql stable security invoker set search_path='' as $$
  select cima_org_private.is_admin();
$$;
create function public.cima_org_request_claim(p_kind text,p_atlas_id text,p_evidence_note text)
returns public.cima_org_claims language sql security invoker set search_path='' as $$
  select cima_org_private.request_claim(p_kind,p_atlas_id,p_evidence_note);
$$;
create function public.cima_org_review_claim(p_claim_id uuid,p_decision text,p_review_note text,p_role text default 'manager')
returns public.cima_org_claims language sql security invoker set search_path='' as $$
  select cima_org_private.review_claim(p_claim_id,p_decision,p_review_note,p_role);
$$;
create function public.cima_org_assign(p_kind text,p_atlas_id text,p_user_id uuid,p_role text,p_reason text)
returns public.cima_org_assignments language sql security invoker set search_path='' as $$
  select cima_org_private.assign(p_kind,p_atlas_id,p_user_id,p_role,p_reason);
$$;
create function public.cima_org_revoke(p_assignment_id uuid,p_reason text)
returns public.cima_org_assignments language sql security invoker set search_path='' as $$
  select cima_org_private.revoke_assignment(p_assignment_id,p_reason);
$$;
create function public.cima_org_lookup_account(p_email text)
returns table(user_id uuid,email text) language sql stable security invoker set search_path='' as $$
  select a.user_id,a.email from cima_org_private.lookup_account(p_email) a;
$$;

revoke all on all functions in schema cima_org_private from public,anon,authenticated;
grant execute on function cima_org_private.is_admin(),
  cima_org_private.can_edit(text,text),cima_org_private.request_claim(text,text,text),
  cima_org_private.review_claim(uuid,text,text,text),cima_org_private.assign(text,text,uuid,text,text),
  cima_org_private.revoke_assignment(uuid,text),cima_org_private.lookup_account(text) to authenticated;
revoke all on function public.cima_org_is_admin(), public.cima_org_request_claim(text,text,text),
  public.cima_org_review_claim(uuid,text,text,text),public.cima_org_assign(text,text,uuid,text,text),
  public.cima_org_revoke(uuid,text),public.cima_org_lookup_account(text) from public,anon,authenticated;
grant execute on function public.cima_org_is_admin(), public.cima_org_request_claim(text,text,text),
  public.cima_org_review_claim(uuid,text,text,text),public.cima_org_assign(text,text,uuid,text,text),
  public.cima_org_revoke(uuid,text),public.cima_org_lookup_account(text) to authenticated;
commit;
