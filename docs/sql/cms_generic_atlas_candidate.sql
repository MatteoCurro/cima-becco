-- CANDIDATE. After rich description, shelter expansion, and canonical registry.
-- Existing admin-only revision engine and optimistic publication, no new writer.
begin;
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
