-- Candidate for isolated verification; promote through supabase migration new
-- only after smoke tests/advisors. No changes to RLS, registry or write RPCs.
begin;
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
commit;
