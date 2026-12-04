-- Shared public board and manager profile overlays. Atlas factual records stay immutable.
begin;
create table public.cima_org_profiles (
  kind text not null,
  atlas_id text not null,
  description text check (length(btrim(description)) between 1 and 3000),
  website_url text check (length(website_url)<=1000 and website_url ~ '^https://[^[:space:]]+$'),
  contact_email text check (length(contact_email)<=254 and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  contact_phone text check (length(contact_phone)<=40 and contact_phone ~ '^[+0-9(). -]{5,40}$'),
  opening_hours_note text check (length(btrim(opening_hours_note)) between 1 and 1000),
  updated_at timestamptz not null default now(),
  primary key (kind,atlas_id),
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id)
);

create table public.cima_org_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  post_type text not null check (post_type in ('news','course')),
  slug text not null check (length(slug)<=150 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(btrim(title)) between 1 and 180),
  summary text check (length(btrim(summary)) between 1 and 400),
  body text check (length(btrim(body)) between 1 and 20000),
  hero_url text check (length(hero_url)<=1000 and hero_url ~ '^https://[^[:space:]]+$'),
  hero_alt text check (length(btrim(hero_alt)) between 1 and 250),
  hero_credit text check (length(btrim(hero_credit)) between 1 and 250),
  hero_license text check (length(btrim(hero_license)) between 1 and 140),
  hero_source_url text check (length(hero_source_url)<=1000 and hero_source_url ~ '^https://[^[:space:]]+$'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  first_published_at timestamptz,
  location_kind text check (location_kind in ('on_site','outdoors')),
  location_name text check (length(btrim(location_name)) between 1 and 250),
  meeting_point text check (length(btrim(meeting_point)) between 1 and 400),
  discipline text check (length(btrim(discipline)) between 1 and 100),
  level text check (length(btrim(level)) between 1 and 100),
  capacity integer check (capacity between 1 and 100000),
  fee_minor integer check (fee_minor between 0 and 100000000),
  fee_currency text check (fee_currency = 'EUR'),
  registration_url text check (length(registration_url)<=1000 and registration_url ~ '^https://[^[:space:]]+$'),
  course_status text check (course_status in ('scheduled','cancelled','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(kind,atlas_id,post_type,slug),
  foreign key (kind,atlas_id) references public.cima_org_targets(kind,atlas_id),
  check (status<>'published' or (published_at is not null and first_published_at is not null and body is not null)),
  check ((fee_minor is null)=(fee_currency is null)),
  check (post_type='course' or
    (location_kind is null and location_name is null and meeting_point is null and discipline is null
      and level is null and capacity is null and fee_minor is null and registration_url is null and course_status is null)),
  check (status<>'published' or hero_url is null or
    (hero_alt is not null and hero_credit is not null and hero_license is not null and hero_source_url is not null)),
  check (status<>'published' or post_type<>'course' or
    (location_kind is not null and location_name is not null and discipline is not null and level is not null
      and course_status is not null and (location_kind<>'outdoors' or meeting_point is not null)))
);
create index cima_org_posts_board_idx on public.cima_org_posts(kind,atlas_id,published_at desc)
  where status='published';
create index cima_org_posts_course_feed_idx on public.cima_org_posts(published_at desc)
  where status='published' and post_type='course';

create table public.cima_org_course_sessions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.cima_org_posts(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  timezone text not null default 'Europe/Rome' check (timezone='Europe/Rome'),
  meeting_point text check (length(btrim(meeting_point)) between 1 and 400),
  unique (post_id,starts_at)
);
create index cima_org_course_sessions_calendar_idx on public.cima_org_course_sessions(starts_at,post_id);

create function cima_org_private.touch_profile() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (new.kind,new.atlas_id) is distinct from (old.kind,old.atlas_id) then
    raise exception 'profile scope is immutable' using errcode='22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger cima_org_touch_profile before update on public.cima_org_profiles
  for each row execute function cima_org_private.touch_profile();

create function cima_org_private.touch_post() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.first_published_at is not null and new.slug <> old.slug then
    raise exception 'published permalink is immutable' using errcode='22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger cima_org_touch_post before update on public.cima_org_posts
  for each row execute function cima_org_private.touch_post();

create function cima_org_private.guard_session() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_parent public.cima_org_posts;
begin
  select p.* into v_parent from public.cima_org_posts p
    where p.id=(case when tg_op='DELETE' then old.post_id else new.post_id end) for no key update;
  if not found and tg_op='DELETE' then return old; end if; -- parent cascade
  if not found or v_parent.post_type<> 'course' or v_parent.status<>'draft'
      or not cima_org_private.can_edit(v_parent.kind,v_parent.atlas_id) then
    raise exception 'draft course and scoped assignment required' using errcode='42501';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger cima_org_guard_session before insert or update or delete on public.cima_org_course_sessions
  for each row execute function cima_org_private.guard_session();

alter table public.cima_org_profiles enable row level security;
alter table public.cima_org_posts enable row level security;
alter table public.cima_org_course_sessions enable row level security;
revoke all on public.cima_org_profiles,public.cima_org_posts,public.cima_org_course_sessions from public,anon,authenticated;
grant select on public.cima_org_profiles,public.cima_org_posts,public.cima_org_course_sessions to anon,authenticated;
grant insert (kind,atlas_id,description,website_url,contact_email,contact_phone,opening_hours_note)
  on public.cima_org_profiles to authenticated;
grant update (kind,atlas_id,description,website_url,contact_email,contact_phone,opening_hours_note)
  on public.cima_org_profiles to authenticated;
grant insert (kind,atlas_id,post_type,slug,title,summary,body,hero_url,hero_alt,hero_credit,hero_license,
  hero_source_url,location_kind,location_name,meeting_point,discipline,level,capacity,fee_minor,fee_currency,
  registration_url,course_status) on public.cima_org_posts to authenticated;
grant update (slug,title,summary,body,hero_url,hero_alt,hero_credit,hero_license,hero_source_url,location_kind,
  location_name,meeting_point,discipline,level,capacity,fee_minor,fee_currency,registration_url,course_status)
  on public.cima_org_posts to authenticated;
grant delete on public.cima_org_posts to authenticated;
grant insert (post_id,starts_at,ends_at,timezone,meeting_point) on public.cima_org_course_sessions to authenticated;
grant update (starts_at,ends_at,timezone,meeting_point) on public.cima_org_course_sessions to authenticated;
grant delete on public.cima_org_course_sessions to authenticated;

create policy cima_org_profiles_public_read on public.cima_org_profiles
  for select to anon,authenticated using (exists(select 1 from public.cima_org_targets t
    where (t.kind,t.atlas_id)=(cima_org_profiles.kind,cima_org_profiles.atlas_id) and t.active));
create policy cima_org_profiles_scoped_insert on public.cima_org_profiles
  for insert to authenticated with check (cima_org_private.can_edit(kind,atlas_id));
create policy cima_org_profiles_scoped_update on public.cima_org_profiles
  for update to authenticated using (cima_org_private.can_edit(kind,atlas_id))
  with check (cima_org_private.can_edit(kind,atlas_id));

create policy cima_org_posts_public_read on public.cima_org_posts
  for select to anon,authenticated using (status='published' and published_at<=now() and
    exists(select 1 from public.cima_org_targets t
      where (t.kind,t.atlas_id)=(cima_org_posts.kind,cima_org_posts.atlas_id) and t.active));
create policy cima_org_posts_scoped_read on public.cima_org_posts
  for select to authenticated using (cima_org_private.can_edit(kind,atlas_id));
create policy cima_org_posts_scoped_insert on public.cima_org_posts
  for insert to authenticated with check (status='draft' and cima_org_private.can_edit(kind,atlas_id));
create policy cima_org_posts_scoped_update on public.cima_org_posts
  for update to authenticated using (status='draft' and cima_org_private.can_edit(kind,atlas_id))
  with check (status='draft' and cima_org_private.can_edit(kind,atlas_id));
create policy cima_org_posts_scoped_delete on public.cima_org_posts
  for delete to authenticated using (status='draft' and cima_org_private.can_edit(kind,atlas_id));

-- SELECT on a child relies on the parent post RLS, not a bypassing view.
create policy cima_org_sessions_parent_visible on public.cima_org_course_sessions
  for select to anon,authenticated using (exists (select 1 from public.cima_org_posts p
    where p.id=cima_org_course_sessions.post_id and p.post_type='course'));
create policy cima_org_sessions_scoped_insert on public.cima_org_course_sessions for insert to authenticated
  with check (exists (select 1 from public.cima_org_posts p where p.id=cima_org_course_sessions.post_id
    and p.post_type='course' and p.status='draft' and cima_org_private.can_edit(p.kind,p.atlas_id)));
create policy cima_org_sessions_scoped_update on public.cima_org_course_sessions for update to authenticated
  using (exists (select 1 from public.cima_org_posts p where p.id=cima_org_course_sessions.post_id
    and p.post_type='course' and p.status='draft' and cima_org_private.can_edit(p.kind,p.atlas_id)))
  with check (exists (select 1 from public.cima_org_posts p where p.id=cima_org_course_sessions.post_id
    and p.post_type='course' and p.status='draft' and cima_org_private.can_edit(p.kind,p.atlas_id)));
create policy cima_org_sessions_scoped_delete on public.cima_org_course_sessions for delete to authenticated
  using (exists (select 1 from public.cima_org_posts p where p.id=cima_org_course_sessions.post_id
    and p.post_type='course' and p.status='draft' and cima_org_private.can_edit(p.kind,p.atlas_id)));

create function cima_org_private.set_post_status(p_post_id uuid,p_status text)
returns public.cima_org_posts language plpgsql security definer set search_path='' as $$
declare v_post public.cima_org_posts; v_actor uuid := auth.uid();
begin
  if p_status is null or p_status not in ('draft','published','archived') then
    raise exception 'invalid status' using errcode='22023';
  end if;
  select p.* into v_post from public.cima_org_posts p where p.id=p_post_id for no key update;
  if not found or not cima_org_private.can_edit(v_post.kind,v_post.atlas_id) then
    raise exception 'scoped assignment required' using errcode='42501';
  end if;
  if p_status=v_post.status then return v_post; end if;
  if p_status='published' then
    if v_post.status<>'draft' then raise exception 'restore draft before publishing' using errcode='22023'; end if;
    if v_post.post_type='course' and not exists
      (select 1 from public.cima_org_course_sessions s where s.post_id=p_post_id) then
      raise exception 'course requires a scheduled session' using errcode='22023';
    end if;
  end if;
  update public.cima_org_posts p set status=p_status,
    published_at=case when p_status='published' then now() else null end,
    first_published_at=case when p_status='published' then coalesce(p.first_published_at,now()) else p.first_published_at end
    where p.id=p_post_id returning p.* into v_post;
  insert into cima_org_private.audit(actor_id,kind,atlas_id,action,object_id)
    values(v_actor,v_post.kind,v_post.atlas_id,'post_'||p_status,p_post_id);
  return v_post;
end;
$$;

create function public.cima_org_set_post_status(p_post_id uuid,p_status text)
returns public.cima_org_posts language sql security invoker set search_path='' as $$
  select cima_org_private.set_post_status(p_post_id,p_status);
$$;
revoke all on function cima_org_private.touch_profile(),cima_org_private.touch_post(),
  cima_org_private.guard_session(),cima_org_private.set_post_status(uuid,text),
  public.cima_org_set_post_status(uuid,text) from public,anon,authenticated;
grant execute on function cima_org_private.set_post_status(uuid,text),
  public.cima_org_set_post_status(uuid,text) to authenticated;
commit;
