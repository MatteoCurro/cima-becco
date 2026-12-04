-- A delegate may revise only their own proposal under the current assignment.
-- Neither the Atlas record, the administrator's revisions, nor publication is touched.
create table cima_cms_private.org_description_proposals (
  assignment_id uuid not null references public.cima_org_assignments(id) on delete cascade,
  revision integer not null check (revision > 0),
  description text not null check (length(btrim(description)) between 1 and 2000),
  created_at timestamptz not null default now(),
  primary key (assignment_id, revision)
);
alter table cima_cms_private.org_description_proposals enable row level security;
revoke all on cima_cms_private.org_description_proposals from public, anon, authenticated;

create function cima_cms_private.description_assignment(p_kind text, p_atlas_id text)
returns uuid language sql volatile set search_path='' as $$
  select a.id from public.cima_org_assignments a
  join public.cima_org_targets t on (t.kind,t.atlas_id)=(a.kind,a.atlas_id)
  join auth.users u on u.id=a.user_id
  where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.kind in ('gym','cai')
    and t.active and a.user_id=auth.uid() and u.email_confirmed_at is not null and not u.is_anonymous
    and a.role in ('manager','editor') and a.revoked_at is null
    and a.valid_from<=clock_timestamp() and (a.valid_until is null or clock_timestamp()<a.valid_until)
  order by case a.role when 'manager' then 0 else 1 end, a.id limit 1;
$$;
revoke all on function cima_cms_private.description_assignment(text,text) from public,anon,authenticated;

create function public.cima_org_own_description_proposal(p_kind text,p_atlas_id text)
returns table(assignment uuid, revision integer,description text)
language sql volatile security definer set search_path='' as $$
  select a.id, coalesce(p.revision,0),p.description
  from (select cima_cms_private.description_assignment(p_kind,p_atlas_id) id) a
  left join lateral (
    select r.revision,r.description from cima_cms_private.org_description_proposals r
    where r.assignment_id=a.id order by r.revision desc limit 1
  ) p on true where a.id is not null;
$$;

create function public.cima_org_save_description_proposal(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_expected_revision integer,p_description text
)
returns table(assignment uuid, revision integer,description text)
language plpgsql security definer set search_path='' as $$
declare v_assignment uuid; v_revision integer; v_description text := btrim(p_description);
begin
  -- Cheap auth check before claiming a row lock; check again after waiting for any
  -- concurrent grant/revoke. Those commands lock exactly this same target row.
  if cima_cms_private.description_assignment(p_kind,p_atlas_id) is null then
    raise exception 'active assignment required' using errcode='42501';
  end if;
  perform 1 from public.cima_org_targets t
    where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  v_assignment := cima_cms_private.description_assignment(p_kind,p_atlas_id);
  if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  select coalesce(max(r.revision),0) into v_revision from cima_cms_private.org_description_proposals r
    where r.assignment_id=v_assignment;
  if v_assignment is distinct from p_expected_assignment or v_revision is distinct from p_expected_revision then
    raise exception 'stale proposal revision' using errcode='PT409';
  end if;
  if v_description is null or length(v_description) not between 1 and 2000 then
    raise exception 'description must contain 1 to 2000 characters' using errcode='22023';
  end if;
  if v_revision > 0 and exists(select 1 from cima_cms_private.org_description_proposals r
    where r.assignment_id=v_assignment and r.revision=v_revision and r.description=v_description) then
    return query select v_assignment,v_revision,v_description;
    return;
  end if;
  -- Bound retained versions per assignment; never delete existing revisions here.
  if v_revision >= 100 then raise exception 'proposal revision limit reached' using errcode='22023'; end if;
  insert into cima_cms_private.org_description_proposals(assignment_id,revision,description)
    values (v_assignment,v_revision+1,v_description);
  return query select v_assignment,v_revision+1,v_description;
end;
$$;
revoke all on function public.cima_org_own_description_proposal(text,text),
  public.cima_org_save_description_proposal(text,text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.cima_org_own_description_proposal(text,text),
  public.cima_org_save_description_proposal(text,text,uuid,integer,text) to authenticated;
