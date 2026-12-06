begin;
-- Stage only. Existing managers and publication flags retain their behavior.
-- An active editor may publish only their own assignment's draft on this target.
-- CREATE OR REPLACE preserves the grants of the existing narrow RPCs.
alter table cima_cms_private.org_board_publication_settings
  add column editor_enabled boolean not null default false;

create or replace function public.cima_org_board_publication_state(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_draft_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_post cima_cms_private.org_board_posts;
  v_published integer;
  v_generation integer;
  v_enabled boolean;
  v_can_publish_role boolean;
  v_can_withdraw_role boolean;
  v_editor_enabled boolean;
  v_is_editor boolean;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  select * into v_post from cima_cms_private.org_board_posts b
    where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_draft_id)
      and b.status='draft';
  if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  select s.published_revision,s.publication_generation into v_published,v_generation from cima_cms_private.org_board_publications s
    where s.draft_id=v_post.id and s.assignment_id=v_assignment order by s.publication_generation desc limit 1;
  select s.enabled,s.editor_enabled into v_enabled,v_editor_enabled from cima_cms_private.org_board_publication_settings s where s.singleton;
  select (a.role='manager' or (a.role='editor' and coalesce(v_editor_enabled,false))),
    (a.role in ('manager','editor')), (a.role='editor') into v_can_publish_role,v_can_withdraw_role,v_is_editor
  from public.cima_org_assignments a where a.id=v_assignment;
  return jsonb_build_object('enabled',coalesce(v_enabled,false),'draft_revision',v_post.revision,'published_revision',v_published,
    'publication_generation',coalesce(v_generation,0),
    'can_publish',coalesce(v_enabled,false) and v_can_publish_role
      and (v_post.review_revision=v_post.revision or (v_is_editor and coalesce(v_editor_enabled,false))) and v_published is distinct from v_post.revision,
    'can_withdraw',v_can_withdraw_role and v_published is not null);
end;
$$;

