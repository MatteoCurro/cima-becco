-- Private submissions bind one immutable delegate revision. No publication pointer writes.
begin;
create table cima_cms_private.org_description_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null,
  revision integer not null,
  status text not null default 'submitted' check(status in ('submitted','adopted','rejected','superseded')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewer uuid references auth.users(id) on delete set null,
  review_note text check(length(review_note)<=1000),
  adopted_revision uuid references cima_cms_private.revisions(id),
  unique(assignment_id,revision),
  foreign key (assignment_id,revision) references cima_cms_private.org_description_proposals(assignment_id,revision) on delete cascade
);
alter table cima_cms_private.org_description_submissions enable row level security;
revoke all on cima_cms_private.org_description_submissions from public,anon,authenticated;

create function public.cima_org_description_submission_status(p_kind text,p_atlas_id text)
returns table(revision int,status text,current_assignment boolean)
language sql stable security definer set search_path='' as $$
  select s.revision,s.status,coalesce(a.id = cima_cms_private.description_assignment(p_kind,p_atlas_id),false)
  from cima_cms_private.org_description_submissions s
  join public.cima_org_assignments a on a.id=s.assignment_id
  join auth.users u on u.id=a.user_id
  where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and a.user_id=auth.uid()
    and u.email_confirmed_at is not null and not u.is_anonymous
  order by s.submitted_at desc,s.id limit 1
$$;

create function public.cima_org_submit_description_proposal(p_kind text,p_atlas_id text,p_assignment uuid,p_revision integer)
returns table(revision int,status text,current_assignment boolean)
language plpgsql security definer set search_path='' as $$
declare v_a uuid; v_rev int; v_status text;
begin
  if cima_cms_private.description_assignment(p_kind,p_atlas_id) is null then
    raise exception 'active assignment required' using errcode='42501';
  end if;
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  v_a:=cima_cms_private.description_assignment(p_kind,p_atlas_id);
  if v_a is null then raise exception 'active assignment required' using errcode='42501'; end if;
  select max(d.revision) into v_rev from cima_cms_private.org_description_proposals d where d.assignment_id=v_a;
  if v_a is distinct from p_assignment or v_rev is null or v_rev is distinct from p_revision then
    raise exception 'stale proposal revision' using errcode='PT409';
  end if;
  select s.status into v_status from cima_cms_private.org_description_submissions s
    where (s.assignment_id,s.revision)=(v_a,p_revision);
  if not found then
    update cima_cms_private.org_description_submissions s set status='superseded'
      where s.assignment_id=v_a and s.status='submitted';
    insert into cima_cms_private.org_description_submissions(assignment_id,revision) values(v_a,p_revision);
    v_status:='submitted';
  end if;
  return query select v_rev,v_status,true;
end;
$$;

create function public.cima_admin_description_proposals(p_kind text,p_atlas_id text)
returns table(id uuid,description text,submitted_at timestamptz,can_adopt boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if not exists(select 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active) then return; end if;
  return query select s.id,d.description,s.submitted_at,
    (a.revoked_at is null and a.valid_from<=now() and (a.valid_until is null or now()<a.valid_until)
      and u.email_confirmed_at is not null and not u.is_anonymous
      and not exists(select 1 from cima_cms_private.org_description_proposals newer
        where newer.assignment_id=a.id and newer.revision>s.revision))
  from cima_cms_private.org_description_submissions s
  join public.cima_org_assignments a on a.id=s.assignment_id
  join auth.users u on u.id=a.user_id
  join cima_cms_private.org_description_proposals d on (d.assignment_id,d.revision)=(s.assignment_id,s.revision)
  where (a.kind,a.atlas_id)=(p_kind,p_atlas_id) and s.status='submitted'
  order by s.submitted_at,s.id limit 30;
end;
$$;

create function public.cima_admin_review_description_proposal(p_kind text,p_atlas_id text,p_submission uuid,
    p_decision text,p_expected_revision_id uuid,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_row record; v_entry jsonb; v_content jsonb; v_id uuid;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('adopt','reject') or length(coalesce(p_note,''))>1000 then
    raise exception 'invalid review decision' using errcode='22023'; end if;
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  if not found then raise exception 'inactive target' using errcode='22023'; end if;
  select s.assignment_id,s.revision,s.status,a.revoked_at,a.valid_from,a.valid_until,
      u.email_confirmed_at,u.is_anonymous,d.description into v_row
    from cima_cms_private.org_description_submissions s
    join public.cima_org_assignments a on a.id=s.assignment_id
    join auth.users u on u.id=a.user_id
    join cima_cms_private.org_description_proposals d on (d.assignment_id,d.revision)=(s.assignment_id,s.revision)
    where s.id=p_submission and (a.kind,a.atlas_id)=(p_kind,p_atlas_id);
  if not found or v_row.status<>'submitted' then raise exception 'submission no longer pending' using errcode='PT409'; end if;
  if p_decision='adopt' then
    perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491));
    if v_row.revoked_at is not null or v_row.valid_from>clock_timestamp() or v_row.valid_until<=clock_timestamp()
      or v_row.email_confirmed_at is null or v_row.is_anonymous
      or exists(select 1 from cima_cms_private.org_description_proposals d
        where d.assignment_id=v_row.assignment_id and d.revision>v_row.revision)
    then raise exception 'submission no longer current' using errcode='PT409'; end if;
    select r.content into v_content from cima_cms_private.entries e
      join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(e.kind,e.atlas_id,e.revision_id)
      where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
    select to_jsonb(e),e.revision_id into v_entry,v_id from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected_revision_id,
      jsonb_set(coalesce(v_content,'{}'::jsonb),'{description}',to_jsonb(v_row.description),true),null) e;
  end if;
  update cima_cms_private.org_description_submissions s set status=case when p_decision='adopt' then 'adopted' else 'rejected' end,
    reviewed_at=now(),reviewer=auth.uid(),review_note=nullif(btrim(p_note),''),adopted_revision=v_id
    where s.id=p_submission;
  return jsonb_build_object('entry',v_entry);
end;
$$;

revoke all on function public.cima_org_description_submission_status(text,text),
  public.cima_org_submit_description_proposal(text,text,uuid,integer),public.cima_admin_description_proposals(text,text),
  public.cima_admin_review_description_proposal(text,text,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.cima_org_description_submission_status(text,text),
  public.cima_org_submit_description_proposal(text,text,uuid,integer),public.cima_admin_description_proposals(text,text),
  public.cima_admin_review_description_proposal(text,text,uuid,text,uuid,text) to authenticated;
commit;
