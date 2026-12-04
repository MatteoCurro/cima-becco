begin;
-- Publication is an explicitly selected snapshot, never a public view of drafts.
create table cima_cms_private.org_board_publication_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into cima_cms_private.org_board_publication_settings default values;

create table cima_cms_private.org_board_publications (
  draft_id uuid not null references cima_cms_private.org_board_posts(id) on delete cascade,
  id uuid not null,
  publication_generation integer not null check (publication_generation>=1),
  kind text not null,
  atlas_id text not null,
  assignment_id uuid not null references public.cima_org_assignments(id) on delete restrict,
  published_revision integer check (published_revision>=1),
  published_at timestamptz not null default clock_timestamp(),
  post_type text check (post_type in ('news','course')),
  title text check (length(btrim(title)) between 1 and 180),
  body text check (length(btrim(body)) between 1 and 20000),
  hero_media_id text,
  course_environment text,
  location_name text,
  location_country_code text,
  location_municipality text,
  location_admin_area text,
  fee_minor integer,
  fee_currency text,
  places_available integer,
  sessions jsonb check (jsonb_typeof(sessions)='array'),
  primary key (draft_id,publication_generation),
  check (case when published_revision is null then
    post_type is null and title is null and body is null and hero_media_id is null
      and course_environment is null and location_name is null and location_country_code is null
      and location_municipality is null and location_admin_area is null and fee_minor is null
      and fee_currency is null and places_available is null and sessions is null
    else post_type is not null and title is not null and body is not null and sessions is not null end),
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id),
  check (hero_media_id is null or kind='gym'),
  check (case post_type when 'news' then jsonb_array_length(sessions)=0
    else jsonb_array_length(sessions) between 1 and 6 end)
);
create index org_board_publications_target_window_idx on cima_cms_private.org_board_publications
  (kind,atlas_id,draft_id,publication_generation desc);

alter table cima_cms_private.org_board_publication_settings enable row level security;
alter table cima_cms_private.org_board_publications enable row level security;
revoke all on cima_cms_private.org_board_publication_settings,cima_cms_private.org_board_publications
  from public,anon,authenticated;

create function public.cima_org_board_publication_state(
  p_kind text,p_atlas_id text,p_expected_assignment uuid,p_draft_id uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_assignment uuid;
  v_post cima_cms_private.org_board_posts;
  v_published integer;
  v_generation integer;
  v_enabled boolean;
  v_manager boolean;
begin
  v_assignment := cima_cms_private.require_board_draft_assignment(p_kind,p_atlas_id,p_expected_assignment,false);
  select * into v_post from cima_cms_private.org_board_posts b
    where (b.kind,b.atlas_id,b.assignment_id,b.id)=(p_kind,p_atlas_id,v_assignment,p_draft_id)
      and b.status='draft';
  if not found then raise exception 'draft not found' using errcode='PT404'; end if;
  select s.published_revision,s.publication_generation into v_published,v_generation from cima_cms_private.org_board_publications s
    where s.draft_id=v_post.id and s.assignment_id=v_assignment order by s.publication_generation desc limit 1;
  select s.enabled into v_enabled from cima_cms_private.org_board_publication_settings s where s.singleton;
  select exists (select 1 from public.cima_org_assignments a where a.id=v_assignment and a.role='manager') into v_manager;
  return jsonb_build_object('enabled',coalesce(v_enabled,false),'draft_revision',v_post.revision,'published_revision',v_published,
    'publication_generation',coalesce(v_generation,0),
    'can_publish',coalesce(v_enabled,false) and v_manager and v_post.review_revision is not null
      and v_post.review_revision=v_post.revision and v_published is distinct from v_post.revision,
    'can_withdraw',v_manager and v_published is not null);
end;
$$;

create function public.cima_org_set_board_publication(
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
        draft_id,id,publication_generation,kind,atlas_id,assignment_id,published_revision,post_type,title,body,hero_media_id,
        course_environment,location_name,location_country_code,location_municipality,location_admin_area,
        fee_minor,fee_currency,places_available,sessions)
      values (
        v_post.id,coalesce(v_public_id,gen_random_uuid()),v_generation+1,v_post.kind,v_post.atlas_id,v_assignment,v_post.revision,v_post.post_type,v_post.title,v_post.body,v_post.hero_media_id,
        v_post.course_environment,v_post.location_name,v_post.location_country_code,v_post.location_municipality,v_post.location_admin_area,
        v_post.fee_minor,v_post.fee_currency,v_post.places_available,v_sessions);
    end if;
  end if;
  return public.cima_org_board_publication_state(p_kind,p_atlas_id,p_expected_assignment,p_draft_id);
end;
$$;

create function public.cima_org_read_published_board(p_kind text,p_atlas_id text)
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
    ) order by p.published_at desc,p.id desc),'[]'::jsonb)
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

revoke all on function public.cima_org_board_publication_state(text,text,uuid,uuid),
  public.cima_org_set_board_publication(text,text,uuid,uuid,integer,integer,integer,text),
  public.cima_org_read_published_board(text,text) from public,anon,authenticated;
grant execute on function public.cima_org_board_publication_state(text,text,uuid,uuid),
  public.cima_org_set_board_publication(text,text,uuid,uuid,integer,integer,integer,text) to authenticated;
grant execute on function public.cima_org_read_published_board(text,text) to anon,authenticated;
commit;