create or replace function public.cima_org_set_board_publication(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_draft_id uuid,
  p_expected_revision integer,p_expected_published_revision integer,p_expected_publication_generation integer,p_action text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_post cima_cms_private.org_board_posts;
  v_published integer;
  v_generation integer;
  v_public_id uuid;
  v_enabled boolean;
  v_sessions jsonb;
  v_editor_without_marker boolean;
begin
  if p_action is null or p_action not in ('publish','withdraw') then
    raise exception 'invalid publication action' using errcode='22023';
  end if;
  -- Same target lock and post lock order as assignment/revocation and draft updates.
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,true);
  if not exists (select 1 from public.cima_org_assignments a where a.id=v_assignment
    and a.role in ('manager','editor')) then
    raise exception 'active editorial assignment required' using errcode='42501';
  end if;
  select * into v_post from cima_cms_private.org_board_posts b
    where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_draft_id)
      and b.status='draft' for update;
  if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  select s.published_revision,s.publication_generation,s.id into v_published,v_generation,v_public_id
    from cima_cms_private.org_board_publications s where s.draft_id=v_post.id and s.assignment_id=v_assignment
    order by s.publication_generation desc limit 1;
  v_generation := coalesce(v_generation,0);
  if v_post.revision is distinct from p_expected_revision or v_published is distinct from p_expected_published_revision
    or v_generation is distinct from p_expected_publication_generation then
    raise exception 'stale draft or publication revision or generation' using errcode='PT409';
  end if;
  if p_action='withdraw' then
    if v_published is not null then
      -- A tombstone is an event, not a deletion: preserve stable ID and prevent ABA.
      insert into cima_cms_private.org_board_publications (draft_id,id,publication_generation,kind,atlas_id,assignment_id)
        values (v_post.id,v_public_id,v_generation+1,v_post.kind,v_post.atlas_id,v_assignment);
    end if;
  else
    select s.enabled and (s.editor_enabled or a.role='manager'), s.editor_enabled and a.role='editor'
      into v_enabled,v_editor_without_marker
    from cima_cms_private.org_board_publication_settings s
    join public.cima_org_assignments a on a.id=v_assignment
    where s.singleton for share of s;
    if v_enabled is distinct from true then raise exception 'board publication disabled' using errcode='42501'; end if;
    if not coalesce(v_editor_without_marker,false) and v_post.review_revision is distinct from v_post.revision then
      raise exception 'current draft revision is not ready' using errcode='PT409';
    end if;
    if v_published is distinct from v_post.revision then
      if v_post.hero_media_id is not null then
        if p_kind<>'gym' then raise exception 'eligible hero asset required' using errcode='22023'; end if;
        perform 1 from cima_gallery_private.inventory i
          where i.atlas_id=p_atlas_id and i.media_id=v_post.hero_media_id and i.active for share;
        if not found then raise exception 'eligible hero asset required' using errcode='22023'; end if;
      end if;
      select coalesce(jsonb_agg(jsonb_build_object(
        'starts_at',to_char(s.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'ends_at',to_char(s.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'timezone',s.timezone) order by s.starts_at),'[]'::jsonb) into v_sessions
      from cima_cms_private.org_board_course_sessions s where s.post_id=v_post.id;
      insert into cima_cms_private.org_board_publications (
        draft_id,id,publication_generation,kind,atlas_id,assignment_id,published_revision,post_type,title,body,body_v1,hero_media_id,
        course_environment,location_name,location_country_code,location_municipality,location_admin_area,
        fee_minor,fee_currency,places_available,sessions)
      values (
        v_post.id,coalesce(v_public_id,gen_random_uuid()),v_generation+1,v_post.kind,v_post.atlas_id,v_assignment,v_post.revision,v_post.post_type,v_post.title,v_post.body,v_post.body_v1,v_post.hero_media_id,
        v_post.course_environment,v_post.location_name,v_post.location_country_code,v_post.location_municipality,v_post.location_admin_area,
        v_post.fee_minor,v_post.fee_currency,v_post.places_available,v_sessions);
    end if;
  end if;
  return public.cima_org_board_publication_state(p_kind,p_atlas_id,p_expected_assignment,p_draft_id);
end;
$$;

create or replace function public.cima_org_read_published_board(p_kind text,p_atlas_id text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_at timestamptz := clock_timestamp();
begin
  -- PostgREST response headers are scoped to this transaction.
  perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
  if p_kind not in ('gym','cai') or not exists (
    select 1 from cima_cms_private.org_board_publication_settings s where s.singleton and s.enabled
  ) then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'post_type',p.post_type,'title',p.title,'body',p.body,'published_at',p.published_at,
      'hero_media_id',i.media_id,'course_environment',p.course_environment,'location_name',p.location_name,
      'location_country_code',p.location_country_code,'location_municipality',p.location_municipality,
      'location_admin_area',p.location_admin_area,'fee_minor',p.fee_minor,'fee_currency',p.fee_currency,
      'places_available',p.places_available,'sessions',p.sessions
    ) || case when p.body_v1 is null then '{}'::jsonb else jsonb_build_object('body_v1',p.body_v1) end
    order by p.published_at desc,p.id desc),'[]'::jsonb)
    from (
      -- Pick latest even if withdrawn before inspecting active/public flags; never fall back to history.
      select b.* from (
        select distinct on (h.draft_id) h.* from cima_cms_private.org_board_publications h
        where (h.kind,h.atlas_id)=(p_kind,p_atlas_id)
        order by h.draft_id,h.publication_generation desc
      ) b
      join public.cima_org_targets t on (t.kind,t.atlas_id)=(b.kind,b.atlas_id) and t.active
      join public.cima_org_assignments a on (a.id,a.kind,a.atlas_id)=(b.assignment_id,b.kind,b.atlas_id)
      join auth.users u on u.id=a.user_id
      where b.published_revision is not null
        and (a.role='manager' or (a.role='editor' and exists (
          select 1 from cima_cms_private.org_board_publication_settings s where s.singleton and s.editor_enabled
        ))) and a.revoked_at is null and a.valid_from<=v_at
        and (a.valid_until is null or v_at<a.valid_until)
        and u.email_confirmed_at is not null and not u.is_anonymous
      order by b.published_at desc,b.id desc limit 12
    ) p
    left join cima_gallery_private.inventory i on p.kind='gym'
      and (i.atlas_id,i.media_id)=(p.atlas_id,p.hero_media_id) and i.active
  );
end;
$$;

