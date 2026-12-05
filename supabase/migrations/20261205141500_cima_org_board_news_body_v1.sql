begin;
-- Additive, nullable only. No backfill or rewrite of legacy text or snapshots.
alter table cima_cms_private.org_board_posts
  add column body_v1 jsonb check (body_v1 is null or post_type = 'news');
alter table cima_cms_private.org_board_publications
  add column body_v1 jsonb check (body_v1 is null or (post_type = 'news' and published_revision is not null));

create function cima_cms_private.board_body_v1_text(p_node jsonb,p_expected text)
returns text language plpgsql immutable set search_path='' as $$
declare
  v_type text := p_node->>'type';
  v_content jsonb := p_node->'content';
  v_attrs jsonb := p_node->'attrs';
  v_item jsonb;
  v_mark jsonb;
  v_mark_type text;
  v_marks text[] := '{}';
  v_href text;
  v_values text[] := '{}';
  v_max integer;
  v_join text := E'\n';
  v_child text;
begin
  if jsonb_typeof(p_node) is distinct from 'object' or v_type is null or
     (p_expected <> 'block' and v_type <> p_expected) or
     (p_expected = 'block' and v_type not in ('paragraph','heading','bulletList','orderedList')) then
    raise exception 'invalid news body node' using errcode='22023';
  end if;
  case v_type
    when 'text' then
      if p_node - array['type','text','marks'] <> '{}'::jsonb or
         jsonb_typeof(p_node->'text') is distinct from 'string' or p_node->>'text' = '' or
         translate(p_node->>'text',E'\n\r\t','') ~ '[[:cntrl:]]' then
        raise exception 'invalid news text' using errcode='22023';
      end if;
      if p_node ? 'marks' then
        if jsonb_typeof(p_node->'marks') is distinct from 'array' then
          raise exception 'invalid news marks' using errcode='22023';
        end if;
        if jsonb_array_length(p_node->'marks') > 3 then
          raise exception 'too many news marks' using errcode='22023';
        end if;
        for v_mark in select value from jsonb_array_elements(p_node->'marks') loop
          v_mark_type := v_mark->>'type';
          if jsonb_typeof(v_mark) is distinct from 'object' or v_mark_type is null or
             v_mark_type = any(v_marks) then
            raise exception 'invalid news mark' using errcode='22023';
          end if;
          v_marks := array_append(v_marks,v_mark_type);
          if v_mark_type in ('bold','italic') then
            if (v_mark - 'type') <> '{}'::jsonb then
              raise exception 'invalid format attrs' using errcode='22023';
            end if;
          elsif v_mark_type = 'link' then
            v_href := v_mark->'attrs'->>'href';
            if v_mark - array['type','attrs'] <> '{}'::jsonb or
               jsonb_typeof(v_mark->'attrs') is distinct from 'object' or
               (v_mark->'attrs') - 'href' <> '{}'::jsonb or
               jsonb_typeof(v_mark->'attrs'->'href') is distinct from 'string' or
               length(v_href) not between 1 and 1024 or
               v_href ~ '[[:space:][:cntrl:]]' or strpos(v_href,chr(92)) > 0 or
               not (
                 v_href ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#]|$)'
                 or (v_href ~ '^/([^/]|$)' and split_part(split_part(v_href,'?',1),'#',1) !~ '(%|(^|/)\.{1,2}(/|$))')
               ) then
              raise exception 'invalid news link' using errcode='22023';
            end if;
          else raise exception 'unsupported news mark' using errcode='22023';
          end if;
        end loop;
      end if;
      return p_node->>'text';
    when 'doc' then v_max:=80; v_child:='block';
    when 'paragraph' then v_max:=200; v_child:='text'; v_join:='';
    when 'heading' then
      v_max:=30; v_child:='text'; v_join:='';
      if jsonb_typeof(v_attrs) is distinct from 'object' or v_attrs - 'level' <> '{}'::jsonb or
         coalesce(v_attrs->'level' not in ('2'::jsonb,'3'::jsonb),true) then
        raise exception 'invalid news heading' using errcode='22023';
      end if;
    when 'bulletList' then v_max:=40; v_child:='listItem';
    when 'orderedList' then v_max:=40; v_child:='listItem';
    when 'listItem' then v_max:=4; v_child:='paragraph';
    else raise exception 'unsupported news body node' using errcode='22023';
  end case;
  if p_node - (case when v_type='heading' then array['type','attrs','content'] else array['type','content'] end) <> '{}'::jsonb then
    raise exception 'invalid news node attrs' using errcode='22023';
  end if;
  if v_type='paragraph' and not p_node ? 'content' then return ''; end if;
  if jsonb_typeof(v_content) is distinct from 'array' then
    raise exception 'invalid news child collection' using errcode='22023';
  end if;
  if jsonb_array_length(v_content) > v_max or (v_type <> 'paragraph' and jsonb_array_length(v_content)=0) then
    raise exception 'invalid news child count' using errcode='22023';
  end if;
  for v_item in select value from jsonb_array_elements(v_content) loop
    v_values := array_append(v_values,cima_cms_private.board_body_v1_text(v_item,v_child));
  end loop;
  return array_to_string(v_values,v_join);
