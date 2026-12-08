-- Candidate only. Run after cms_rich_description_v1 in isolated PostgreSQL.
-- The seed is trusted release data, never an authenticated-client operation.
begin;
create table cima_cms_private.shelter_catalog(
  kind text not null check(kind in ('refuge','bivouac')),
  atlas_id text not null check(atlas_id ~ '^(osm:(node|way|relation):[1-9][0-9]*|cai:[1-9][0-9]*)$'),
  slug text not null check(length(slug)<=160 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  display_name text not null check(length(btrim(display_name)) between 1 and 280),
  osm text unique check(osm is null or osm ~ '^(node|way|relation)/[1-9][0-9]*$'),
  cai text unique check(cai is null or cai ~ '^[1-9][0-9]*$'),
  primary key(kind,atlas_id), unique(atlas_id), unique(kind,slug),
  foreign key(kind,atlas_id) references cima_cms_private.targets(kind,atlas_id),
  check((osm is not null and atlas_id='osm:'||replace(osm,'/',':')) or
        (osm is null and cai is not null and atlas_id='cai:'||cai))
);
alter table cima_cms_private.shelter_catalog enable row level security;
revoke all on cima_cms_private.shelter_catalog from public,anon,authenticated;

create function cima_cms_private.shelter_registered(p_kind text,p_atlas_id text)
returns boolean language sql stable security invoker set search_path='' as $$
 select (p_kind,p_atlas_id) in (('refuge','osm:way:200336118'),('bivouac','osm:way:199054410'))
   or exists(select from cima_cms_private.shelter_catalog s where (s.kind,s.atlas_id)=(p_kind,p_atlas_id));
$$;
revoke all on function cima_cms_private.shelter_registered(text,text) from public,anon,authenticated;

-- Import never deletes revisions, changes kind, reactivates withdrawn targets or
-- resolves a CAI/OSM alias collision automatically; unique constraints reject it.
create function cima_cms_private.seed_shelter_catalog(p_rows jsonb) returns bigint
language plpgsql security invoker set search_path='' as $$
declare n bigint;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>10000 then
   raise exception 'invalid shelter registry' using errcode='22023';
 end if;
 insert into cima_cms_private.targets(kind,atlas_id)
 select r.kind,r.atlas_id from jsonb_to_recordset(p_rows) r(kind text,atlas_id text)
 on conflict(kind,atlas_id) do nothing;
 insert into cima_cms_private.shelter_catalog(kind,atlas_id,slug,display_name,osm,cai)
 select r.kind,r.atlas_id,r.slug,r.display_name,r.osm,r.cai
 from jsonb_to_recordset(p_rows) r(kind text,atlas_id text,slug text,display_name text,osm text,cai text)
 on conflict(kind,atlas_id) do update set slug=excluded.slug,display_name=excluded.display_name,
   osm=coalesce(cima_cms_private.shelter_catalog.osm,excluded.osm),
   cai=coalesce(cima_cms_private.shelter_catalog.cai,excluded.cai)
 where (cima_cms_private.shelter_catalog.osm is null or excluded.osm is null or cima_cms_private.shelter_catalog.osm=excluded.osm)
 and (cima_cms_private.shelter_catalog.cai is null or excluded.cai is null or cima_cms_private.shelter_catalog.cai=excluded.cai);
 get diagnostics n=row_count;
 if n<>jsonb_array_length(p_rows) then raise exception 'shelter identity conflict' using errcode='22023'; end if;
 return n;
end;
$$;
revoke all on function cima_cms_private.seed_shelter_catalog(jsonb) from public,anon,authenticated;

create function cima_cms_private.shelter_active_ids(p_kind text,p_ids text[])
returns table(atlas_id text) language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
 if p_kind not in ('refuge','bivouac') or p_ids is null or cardinality(p_ids)>100 then
  raise exception 'invalid target query' using errcode='22023';
 end if;
 return query select t.atlas_id from cima_cms_private.targets t where t.kind=p_kind
   and t.atlas_id=any(p_ids) and t.active and cima_cms_private.shelter_registered(t.kind,t.atlas_id);
end;
$$;
revoke all on function cima_cms_private.shelter_active_ids(text,text[]) from public,anon,authenticated;
grant execute on function cima_cms_private.shelter_active_ids(text,text[]) to authenticated;
create function public.cima_cms_shelter_active_ids(p_kind text,p_ids text[])
returns table(atlas_id text) language sql stable security invoker set search_path='' as $$
 select * from cima_cms_private.shelter_active_ids(p_kind,p_ids);
$$;
revoke all on function public.cima_cms_shelter_active_ids(text,text[]) from public,anon,authenticated;
grant execute on function public.cima_cms_shelter_active_ids(text,text[]) to authenticated;

create or replace function public.cima_cms_description_publication_get(p_kind text,p_atlas_id text)
returns table(publication_version integer,published_revision_id uuid,published_revision_no integer)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind not in ('gym','cai','refuge','bivouac')
    or (p_kind in ('refuge','bivouac') and not cima_cms_private.shelter_registered(p_kind,p_atlas_id))
    or not coalesce(cima_cms_private.target_is_active(p_kind,p_atlas_id),false) then raise exception 'no active description target' using errcode='22023'; end if;
  return query select coalesce(p.publication_version,0),p.published_revision_id,r.revision_no
  from (select 1) fallback
  left join cima_cms_private.description_publication p on (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
  left join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id);
end;
$$;

create or replace function public.cima_cms_description_publication_set(p_kind text,p_atlas_id text,p_action text,
  p_expected_revision_id uuid,p_expected_publication_version integer)
returns table(publication_version integer,published_revision_id uuid,published_revision_no integer)
language plpgsql security definer set search_path='' as $$
declare v_head uuid; v_live uuid; v_applied uuid; v_audit uuid; v_body text; v_url text; v_version integer;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('gym','cai','refuge','bivouac') or p_atlas_id is null or p_action is null
    or (p_kind in ('refuge','bivouac') and not cima_cms_private.shelter_registered(p_kind,p_atlas_id))
    or p_action not in ('publish','withdraw') then
    raise exception 'invalid description publication operation' using errcode='22023';
  end if;
  -- Same key as editor save/restore across the whole read/compare/write.
  perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491));
  if p_kind in ('gym','cai') then
    perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for share;
  else
    perform 1 from cima_cms_private.targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for share;
  end if;
  if not found then raise exception 'no active description target' using errcode='22023'; end if;
  select e.revision_id,r.content->>'description',r.content->>'website_url' into v_head,v_body,v_url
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
    if v_head is null or (
      (v_body is null or length(btrim(v_body)) not between 1 and 2000)
      and (p_kind not in ('refuge','bivouac') or v_url is null)
    ) then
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