-- Read only one's active scoped assignment. Do not expose roles or other drafts.
create function public.cima_org_board_unified_capability(
  p_kind text,p_atlas_id text,p_expected_assignment uuid
) returns boolean language plpgsql security definer set search_path='' as $$
declare v_assignment uuid;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  return exists (
    select 1 from cima_cms_private.org_board_publication_settings s
    join public.cima_org_assignments a on a.id=v_assignment and a.role in ('manager','editor')
    where s.singleton and s.enabled and s.editor_enabled
  );
end;
$$;
revoke all on function public.cima_org_board_unified_capability(text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.cima_org_board_unified_capability(text,text,uuid)
  to authenticated;

create function public.cima_org_publish_saved_board_direct(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,
  p_draft_id uuid,p_expected_revision integer,p_expected_published_revision integer,
  p_expected_publication_generation integer,p_attempt_id uuid,p_post jsonb,p_sessions jsonb
) returns jsonb language plpgsql volatile security invoker set search_path='' as $$
declare
  v_id uuid := p_draft_id;
  v_prior integer := p_expected_revision;
  v_revision integer;
  v_state jsonb;
  v_generation integer;
  v_attempt uuid;
begin
  if p_draft_id is null or p_post->>'post_type' not in ('course','news') then
    raise exception 'a saved course or news draft is required' using errcode='22023';
  end if;
  if public.cima_org_board_unified_capability(p_kind,p_atlas_id,p_expected_assignment) is distinct from true then
    raise exception 'unified publication disabled' using errcode='42501';
  end if;
  if p_attempt_id is null or p_expected_publication_generation is null
     or p_expected_publication_generation not between 0 and 2147483646
     or (p_expected_published_revision is not null and p_expected_published_revision < 1)
     or v_prior is null or v_prior not between 1 and 2147483646 then
    raise exception 'invalid direct publication request' using errcode='22023';
  end if;
  -- Bind the underlying receipt to the complete caller CAS, not merely the
  -- draft revision; a replay with a different previous public revision is stale.
  v_attempt := substr(encode(sha256(convert_to(jsonb_build_array(
    'publish_saved_board_v1',p_attempt_id,p_kind,p_atlas_id,p_expected_assignment,p_draft_id,p_expected_revision,
    p_expected_published_revision,p_expected_publication_generation
  )::text,'UTF8')),'hex'),1,32)::uuid;
  -- Set the existing technical marker inside this transaction. It is not a review
  -- or authorization. The existing update takes the shared target/revocation lock.
  v_revision := public.cima_org_update_board_draft(p_kind,p_atlas_id,p_expected_assignment,v_id,
    v_prior,v_attempt,p_post,p_sessions,true);
  v_state := public.cima_org_board_publication_state(p_kind,p_atlas_id,p_expected_assignment,v_id);
  v_generation := (v_state->>'publication_generation')::integer;
  -- Only an identical saved attempt can reach this branch without creating a newer
  -- revision. A later edit/withdraw/reassignment does not replay a successful result.
  if (v_state->>'enabled')::boolean is true and (v_state->>'can_withdraw')::boolean is true
     and (v_state->>'published_revision')::integer = v_revision
     and v_generation = p_expected_publication_generation+1 then
    return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',v_generation);
  end if;
  -- Any exception (including gate off, editor, stale generation, changed assignment,
  -- revoked asset or invalid sessions) rolls back BOTH the preceding save/update and
  -- its technical marker. CAS and published snapshot stay in the existing command.
  v_state := public.cima_org_set_board_publication(p_kind,p_atlas_id,p_expected_assignment,v_id,v_revision,
    p_expected_published_revision,p_expected_publication_generation,'publish');
  v_generation := (v_state->>'publication_generation')::integer;
  if (v_state->>'enabled')::boolean is distinct from true
     or (v_state->>'published_revision')::integer is distinct from v_revision
     or v_generation is distinct from p_expected_publication_generation+1 then
    raise exception 'publication could not be confirmed' using errcode='PT409';
  end if;
  return jsonb_build_object('id',v_id,'revision',v_revision,'publication_generation',v_generation);
end;
$$;
revoke all on function public.cima_org_publish_saved_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.cima_org_publish_saved_board_direct(text,text,uuid,uuid,integer,integer,integer,uuid,jsonb,jsonb)
  to authenticated;
commit;