end;
$$;
revoke all on function cima_cms_private.board_body_v1_text(jsonb,text) from public,anon,authenticated;

create function cima_cms_private.validate_board_body_v1(p_value jsonb)
returns text language plpgsql immutable set search_path='' as $$
declare
  v_text text;
  v_count integer;
begin
  if jsonb_typeof(p_value) is distinct from 'object' or
     p_value - array['version','body'] <> '{}'::jsonb or
     (p_value->'version') is distinct from '1'::jsonb or pg_column_size(p_value)>60000 then
    raise exception 'invalid news body V1 envelope' using errcode='22023';
  end if;
  v_text := btrim(cima_cms_private.board_body_v1_text(p_value->'body','doc'),E' \r\t\n');
  with recursive descendant(n) as (
    select p_value->'body'
    union all
    select child.value from descendant d
    cross join lateral jsonb_array_elements(coalesce(d.n->'content',d.n->'marks','[]'::jsonb)) child
  )
  select count(*) - 1 into v_count from descendant;
  if v_count > 800 or length(v_text) not between 1 and 20000 or v_text ~* '</?[a-z][^>]*>' then
    raise exception 'invalid news body V1 size' using errcode='22023';
  end if;
  return v_text;
end;
$$;
revoke all on function cima_cms_private.validate_board_body_v1(jsonb) from public,anon,authenticated;

