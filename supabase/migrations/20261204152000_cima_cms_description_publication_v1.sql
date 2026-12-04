-- Description-only publication. The immutable editorial history remains private.
begin;
create table cima_cms_private.description_publication (
  kind text not null check (kind in ('gym','cai')),
  atlas_id text not null,
  publication_version integer not null check (publication_version>0),
  published_revision_id uuid,
  primary key (kind,atlas_id),
  foreign key (kind,atlas_id,published_revision_id) references cima_cms_private.revisions(kind,atlas_id,id)
);
create table cima_cms_private.description_publication_log (
  kind text not null, atlas_id text not null, publication_version integer not null,
  action text not null check (action in ('publish','withdraw')),
  revision_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  primary key (kind,atlas_id,publication_version),
  foreign key (kind,atlas_id,revision_id) references cima_cms_private.revisions(kind,atlas_id,id)
);
alter table cima_cms_private.description_publication enable row level security;
alter table cima_cms_private.description_publication_log enable row level security;
revoke all on cima_cms_private.description_publication,cima_cms_private.description_publication_log
  from public,anon,authenticated;

create function public.cima_cms_description_public(p_kind text,p_atlas_id text)
returns table(description text)
language sql stable security definer set search_path='' as $$
  select r.content->>'description'
  from cima_cms_private.description_publication p
  join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
  join public.cima_org_targets t on (t.kind,t.atlas_id)=(p.kind,p.atlas_id) and t.active
  where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    and jsonb_typeof(r.content->'description')='string'
    and length(btrim(r.content->>'description')) between 1 and 2000;
$$;

create function public.cima_cms_description_publication_get(p_kind text,p_atlas_id text)
returns table(publication_version integer,published_revision_id uuid,published_revision_no integer)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind not in ('gym','cai') or not exists(
   select 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
  ) then raise exception 'no active description target' using errcode='22023'; end if;
  return query select coalesce(p.publication_version,0),p.published_revision_id,r.revision_no
  from (select 1) fallback
  left join cima_cms_private.description_publication p on (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
  left join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id);
end;
$$;

create function public.cima_cms_description_publication_set(p_kind text,p_atlas_id text,p_action text,
  p_expected_revision_id uuid,p_expected_publication_version integer)
returns table(publication_version integer,published_revision_id uuid,published_revision_no integer)
language plpgsql security definer set search_path='' as $$
declare v_head uuid; v_live uuid; v_applied uuid; v_audit uuid; v_body text; v_version integer;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('gym','cai') or p_atlas_id is null or p_action is null
    or p_action not in ('publish','withdraw') then
    raise exception 'invalid description publication operation' using errcode='22023';
  end if;
  -- Same key as editor save/restore across the whole read/compare/write.
  perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491));
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for share;
  if not found then raise exception 'no active description target' using errcode='22023'; end if;
  select e.revision_id,r.content->>'description' into v_head,v_body
    from cima_cms_private.entries e join cima_cms_private.revisions r
      on (r.kind,r.atlas_id,r.id)=(e.kind,e.atlas_id,e.revision_id)
    where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
  select p.publication_version,p.published_revision_id into v_version,v_live
    from cima_cms_private.description_publication p where (p.kind,p.atlas_id)=(p_kind,p_atlas_id);
  v_version:=coalesce(v_version,0);
  if p_expected_revision_id is distinct from v_head or p_expected_publication_version is distinct from v_version then
    raise exception 'stale description publication; reload before confirming' using errcode='PT409';
  end if;
  if p_action='publish' then
    if v_head is null or v_body is null or length(btrim(v_body)) not between 1 and 2000 then
      raise exception 'save a nonempty description before publishing' using errcode='22023';
    end if;
    if v_head is not distinct from v_live then raise exception 'revision already published' using errcode='22023'; end if;
    v_applied:=v_head; v_audit:=v_head;
  else
    if v_live is null then raise exception 'no description to withdraw' using errcode='22023'; end if;
    v_audit:=v_live; v_applied:=null;
  end if;
  insert into cima_cms_private.description_publication as p(kind,atlas_id,publication_version,published_revision_id)
    values(p_kind,p_atlas_id,v_version+1,v_applied)
    on conflict(kind,atlas_id) do update set publication_version=excluded.publication_version,
    published_revision_id=excluded.published_revision_id;
  insert into cima_cms_private.description_publication_log(kind,atlas_id,publication_version,action,revision_id,actor_id)
    values(p_kind,p_atlas_id,v_version+1,p_action,v_audit,auth.uid());
  return query select * from public.cima_cms_description_publication_get(p_kind,p_atlas_id);
end;
$$;

revoke all on function public.cima_cms_description_public(text,text),
  public.cima_cms_description_publication_get(text,text),
  public.cima_cms_description_publication_set(text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.cima_cms_description_public(text,text) to anon,authenticated;
grant execute on function public.cima_cms_description_publication_get(text,text),
  public.cima_cms_description_publication_set(text,text,text,uuid,integer) to authenticated;
commit;
