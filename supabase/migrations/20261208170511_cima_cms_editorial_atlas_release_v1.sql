-- CMS production release: tested rich and shelter schema, canonical identity registry only (no saved_items changes), generic CMS.
begin;
-- Candidate for isolated verification; promote through supabase migration new
-- only after smoke tests/advisors. No changes to RLS, registry or write RPCs.

create or replace function cima_cms_private.validate_content(p_kind text,p_content jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
declare v_key text; v_value jsonb; v_text text; v_max int;
begin
  if p_content is null or jsonb_typeof(p_content)<>'object' or pg_column_size(p_content)>16384 then
    raise exception 'expected bounded content object' using errcode='22023';
  end if;
  for v_key,v_value in select * from jsonb_each(p_content) loop
    if v_key='description_v1' then
      if p_kind not in ('gym','cai','refuge','bivouac')
        or jsonb_typeof(v_value) is distinct from 'object'
        or jsonb_typeof(p_content->'description') is distinct from 'string'
        or cima_cms_private.validate_board_body_v1(v_value) is distinct from btrim(p_content->>'description',E' \r\t\n')
        or length(btrim(p_content->>'description',E' \r\t\n')) not between 1 and 2000 then
        raise exception 'invalid CMS rich description' using errcode='22023';
      end if;
      continue;
    end if;
    v_max:=case when v_key='description' then 2000
      when v_key='opening_hours_note' and p_kind='gym' then 1500
      when v_key='website_url' and p_kind in ('gym','cai','refuge','bivouac') then 1000
      when v_key='contact_email' and p_kind in ('gym','cai') then 254
      when v_key='contact_phone' and p_kind in ('gym','cai') then 40 else 0 end;
    if v_max=0 or jsonb_typeof(v_value) not in ('string','null') then
      raise exception 'unsupported CMS field/value: %',v_key using errcode='22023';
    end if;
    if jsonb_typeof(v_value)='null' then continue; end if;
    v_text:=v_value #>> '{}';
    if length(btrim(v_text)) not between 1 and v_max
      or (v_key='website_url' and v_text !~ '^https://[^[:space:]@]+$')
      or (v_key='website_url' and p_kind in ('refuge','bivouac') and
          (v_text !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?([/?#][^[:space:]@]*)?$' or position(chr(92) in v_text)>0))
      or (v_key='contact_email' and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+$')
      or (v_key='contact_phone' and v_text !~ '^[+0-9(). -]{5,40}$') then
      raise exception 'invalid CMS field: %',v_key using errcode='22023';
    end if;
  end loop;
end;
$$;


-- Adoption of a plain-text proposal intentionally replaces its formatting as a
-- new revision. Prior formatted revisions remain immutable and restorable.
create or replace function public.cima_admin_review_description_proposal(p_kind text,p_atlas_id text,p_submission uuid,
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
      jsonb_set(coalesce(v_content,'{}'::jsonb)-'description_v1','{description}',to_jsonb(v_row.description),true),null) e;
  end if;
  update cima_cms_private.org_description_submissions s set status=case when p_decision='adopt' then 'adopted' else 'rejected' end,
    reviewed_at=now(),reviewer=auth.uid(),review_note=nullif(btrim(p_note),''),adopted_revision=v_id
    where s.id=p_submission;
  return jsonb_build_object('entry',v_entry);
end;
$$;


-- Scope-limited public projection: only the published document from an active
-- canonical target, never draft content, user identifiers or revision history.
create schema cima_cms_public_read;
revoke all on schema cima_cms_public_read from public,anon,authenticated;
grant usage on schema cima_cms_public_read to anon,authenticated;
create function cima_cms_public_read.rich_description(p_kind text,p_atlas_id text)
returns table(description_v1 jsonb)
language sql stable security definer set search_path='' as $$
  select r.content->'description_v1'
  from cima_cms_private.description_publication p
  join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
  where (p.kind,p.atlas_id)=(p_kind,p_atlas_id)
    and p.kind in ('gym','cai','refuge','bivouac')
    and (p.kind in ('gym','cai') or (p.kind,p.atlas_id) in (('refuge','osm:way:200336118'),('bivouac','osm:way:199054410')))
    and cima_cms_private.target_is_active(p.kind,p.atlas_id)
    and jsonb_typeof(r.content->'description_v1')='object';
$$;
revoke all on function cima_cms_public_read.rich_description(text,text) from public,anon,authenticated;
grant execute on function cima_cms_public_read.rich_description(text,text) to anon,authenticated;
create function public.cima_cms_description_rich_public(p_kind text,p_atlas_id text)
returns table(description_v1 jsonb)
language sql stable security invoker set search_path='' as $$
  select * from cima_cms_public_read.rich_description(p_kind,p_atlas_id);
$$;
revoke all on function public.cima_cms_description_rich_public(text,text) from public,anon,authenticated;
grant execute on function public.cima_cms_description_rich_public(text,text) to anon,authenticated;


-- Candidate only. Run after cms_rich_description_v1 in isolated PostgreSQL.
-- The seed is trusted release data, never an authenticated-client operation.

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



-- CANDIDATE. Apply only to isolated DB until seed/backfill and client cutover are verified.
-- One canonical registry projection of the published static catalog. No CMS write
-- permissions are derived from membership. The existing saved_items is the writer.

create table public.cima_atlas_entities(
  entity_id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('trail','summit','ferrata','refuge','bivouac','settlement','municipality','climbing_crag','climbing_sector','climbing_route','gym','cai','lake','pass','trekking','person','first_ascent')),
  atlas_id text not null check(atlas_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]{1,199}$'),
  display_name text not null check(length(btrim(display_name)) between 1 and 280),
  path text not null unique check(path ~ '^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)+/$'),
  unique(kind,atlas_id)
);
alter table public.cima_atlas_entities enable row level security;
revoke all on public.cima_atlas_entities from public,anon,authenticated;
grant select on public.cima_atlas_entities to anon,authenticated;
create policy cima_atlas_entities_read on public.cima_atlas_entities for select to anon,authenticated using(true);

create table public.cima_atlas_source_aliases(
  alias text primary key check(alias ~ '^[a-z][a-z0-9_.-]{0,40}:[A-Za-z0-9][A-Za-z0-9_.:/-]{0,199}$'),
  entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict
);
create index cima_atlas_source_alias_entity_idx on public.cima_atlas_source_aliases(entity_id);
alter table public.cima_atlas_source_aliases enable row level security;
revoke all on public.cima_atlas_source_aliases from public,anon,authenticated;



-- CANDIDATE. After rich description, shelter expansion, and canonical registry.
-- Existing admin-only revision engine and optimistic publication, no new writer.

alter table cima_cms_private.description_publication drop constraint description_publication_kind_check;
alter table cima_cms_private.description_publication add constraint description_publication_kind_check
check(kind in ('gym','cai','refuge','bivouac','trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking'));
create or replace function cima_cms_private.target_is_active(p_kind text,p_atlas_id text)
returns boolean language sql stable set search_path='' as $$
 select case when p_kind in ('cai','gym') then exists(
  select 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
 ) when p_kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking') then exists(
  select 1 from cima_cms_private.targets t join public.cima_atlas_entities e using(kind,atlas_id)
  where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
 ) else exists(
  select 1 from cima_cms_private.targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
 ) end;
$$;
-- Explicit release-owner activation, no rights granted by the public registry.
create function cima_cms_private.seed_generic_editorial_targets() returns bigint
language plpgsql security invoker set search_path='' as $$
declare n bigint;
begin
 insert into cima_cms_private.targets(kind,atlas_id)
 select kind,atlas_id from public.cima_atlas_entities where kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
 on conflict(kind,atlas_id) do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function cima_cms_private.seed_generic_editorial_targets() from public,anon,authenticated;

create function cima_cms_private.atlas_active_targets(p_keys jsonb)
returns table(kind text,atlas_id text,display_name text,path text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not cima_org_private.is_admin() then raise insufficient_privilege using message='administrator required';end if;
 if jsonb_typeof(p_keys) is distinct from 'array' or jsonb_array_length(p_keys)>100 then
  raise exception 'invalid target query' using errcode='22023';end if;
 return query select e.kind,e.atlas_id,e.display_name,e.path from public.cima_atlas_entities e
 join cima_cms_private.targets t using(kind,atlas_id)
 where t.active and e.kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
 and exists(select from jsonb_to_recordset(p_keys) k(kind text,id text) where (k.kind,k.id)=(e.kind,e.atlas_id));
end $$;
revoke all on function cima_cms_private.atlas_active_targets(jsonb) from public,anon,authenticated;
grant execute on function cima_cms_private.atlas_active_targets(jsonb) to authenticated;
create function public.cima_cms_atlas_active_targets(p_keys jsonb)
returns table(kind text,atlas_id text,display_name text,path text)
language sql stable security invoker set search_path='' as $$
 select * from cima_cms_private.atlas_active_targets(p_keys);
$$;
revoke all on function public.cima_cms_atlas_active_targets(jsonb) from public,anon,authenticated;
grant execute on function public.cima_cms_atlas_active_targets(jsonb) to authenticated;

create or replace function cima_cms_private.validate_content(p_kind text,p_content jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
declare v_key text; v_value jsonb; v_text text; v_max int;
begin
  if p_content is null or jsonb_typeof(p_content)<>'object' or pg_column_size(p_content)>16384 then
    raise exception 'expected bounded content object' using errcode='22023';
  end if;
  for v_key,v_value in select * from jsonb_each(p_content) loop
    if v_key='description_v1' then
      if p_kind not in ('gym','cai','refuge','bivouac','trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
        or jsonb_typeof(v_value) is distinct from 'object'
        or jsonb_typeof(p_content->'description') is distinct from 'string'
        or cima_cms_private.validate_board_body_v1(v_value) is distinct from btrim(p_content->>'description',E' \r\t\n')
        or length(btrim(p_content->>'description',E' \r\t\n')) not between 1 and 2000 then
        raise exception 'invalid CMS rich description' using errcode='22023';
      end if;
      continue;
    end if;
    v_max:=case when v_key='description' then 2000
      when v_key='opening_hours_note' and p_kind='gym' then 1500
      when v_key='website_url' and p_kind in ('gym','cai','refuge','bivouac') then 1000
      when v_key='contact_email' and p_kind in ('gym','cai') then 254
      when v_key='contact_phone' and p_kind in ('gym','cai') then 40 else 0 end;
    if v_max=0 or jsonb_typeof(v_value) not in ('string','null') then
      raise exception 'unsupported CMS field/value: %',v_key using errcode='22023';
    end if;
    if jsonb_typeof(v_value)='null' then continue; end if;
    v_text:=v_value #>> '{}';
    if length(btrim(v_text)) not between 1 and v_max
      or (v_key='website_url' and v_text !~ '^https://[^[:space:]@]+$')
      or (v_key='website_url' and p_kind in ('refuge','bivouac') and
          (v_text !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?([/?#][^[:space:]@]*)?$' or position(chr(92) in v_text)>0))
      or (v_key='contact_email' and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+$')
      or (v_key='contact_phone' and v_text !~ '^[+0-9(). -]{5,40}$') then
      raise exception 'invalid CMS field: %',v_key using errcode='22023';
    end if;
  end loop;
end;
$$;



create or replace function public.cima_cms_description_publication_get(p_kind text,p_atlas_id text)
returns table(publication_version integer,published_revision_id uuid,published_revision_no integer)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_kind not in ('gym','cai','refuge','bivouac','trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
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
  if p_kind is null or p_kind not in ('gym','cai','refuge','bivouac','trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking') or p_atlas_id is null or p_action is null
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
  if not found or not cima_cms_private.target_is_active(p_kind,p_atlas_id) then raise exception 'no active description target' using errcode='22023'; end if;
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


-- Public projection is deliberately narrow; no actor, draft, history or arbitrary fields.
create function cima_cms_public_read.atlas_published_note(p_path text)
returns table(description text,description_v1 jsonb)
language sql stable security definer set search_path='' as $$
 select r.content->>'description',r.content->'description_v1'
 from public.cima_atlas_entities e
 join cima_cms_private.targets t using(kind,atlas_id)
 join cima_cms_private.description_publication p using(kind,atlas_id)
 join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(p.kind,p.atlas_id,p.published_revision_id)
 where e.path=p_path and t.active and e.kind in ('trail','summit','ferrata','settlement','municipality','climbing_crag','climbing_sector','climbing_route','lake','pass','trekking')
 and jsonb_typeof(r.content->'description')='string'
 and length(btrim(r.content->>'description')) between 1 and 2000;
$$;
revoke all on function cima_cms_public_read.atlas_published_note(text) from public,anon,authenticated;
grant execute on function cima_cms_public_read.atlas_published_note(text) to anon,authenticated;
create function public.cima_cms_atlas_published_note(p_path text)
returns table(description text,description_v1 jsonb)
language sql stable security invoker set search_path='' as $$select * from cima_cms_public_read.atlas_published_note(p_path);$$;
revoke all on function public.cima_cms_atlas_published_note(text) from public,anon,authenticated;
grant execute on function public.cima_cms_atlas_published_note(text) to anon,authenticated;

commit;