-- Replace in place, preserving exact OIDs/ACLs and existing locking, hashes and CAS.
create or replace function cima_cms_private.validate_board_draft_payload(p_post jsonb,p_sessions jsonb,p_allow_hero boolean)
returns text language plpgsql set search_path='' as $$
declare v_type text;
begin
  if jsonb_typeof(p_post) is distinct from 'object' or
      jsonb_typeof(p_sessions) is distinct from 'array' or
      pg_column_size(p_post)>86000 or pg_column_size(p_sessions)>4000 then
    raise exception 'invalid draft payload' using errcode='22023';
  end if;
  if exists (
    select 1 from jsonb_each(p_post) f
    where case
      when f.key in ('capacity','places_available','fee_minor') then jsonb_typeof(f.value) not in ('number','null')
      when f.key in ('post_type','title','body','hero_media_id','course_environment','location_kind','location_name',
        'meeting_point','location_country_code','location_municipality','location_admin_area',
        'location_street_address','fee_currency') then jsonb_typeof(f.value) not in ('string','null')
      when f.key = 'body_v1' then jsonb_typeof(f.value) <> 'object'
      else true
    end
  ) then raise exception 'unknown or invalid draft field' using errcode='22023'; end if;
  if not p_allow_hero and p_post ? 'hero_media_id' then
    raise exception 'hero association cannot be edited' using errcode='22023';
  end if;
  v_type := p_post->>'post_type';
  if v_type is null or v_type not in ('news','course')
      or (v_type='news' and jsonb_array_length(p_sessions)<>0)
      or (v_type='course' and jsonb_array_length(p_sessions) not between 1 and 6) then
    raise exception 'invalid session count' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_sessions) s(value) where
    case when jsonb_typeof(s.value)='object' then
      s.value - array['starts_at','ends_at','timezone'] <> '{}'::jsonb
      or (s.value->>'timezone') is distinct from 'Europe/Rome'
      or coalesce(s.value->>'starts_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$'
      or coalesce(s.value->>'ends_at','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$'
    else true end) then raise exception 'invalid session fields' using errcode='22023'; end if;

  if p_post ? 'body_v1' and v_type <> 'news' then
    raise exception 'rich body applies to news only' using errcode='22023';
  end if;
  return v_type;
end;
$$;

create or replace function public.cima_org_save_board_draft(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_attempt_id uuid,p_post jsonb,p_sessions jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_existing cima_cms_private.org_board_posts;
  v_id uuid;
  v_hash bytea;
  v_media text;
  v_type text;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,true);
  if p_attempt_id is null then raise exception 'invalid draft payload' using errcode='22023'; end if;
  v_type := cima_cms_private.validate_board_draft_payload(p_post,p_sessions,true);

  v_hash := sha256(convert_to(jsonb_build_array(p_post,p_sessions)::text,'UTF8'));
  select * into v_existing from cima_cms_private.org_board_posts
    where (kind,atlas_id,assignment_id,attempt_id)=(p_kind,p_atlas_id,v_assignment,p_attempt_id);
  if found then
    if v_existing.request_hash is distinct from v_hash then
      raise exception 'draft attempt already used for different content' using errcode='PT409';
    end if;
    return v_existing.id;
  end if;

  v_media := p_post->>'hero_media_id';
  if v_media is not null then
    if p_kind<>'gym' then raise exception 'eligible hero asset required' using errcode='22023'; end if;
    perform 1 from cima_gallery_private.inventory i
      where i.atlas_id=p_atlas_id and i.media_id=v_media and i.active for share;
    if not found then raise exception 'eligible hero asset required' using errcode='22023'; end if;
  end if;
  insert into cima_cms_private.org_board_posts(kind,atlas_id,assignment_id,attempt_id,request_hash,
    post_type,title,body,body_v1,hero_media_id,course_environment,location_kind,location_name,meeting_point,
    location_country_code,location_municipality,location_admin_area,location_street_address,
    capacity,places_available,fee_minor,fee_currency)
  values(p_kind,p_atlas_id,v_assignment,p_attempt_id,v_hash,v_type,btrim(p_post->>'title'),case when p_post ? 'body_v1' then cima_cms_private.validate_board_body_v1(p_post->'body_v1') else btrim(p_post->>'body') end,
    p_post->'body_v1',v_media,p_post->>'course_environment',p_post->>'location_kind',p_post->>'location_name',p_post->>'meeting_point',
    p_post->>'location_country_code',p_post->>'location_municipality',p_post->>'location_admin_area',
    p_post->>'location_street_address',(p_post->>'capacity')::int,(p_post->>'places_available')::int,
    (p_post->>'fee_minor')::int,p_post->>'fee_currency')
  returning id into v_id;

  insert into cima_cms_private.org_board_course_sessions(post_id,starts_at,ends_at,timezone)
  select v_id,(s.value->>'starts_at')::timestamptz,(s.value->>'ends_at')::timestamptz,s.value->>'timezone'
  from jsonb_array_elements(p_sessions) s(value);
  return v_id;
end;
$$;

create or replace function public.cima_org_update_board_draft(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_draft_id uuid,p_expected_revision integer,
  p_attempt_id uuid,p_post jsonb,p_sessions jsonb,p_for_review boolean
) returns integer language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_post cima_cms_private.org_board_posts;
  v_type text;
  v_hash bytea;
  v_revision integer;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,true);
  select * into v_post from cima_cms_private.org_board_posts b
    where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_draft_id)
      and b.status='draft' for update;
  if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  if p_attempt_id is null or p_expected_revision is null or p_expected_revision<1 or p_for_review is null then
    raise exception 'invalid draft update' using errcode='22023';
  end if;
  if pg_column_size(p_post)>86000 or pg_column_size(p_sessions)>4000 then
    raise exception 'invalid draft payload' using errcode='22023';
  end if;
  v_hash := sha256(convert_to(jsonb_build_array(p_expected_revision,p_post,p_sessions,p_for_review)::text,'UTF8'));
  if v_post.last_edit_attempt_id is not distinct from p_attempt_id then
    if v_post.last_edit_request_hash is distinct from v_hash then
      raise exception 'edit attempt already used for different content' using errcode='PT409';
    end if;
    return v_post.revision;
  end if;
  if p_expected_revision is distinct from v_post.revision then
    raise exception 'stale draft revision' using errcode='PT409';
  end if;
  v_type := cima_cms_private.validate_board_draft_payload(p_post,p_sessions,false);
  if v_type is distinct from v_post.post_type then
    raise exception 'draft type cannot be changed' using errcode='22023';
  end if;
  if v_post.body_v1 is not null and not (p_post ? 'body_v1') then
    raise exception 'rich draft requires a compatible editor' using errcode='PT409';
  end if;
  v_revision := v_post.revision+1;
  update cima_cms_private.org_board_posts
  set revision=v_revision,review_revision=case when p_for_review then v_revision else null end,
    last_edit_attempt_id=p_attempt_id,last_edit_request_hash=v_hash,
    title=btrim(p_post->>'title'),
    body=case when p_post ? 'body_v1' then cima_cms_private.validate_board_body_v1(p_post->'body_v1') else btrim(p_post->>'body') end,
    body_v1=p_post->'body_v1',
    course_environment=p_post->>'course_environment',location_kind=p_post->>'location_kind',
    location_name=p_post->>'location_name',meeting_point=p_post->>'meeting_point',
    location_country_code=p_post->>'location_country_code',location_municipality=p_post->>'location_municipality',
    location_admin_area=p_post->>'location_admin_area',location_street_address=p_post->>'location_street_address',
    capacity=(p_post->>'capacity')::int,places_available=(p_post->>'places_available')::int,
    fee_minor=(p_post->>'fee_minor')::int,fee_currency=p_post->>'fee_currency'
  where id=v_post.id;

  delete from cima_cms_private.org_board_course_sessions where post_id=v_post.id;
  insert into cima_cms_private.org_board_course_sessions(post_id,starts_at,ends_at,timezone)
  select v_post.id,(s.value->>'starts_at')::timestamptz,(s.value->>'ends_at')::timestamptz,s.value->>'timezone'
  from jsonb_array_elements(p_sessions) s(value);
  return v_revision;
