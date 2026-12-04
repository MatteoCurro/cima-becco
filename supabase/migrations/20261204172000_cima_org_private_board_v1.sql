begin;
-- Draft-only replacement for the board subset of #271, not its public board
-- or profile migration. Requires the exact live assignment/grant machinery.

create table cima_cms_private.org_board_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  assignment_id uuid not null references public.cima_org_assignments(id) on delete restrict,
  attempt_id uuid not null,
  request_hash bytea not null check (octet_length(request_hash)=32),
  post_type text not null check (post_type in ('news','course')),
  status text not null default 'draft' check (status='draft'),
  title text not null check (length(btrim(title)) between 1 and 180 and title !~* '</?[a-z][^>]*>'),
  body text not null check (length(btrim(body)) between 1 and 20000 and body !~* '</?[a-z][^>]*>'),
  hero_media_id text,
  course_environment text check (course_environment in ('indoor','ambiente')),
  location_kind text check (location_kind in ('on_site','outdoors')),
  location_name text check (length(btrim(location_name)) between 1 and 250),
  meeting_point text check (length(btrim(meeting_point)) between 1 and 400),
  location_country_code text check (location_country_code ~ '^[A-Z]{2}$'),
  location_municipality text check (length(btrim(location_municipality)) between 1 and 150),
  location_admin_area text check (length(btrim(location_admin_area)) between 1 and 100),
  location_street_address text check (length(btrim(location_street_address)) between 1 and 300),
  capacity integer check (capacity between 1 and 100000),
  places_available integer check (places_available between 0 and 100000),
  fee_minor integer check (fee_minor between 0 and 100000000),
  fee_currency text check (fee_currency='EUR'),
  created_at timestamptz not null default now(),
  unique (assignment_id,attempt_id),
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id),
  foreign key (atlas_id,hero_media_id) references cima_gallery_private.inventory(atlas_id,media_id),
  check (hero_media_id is null or kind='gym'),
  check ((fee_minor is null)=(fee_currency is null)),
  check (places_available is null or capacity is null or places_available<=capacity),
  check (
    (location_country_code is null and location_municipality is null and
     location_admin_area is null and location_street_address is null)
    or (location_country_code is not null and location_municipality is not null)
  ),
  check (
    (post_type='course' and course_environment is not null and location_name is not null)
    or (post_type='news' and num_nonnulls(course_environment,location_kind,location_name,meeting_point,
      location_country_code,location_municipality,location_admin_area,location_street_address,
      capacity,places_available,fee_minor,fee_currency)=0)
  )
);

create table cima_cms_private.org_board_course_sessions (
  post_id uuid not null references cima_cms_private.org_board_posts(id) on delete cascade,
  starts_at timestamptz not null check (isfinite(starts_at)),
  ends_at timestamptz not null check (isfinite(ends_at) and ends_at>starts_at),
  timezone text not null check (timezone='Europe/Rome'),
  primary key (post_id,starts_at)
);

alter table cima_cms_private.org_board_posts enable row level security;
alter table cima_cms_private.org_board_course_sessions enable row level security;
revoke all on cima_cms_private.org_board_posts,cima_cms_private.org_board_course_sessions from public,anon,authenticated;

create function public.cima_org_board_draft_assignment(p_kind text,p_atlas_id text)
returns uuid language sql volatile security definer set search_path='' as $$
  select cima_cms_private.description_assignment(p_kind,p_atlas_id);
$$;

create function public.cima_org_save_board_draft(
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
  if cima_cms_private.description_assignment(p_kind,p_atlas_id) is null then
    raise exception 'active assignment required' using errcode='42501';
  end if;
  -- Same target lock as the existing assignment/revocation commands.
  perform 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active for update;
  v_assignment := cima_cms_private.description_assignment(p_kind,p_atlas_id);
  if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  if v_assignment is distinct from p_expected_assignment then
    raise exception 'stale assignment' using errcode='PT409';
  end if;
  if p_attempt_id is null or jsonb_typeof(p_post) is distinct from 'object' or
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

revoke all on function public.cima_org_board_draft_assignment(text,text),
  public.cima_org_save_board_draft(text,text,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.cima_org_board_draft_assignment(text,text),
  public.cima_org_save_board_draft(text,text,uuid,uuid,jsonb,jsonb) to authenticated;
commit;
