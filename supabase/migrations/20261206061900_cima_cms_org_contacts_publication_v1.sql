-- Additive, opt-in contacts projection. Description publication has its own pointer.
begin;
create table cima_cms_private.organization_contact_publications (
  kind text not null check (kind in ('gym','cai')),
  atlas_id text not null,
  publication_version integer not null check (publication_version>0),
  action text not null check (action in ('publish','withdraw')),
  revision_id uuid not null,
  website_url text,
  contact_phone text,
  actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  primary key (kind,atlas_id,publication_version),
  foreign key (kind,atlas_id,revision_id) references cima_cms_private.revisions(kind,atlas_id,id),
  check ((action='publish' and (website_url is not null or contact_phone is not null))
    or (action='withdraw' and website_url is null and contact_phone is null))
);
alter table cima_cms_private.organization_contact_publications enable row level security;
revoke all on cima_cms_private.organization_contact_publications from public,anon,authenticated;

create function public.cima_cms_org_contacts_public(p_kind text,p_atlas_id text)
returns table(website_url text,contact_phone text)
language sql stable security definer set search_path='' as $$
  select latest.website_url,latest.contact_phone
  from public.cima_org_targets t
  cross join lateral (
    select p.action,p.website_url,p.contact_phone
    from cima_cms_private.organization_contact_publications p
    where (p.kind,p.atlas_id)=(t.kind,t.atlas_id)
    order by p.publication_version desc limit 1
  ) latest
  where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active and latest.action='publish';
$$;

create function public.cima_cms_org_contacts_publication_get(p_kind text,p_atlas_id text)
returns table(publication_version integer,published_revision_id uuid,website_url text,contact_phone text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('gym','cai') or not cima_cms_private.target_is_active(p_kind,p_atlas_id) then
    raise exception 'no active contacts target' using errcode='22023';
  end if;
  return query select coalesce(latest.publication_version,0),
    case when latest.action='publish' then latest.revision_id end,
    latest.website_url,latest.contact_phone
  from (select 1) fallback
  left join lateral (
    select p.publication_version,p.action,p.revision_id,p.website_url,p.contact_phone
    from cima_cms_private.organization_contact_publications p
    where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    order by p.publication_version desc limit 1
  ) latest on true;
end;
$$;

create function public.cima_cms_org_contacts_publication_set(p_kind text,p_atlas_id text,p_action text,
  p_expected_revision_id uuid,p_expected_publication_version integer)
returns table(publication_version integer,published_revision_id uuid,website_url text,contact_phone text)
language plpgsql security definer set search_path='' as $$
declare v_head uuid; v_live uuid; v_version integer; v_audit uuid;
  v_content jsonb; v_contact jsonb; v_site text; v_phone text;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('gym','cai') or p_atlas_id is null or p_action is null
    or p_action not in ('publish','withdraw') then
    raise exception 'invalid contacts publication operation' using errcode='22023';
  end if;
  -- Same lock as save/restore/description; contacts publication never writes their state.
  perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491));
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for share;
  if not found then raise exception 'no active contacts target' using errcode='22023'; end if;
  select e.revision_id,r.content into v_head,v_content
    from cima_cms_private.entries e join cima_cms_private.revisions r
      on (r.kind,r.atlas_id,r.id)=(e.kind,e.atlas_id,e.revision_id)
    where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
  select p.publication_version,case when p.action='publish' then p.revision_id end into v_version,v_live
    from cima_cms_private.organization_contact_publications p where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    order by p.publication_version desc limit 1;
  v_version:=coalesce(v_version,0);
  if p_expected_revision_id is distinct from v_head or p_expected_publication_version is distinct from v_version then
    raise exception 'stale contacts publication; reload before confirming' using errcode='PT409';
  end if;
  if p_action='publish' then
    if v_head is null or v_head is not distinct from v_live then
      raise exception 'save a new contacts revision before publishing' using errcode='22023';
    end if;
    v_contact:=jsonb_build_object('website_url',v_content->'website_url','contact_phone',v_content->'contact_phone');
    perform cima_cms_private.validate_content(p_kind,v_contact);
    v_site:=v_contact->>'website_url';
    v_phone:=v_contact->>'contact_phone';
    if (v_site is null and v_phone is null)
      or (v_site is not null and (strpos(v_site, chr(92))>0
        or v_site!~'^https://[a-zA-Z0-9-]+([.][a-zA-Z0-9-]+)+([/?#]|$)'))
      or (v_phone is not null and length(regexp_replace(v_phone,'[^0-9]','','g')) not between 5 and 20) then
      raise exception 'provide a public institutional HTTPS site or telephone' using errcode='22023';
    end if;
    v_audit:=v_head;
  else
    if v_live is null then raise exception 'no contacts to withdraw' using errcode='22023'; end if;
    v_audit:=v_live;
  end if;
  insert into cima_cms_private.organization_contact_publications
    (kind,atlas_id,publication_version,action,revision_id,website_url,contact_phone,actor_id)
  values(p_kind,p_atlas_id,v_version+1,p_action,v_audit,v_site,v_phone,auth.uid());
  return query select * from public.cima_cms_org_contacts_publication_get(p_kind,p_atlas_id);
end;
$$;

revoke all on function public.cima_cms_org_contacts_public(text,text),
  public.cima_cms_org_contacts_publication_get(text,text),
  public.cima_cms_org_contacts_publication_set(text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.cima_cms_org_contacts_public(text,text) to anon,authenticated;
grant execute on function public.cima_cms_org_contacts_publication_get(text,text),
  public.cima_cms_org_contacts_publication_set(text,text,text,uuid,integer) to authenticated;
commit;