end;
$$;

create or replace function public.cima_org_get_board_draft(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_draft_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_post cima_cms_private.org_board_posts;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  select * into v_post from cima_cms_private.org_board_posts b
    where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_draft_id)
      and b.status='draft';
  if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  return jsonb_build_object('id',v_post.id,'revision',v_post.revision,'review_ready',v_post.review_revision is not null,
    'post',jsonb_build_object(
      'post_type',v_post.post_type,'title',v_post.title,'body',v_post.body,
      'course_environment',v_post.course_environment,'location_kind',v_post.location_kind,
      'location_name',v_post.location_name,'meeting_point',v_post.meeting_point,
      'location_country_code',v_post.location_country_code,'location_municipality',v_post.location_municipality,
      'location_admin_area',v_post.location_admin_area,'location_street_address',v_post.location_street_address,
      'capacity',v_post.capacity,'places_available',v_post.places_available,
      'fee_minor',v_post.fee_minor,'fee_currency',v_post.fee_currency
    ) || case when v_post.body_v1 is null then '{}'::jsonb else jsonb_build_object('body_v1',v_post.body_v1) end,
    'sessions',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'starts_at',to_char(s.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'ends_at',to_char(s.ends_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'timezone',s.timezone
      ) order by s.starts_at),'[]'::jsonb)
      from cima_cms_private.org_board_course_sessions s where s.post_id=v_post.id
    )
  );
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
begin
  if p_action is null or p_action not in ('publish','withdraw') then
    raise exception 'invalid publication action' using errcode='22023';
  end if;
  -- Same target lock and post lock order as assignment/revocation and draft updates.
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,true);
  if not exists (select 1 from public.cima_org_assignments a where a.id=v_assignment and a.role='manager') then
    raise exception 'active manager assignment required' using errcode='42501';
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
    select s.enabled into v_enabled from cima_cms_private.org_board_publication_settings s where s.singleton for share;
    if v_enabled is distinct from true then raise exception 'board publication disabled' using errcode='42501'; end if;
    if v_post.review_revision is distinct from v_post.revision then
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
        and a.role='manager' and a.revoked_at is null and a.valid_from<=v_at
        and (a.valid_until is null or v_at<a.valid_until)
        and u.email_confirmed_at is not null and not u.is_anonymous
      order by b.published_at desc,b.id desc limit 12
    ) p
    left join cima_gallery_private.inventory i on p.kind='gym'
      and (i.atlas_id,i.media_id)=(p.atlas_id,p.hero_media_id) and i.active
  );
end;
$$;
commit;