-- Only those two public fields, never a draft, author, role or administrative history.
create or replace function public.cima_cms_shelter_editorial_public(p_kind text,p_atlas_id text)
returns table(description text,website_url text)
language sql stable security definer set search_path='' as $$
  select nullif(btrim(r.content->>'description'),''),
    case when r.content->>'website_url' ~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?([/?#][^[:space:]@]*)?$'
           and position(chr(92) in r.content->>'website_url')=0
         then r.content->>'website_url' else null end
  from cima_cms_private.description_publication p
  join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
  join cima_cms_private.targets t on (t.kind,t.atlas_id)=(p.kind,p.atlas_id) and t.active
  where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    and cima_cms_private.shelter_registered(p.kind,p.atlas_id);
$$;

create or replace function cima_cms_public_read.rich_description(p_kind text,p_atlas_id text)
returns table(description_v1 jsonb)
language sql stable security definer set search_path='' as $$
  select r.content->'description_v1'
  from cima_cms_private.description_publication p
  join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
  where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    and p.kind in ('gym','cai','refuge','bivouac')
    and (p.kind in ('gym','cai') or cima_cms_private.shelter_registered(p.kind,p.atlas_id))
    and cima_cms_private.target_is_active(p.kind,p.atlas_id)
    and jsonb_typeof(r.content->'description_v1')='object';
$$;

commit;
