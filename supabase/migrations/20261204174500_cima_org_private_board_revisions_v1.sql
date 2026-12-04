begin;
-- Draft revisions belong only to the same current assignment and dossier.
-- The latest editing receipt allows replay without introducing a public archive
-- or another history table. The original creation receipt is kept unchanged.
alter table cima_cms_private.org_board_posts
  add column revision integer not null default 1 check (revision>=1),
  add column review_revision integer check (review_revision=revision),
  add column last_edit_attempt_id uuid,
  add column last_edit_request_hash bytea,
  add constraint org_board_edit_receipt_valid check (
    (revision=1 and last_edit_attempt_id is null and last_edit_request_hash is null)
    or (revision>1 and last_edit_attempt_id is not null and last_edit_request_hash is not null
      and octet_length(last_edit_request_hash)=32)
  );

create index org_board_posts_scoped_cursor_idx on cima_cms_private.org_board_posts
  (kind,atlas_id,assignment_id,created_at desc,id desc);

create function cima_cms_private.validate_board_draft_payload(p_post jsonb,p_sessions jsonb,p_allow_hero boolean)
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

  return v_type;
end;
$$;
revoke all on function cima_cms_private.validate_board_draft_payload(jsonb,jsonb,boolean)
  from public,anon,authenticated;

create function cima_cms_private.require_board_draft_assignment(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_lock boolean
) returns uuid language plpgsql set search_path='' as $$
declare v_assignment uuid;
begin
  v_assignment := cima_cms_private.description_assignment(p_kind,p_atlas_id);
  if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  if p_lock then
    -- Serialize with the existing grant/revocation commands before rechecking.
    perform 1 from public.cima_org_targets t
      where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
    v_assignment := cima_cms_private.description_assignment(p_kind,p_atlas_id);
    if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  end if;
  if v_assignment is distinct from p_expected_assignment then
    raise exception 'stale assignment' using errcode='PT409';
  end if;
  return v_assignment;
end;
$$;
revoke all on function cima_cms_private.require_board_draft_assignment(text,text,uuid,boolean)
  from public,anon,authenticated;

-- The first save retains its original grants, receipt and behavior; validation
-- is shared so updates cannot drift toward a more permissive payload.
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
    post_type,title,body,hero_media_id,course_environment,location_kind,location_name,meeting_point,
    location_country_code,location_municipality,location_admin_area,location_street_address,
    capacity,places_available,fee_minor,fee_currency)
  values(p_kind,p_atlas_id,v_assignment,p_attempt_id,v_hash,v_type,btrim(p_post->>'title'),btrim(p_post->>'body'),
    v_media,p_post->>'course_environment',p_post->>'location_kind',p_post->>'location_name',p_post->>'meeting_point',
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

create function public.cima_org_list_board_drafts(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_before_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_before timestamptz;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  if p_before_id is not null then
    select b.created_at into v_before from cima_cms_private.org_board_posts b
      where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_before_id)
        and b.status='draft';
    if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'post_type',p.post_type,
      'revision',p.revision,'review_ready',p.review_revision is not null)
      order by p.created_at desc,p.id desc),'[]'::jsonb)
    from (
      select b.id,b.title,b.post_type,b.revision,b.review_revision,b.created_at
      from cima_cms_private.org_board_posts b
      where (b.kind,b.atlas_id,b.assignment_id)=(p_kind,p_atlas_id,v_assignment)
        and b.status='draft' and (p_before_id is null or (b.created_at,b.id)<(v_before,p_before_id))
      order by b.created_at desc,b.id desc limit 10
    ) p
  );
end;
$$;

create function public.cima_org_get_board_draft(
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
    ),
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

create function public.cima_org_update_board_draft(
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
  v_revision := v_post.revision+1;
  update cima_cms_private.org_board_posts
  set revision=v_revision,review_revision=case when p_for_review then v_revision else null end,
    last_edit_attempt_id=p_attempt_id,last_edit_request_hash=v_hash,
    title=btrim(p_post->>'title'),body=btrim(p_post->>'body'),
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

revoke all on function public.cima_org_list_board_drafts(text,text,uuid,uuid),
  public.cima_org_get_board_draft(text,text,uuid,uuid),
  public.cima_org_update_board_draft(text,text,uuid,uuid,integer,uuid,jsonb,jsonb,boolean)
  from public,anon,authenticated;
grant execute on function public.cima_org_list_board_drafts(text,text,uuid,uuid),
  public.cima_org_get_board_draft(text,text,uuid,uuid),
  public.cima_org_update_board_draft(text,text,uuid,uuid,integer,uuid,jsonb,jsonb,boolean)
  to authenticated;
commit;
