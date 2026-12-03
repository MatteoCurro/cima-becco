begin;
-- Sitewide proposals for the new CMS overlay fields only. Climbing factual edits retain their legacy queue.
create table cima_cms_private.proposals (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  requester_id uuid not null references auth.users(id) on delete cascade,
  patch jsonb not null check(jsonb_typeof(patch)='object' and patch<>'{}'::jsonb and pg_column_size(patch)<=16384),
  note text not null check(length(btrim(note)) between 10 and 1000),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  base_revision_id uuid,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  foreign key(kind,atlas_id,base_revision_id) references cima_cms_private.revisions(kind,atlas_id,id)
);
create unique index cima_cms_proposals_one_pending_per_target
  on cima_cms_private.proposals(requester_id,kind,atlas_id) where status='pending';
create index cima_cms_proposals_by_requester on cima_cms_private.proposals(requester_id,created_at desc);
create index cima_cms_proposals_queue on cima_cms_private.proposals(status,created_at);
create table cima_cms_private.proposal_reviews (
  proposal_id uuid primary key references cima_cms_private.proposals(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  at timestamptz not null default now(),
  reason text not null check(length(btrim(reason)) between 1 and 1000)
);
alter table cima_cms_private.proposals enable row level security;
alter table cima_cms_private.proposal_reviews enable row level security;

create function cima_cms_private.proposal_capability()
returns table(eligible boolean,reason text) language sql stable security definer set search_path='' as $$
  select v, case when v then 'eligible' else 'verified_email_required' end
  from (select cima_cms_private.account_can_submit() v) s;
$$;

create function cima_cms_private.submit_proposal(p_kind text,p_atlas_id text,p_patch jsonb,p_note text)
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_base uuid;
begin
  if not cima_cms_private.account_can_submit() then raise exception 'verified email required' using errcode='42501'; end if;
  if p_kind in ('climbing_crag','climbing_sector','climbing_route') then
    raise exception 'use existing climbing contribution flow' using errcode='22023';
  end if;
  if not cima_cms_private.target_is_active(p_kind,p_atlas_id) then
    raise exception 'no active canonical CMS target' using errcode='22023';
  end if;
  perform cima_cms_private.validate_content(p_kind,p_patch);
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text,65439));
  if (select count(*) from cima_cms_private.proposals p where p.requester_id=v_actor
      and p.created_at>now()-interval '24 hours')>=10 or
     (select count(*) from cima_cms_private.proposals p where p.requester_id=v_actor and p.status='pending')>=3 then
    raise exception 'proposal limit reached' using errcode='22023';
  end if;
  select e.revision_id into v_base from cima_cms_private.entries e where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
  return query insert into cima_cms_private.proposals as p(kind,atlas_id,requester_id,patch,note,base_revision_id)
    values(p_kind,p_atlas_id,v_actor,p_patch,btrim(p_note),v_base) returning p.id,p.kind,p.atlas_id,p.patch,p.note,p.status,p.base_revision_id,p.created_at,p.reviewed_at;
end;
$$;

create function cima_cms_private.list_my_proposals()
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language sql stable security definer set search_path='' as $$
  select p.id,p.kind,p.atlas_id,p.patch,p.note,p.status,p.base_revision_id,p.created_at,p.reviewed_at from cima_cms_private.proposals p
    where p.requester_id=(select auth.uid()) order by p.created_at desc,p.id limit 100;
$$;

create function cima_cms_private.list_proposal_queue()
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select p.id,p.kind,p.atlas_id,p.patch,p.note,p.status,p.base_revision_id,p.created_at,p.reviewed_at from cima_cms_private.proposals p
    where p.status='pending' order by p.created_at,p.id limit 100;
end;
$$;

create function cima_cms_private.review_proposal(p_proposal_id uuid,p_decision text,p_reason text)
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language plpgsql security definer set search_path='' as $$
declare v_proposal cima_cms_private.proposals; v_base jsonb;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_reason is null
      or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'review decision and reason required' using errcode='22023';
  end if;
  select p.* into v_proposal from cima_cms_private.proposals p where p.id=p_proposal_id for update;
  if not found or v_proposal.status<>'pending' then
    raise exception 'proposal not pending' using errcode='22023';
  end if;
  if p_decision='approved' then
    select r.content into v_base from cima_cms_private.revisions r where r.id=v_proposal.base_revision_id
      and (r.kind,r.atlas_id)=(v_proposal.kind,v_proposal.atlas_id);
    perform * from cima_cms_private.write_revision(v_proposal.kind,v_proposal.atlas_id,
      v_proposal.base_revision_id,coalesce(v_base,'{}'::jsonb)||v_proposal.patch,null);
  end if;
  insert into cima_cms_private.proposal_reviews(proposal_id,reviewer_id,reason)
    values(p_proposal_id,auth.uid(),btrim(p_reason));
  return query update cima_cms_private.proposals p set status=p_decision,reviewed_at=now() where p.id=p_proposal_id
    returning p.id,p.kind,p.atlas_id,p.patch,p.note,p.status,p.base_revision_id,p.created_at,p.reviewed_at;
end;
$$;

create function public.cima_cms_proposal_capability()
returns table(eligible boolean,reason text) language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.proposal_capability();
$$;
create function public.cima_cms_submit_proposal(p_kind text,p_atlas_id text,p_patch jsonb,p_note text)
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.submit_proposal(p_kind,p_atlas_id,p_patch,p_note);
$$;
create function public.cima_cms_list_my_proposals()
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.list_my_proposals();
$$;
create function public.cima_cms_list_proposal_queue()
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.list_proposal_queue();
$$;
create function public.cima_cms_review_proposal(p_proposal_id uuid,p_decision text,p_reason text)
returns table(id uuid,kind text,atlas_id text,patch jsonb,note text,status text,base_revision_id uuid,created_at timestamptz,reviewed_at timestamptz) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.review_proposal(p_proposal_id,p_decision,p_reason);
$$;
revoke all on function cima_cms_private.proposal_capability(),cima_cms_private.submit_proposal(text,text,jsonb,text),
  cima_cms_private.list_my_proposals(),cima_cms_private.list_proposal_queue(),cima_cms_private.review_proposal(uuid,text,text)
  from public,anon,authenticated;
grant execute on function cima_cms_private.proposal_capability(),cima_cms_private.submit_proposal(text,text,jsonb,text),
  cima_cms_private.list_my_proposals(),cima_cms_private.list_proposal_queue(),cima_cms_private.review_proposal(uuid,text,text)
  to authenticated;
revoke all on function public.cima_cms_proposal_capability(),public.cima_cms_submit_proposal(text,text,jsonb,text),
  public.cima_cms_list_my_proposals(),public.cima_cms_list_proposal_queue(),public.cima_cms_review_proposal(uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.cima_cms_proposal_capability(),public.cima_cms_submit_proposal(text,text,jsonb,text),
  public.cima_cms_list_my_proposals(),public.cima_cms_list_proposal_queue(),public.cima_cms_review_proposal(uuid,text,text)
  to authenticated;
commit;
