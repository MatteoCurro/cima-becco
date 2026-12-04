begin;
-- Media metadata only: intentionally disabled until the separate worker/storage verification is done.
create table cima_cms_private.settings (
  singleton boolean primary key default true check(singleton),
  upload_enabled boolean not null default false
);
insert into cima_cms_private.settings default values;

create table cima_cms_private.submissions (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  media_kind text not null check(media_kind in ('photo','gpx')),
  declared_mime text not null,
  declared_bytes int not null check(declared_bytes between 1 and 15000000),
  title text not null check(length(btrim(title)) between 1 and 200),
  description text check(length(btrim(description)) between 1 and 1000),
  credit text not null check(length(btrim(credit)) between 1 and 200),
  license text not null check(license in ('CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0')),
  status text not null default 'reserved'
    check(status in ('reserved','sanitized','approved','rejected','expired')),
  quarantine_key text not null unique,
  sanitized_asset_path text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '20 minutes',
  check(expires_at>created_at),
  check(case media_kind when 'photo' then declared_mime in ('image/jpeg','image/png','image/webp')
    else declared_mime='application/gpx+xml' and declared_bytes<=5000000 end),
  check(status not in ('sanitized','approved') or sanitized_asset_path is not null),
  check(sanitized_asset_path is null or sanitized_asset_path = case media_kind
    when 'photo' then 'sanitized/photos/'||id::text||'.webp'
    else 'sanitized/gpx/'||id::text||'.gpx' end)
);
create index cima_cms_submission_user_idx on cima_cms_private.submissions(user_id,created_at desc);
create index cima_cms_submission_queue_idx on cima_cms_private.submissions(status,created_at);

create table cima_cms_private.media_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  submission_id uuid not null,
  action text not null,
  reason text
);
alter table cima_cms_private.settings enable row level security;
alter table cima_cms_private.submissions enable row level security;
alter table cima_cms_private.media_events enable row level security;

-- A separate public projection; not a view over the private queue and never contains original uploads.
create table public.cima_cms_approved_gallery (
  id uuid primary key,
  kind text not null,
  atlas_id text not null,
  image_path text not null check(image_path='sanitized/photos/'||id::text||'.webp'),
  alt text not null,
  credit text not null,
  license text not null,
  principal boolean not null default false,
  approved_at timestamptz not null default now()
);
create index cima_cms_approved_gallery_by_target on public.cima_cms_approved_gallery(kind,atlas_id,approved_at desc);
create unique index cima_cms_approved_gallery_one_principal
  on public.cima_cms_approved_gallery(kind,atlas_id) where principal;
alter table public.cima_cms_approved_gallery enable row level security;
revoke all on public.cima_cms_approved_gallery from public,anon,authenticated;
grant select on public.cima_cms_approved_gallery to anon,authenticated;
create policy cima_cms_approved_gallery_visible on public.cima_cms_approved_gallery
  for select to anon,authenticated using (true);

create function cima_cms_private.account_can_submit() returns boolean
language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from auth.users u where u.id=(select auth.uid()) and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false)
  );
$$;

create function cima_cms_private.upload_capability()
returns table(eligible boolean,reason text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_cms_private.account_can_submit() then return query select false,'verified_email_required'::text;
  elsif not exists(select 1 from cima_cms_private.settings s where s.upload_enabled) then
    return query select false,'uploads_disabled'::text;
  else return query select true,'eligible'::text; end if;
end;
$$;

create function cima_cms_private.reserve_upload(p_kind text,p_atlas_id text,p_media_kind text,p_mime text,
    p_bytes int,p_title text,p_description text,p_credit text,p_license text)
returns table(id uuid,expires_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid(); v_actor uuid:=auth.uid();
begin
  if not exists(select 1 from cima_cms_private.upload_capability() c where c.eligible) then
    raise exception 'verified account and enabled upload pipeline required' using errcode='42501';
  end if;
  if not cima_cms_private.target_is_active(p_kind,p_atlas_id) then
    raise exception 'no active canonical CMS target' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text,77739));
  if (select count(*) from cima_cms_private.submissions s where s.user_id=v_actor
      and s.created_at>now()-interval '24 hours')>=5 or
     (select count(*) from cima_cms_private.submissions s where s.user_id=v_actor
      and ((s.status='reserved' and s.expires_at>now()) or s.status='sanitized'))>=3 then
    raise exception 'upload limit reached' using errcode='22023';
  end if;
  return query insert into cima_cms_private.submissions as s(id,kind,atlas_id,user_id,media_kind,declared_mime,
      declared_bytes,title,description,credit,license,quarantine_key)
    values(v_id,p_kind,p_atlas_id,v_actor,p_media_kind,p_mime,p_bytes,btrim(p_title),btrim(p_description),
      btrim(p_credit),p_license,v_actor::text||'/'||v_id::text)
    returning s.id,s.expires_at;
end;
$$;

create function cima_cms_private.list_review_queue()
returns table(id uuid,kind text,atlas_id text,media_kind text,title text,description text,
  credit text,license text,status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select s.id,s.kind,s.atlas_id,s.media_kind,s.title,s.description,s.credit,s.license,s.status,s.created_at
    from cima_cms_private.submissions s where s.status='sanitized'
    order by s.created_at,s.id limit 100;
end;
$$;

create function cima_cms_private.review_submission(p_submission_id uuid,p_decision text,p_reason text)
returns table(id uuid,status text)
language plpgsql security definer set search_path='' as $$
declare v_submission cima_cms_private.submissions;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_reason is null
      or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'review decision and reason required' using errcode='22023';
  end if;
  select s.* into v_submission from cima_cms_private.submissions s where s.id=p_submission_id for update;
  if not found or v_submission.status<>'sanitized' then
    raise exception 'submission not ready for review' using errcode='22023';
  end if;
  if p_decision='approved' and not cima_cms_private.target_is_active(v_submission.kind,v_submission.atlas_id) then
    raise exception 'no active canonical CMS target' using errcode='22023';
  end if;
  if p_decision='approved' and v_submission.media_kind='photo' then
    insert into public.cima_cms_approved_gallery(id,kind,atlas_id,image_path,alt,credit,license)
      values(v_submission.id,v_submission.kind,v_submission.atlas_id,v_submission.sanitized_asset_path,
        coalesce(v_submission.description,v_submission.title),v_submission.credit,v_submission.license);
  end if;
  insert into cima_cms_private.media_events(actor_id,submission_id,action,reason)
    values(auth.uid(),p_submission_id,'submission_'||p_decision,btrim(p_reason));
  return query update cima_cms_private.submissions s set status=p_decision where s.id=p_submission_id
    returning s.id,s.status;
end;
$$;

create function cima_cms_private.promote_gallery_photo(p_gallery_id uuid,p_replace boolean)
returns public.cima_cms_approved_gallery
language plpgsql security definer set search_path='' as $$
declare v_gallery public.cima_cms_approved_gallery; v_static boolean; v_existing uuid;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  select g.* into v_gallery from public.cima_cms_approved_gallery g where g.id=p_gallery_id;
  if not found or not cima_cms_private.target_is_active(v_gallery.kind,v_gallery.atlas_id) then
    raise exception 'approved gallery item for active target required' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_gallery.kind||':'||v_gallery.atlas_id,94213));
  select t.has_approved_static_principal into v_static from cima_cms_private.targets t
    where (t.kind,t.atlas_id)=(v_gallery.kind,v_gallery.atlas_id);
  select g.id into v_existing from public.cima_cms_approved_gallery g
    where (g.kind,g.atlas_id)=(v_gallery.kind,v_gallery.atlas_id) and g.principal;
  if v_existing=p_gallery_id then
    select g.* into v_gallery from public.cima_cms_approved_gallery g where g.id=p_gallery_id;
    return v_gallery;
  elsif not coalesce(p_replace,false) and (v_static is distinct from false or v_existing is not null) then
    raise exception 'principal exists or is unverified; explicit replacement required' using errcode='22023';
  end if;
  update public.cima_cms_approved_gallery g set principal=false where g.id=v_existing;
  update public.cima_cms_approved_gallery g set principal=true where g.id=p_gallery_id returning g.* into v_gallery;
  insert into cima_cms_private.media_events(actor_id,submission_id,action)
    values(auth.uid(),p_gallery_id,case when coalesce(p_replace,false) then 'principal_explicit_replace' else 'principal_promote' end);
  return v_gallery;
end;
$$;

create function public.cima_cms_upload_capability()
returns table(eligible boolean,reason text)
language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.upload_capability();
$$;
create function public.cima_cms_reserve_upload(p_kind text,p_atlas_id text,p_media_kind text,p_mime text,
  p_bytes int,p_title text,p_description text,p_credit text,p_license text)
returns table(id uuid,expires_at timestamptz)
language sql security invoker set search_path='' as $$
  select * from cima_cms_private.reserve_upload(p_kind,p_atlas_id,p_media_kind,p_mime,p_bytes,p_title,p_description,p_credit,p_license);
$$;
create function public.cima_cms_list_review_queue()
returns table(id uuid,kind text,atlas_id text,media_kind text,title text,description text,credit text,license text,status text,created_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.list_review_queue();
$$;
create function public.cima_cms_review_submission(p_submission_id uuid,p_decision text,p_reason text)
returns table(id uuid,status text)
language sql security invoker set search_path='' as $$
  select * from cima_cms_private.review_submission(p_submission_id,p_decision,p_reason);
$$;
create function public.cima_cms_promote_gallery_photo(p_gallery_id uuid,p_replace boolean default false)
returns public.cima_cms_approved_gallery language sql security invoker set search_path='' as $$
  select cima_cms_private.promote_gallery_photo(p_gallery_id,p_replace);
$$;

revoke all on function cima_cms_private.account_can_submit(),cima_cms_private.upload_capability(),
  cima_cms_private.reserve_upload(text,text,text,text,int,text,text,text,text),cima_cms_private.list_review_queue(),
  cima_cms_private.review_submission(uuid,text,text),cima_cms_private.promote_gallery_photo(uuid,boolean)
  from public,anon,authenticated;
grant execute on function cima_cms_private.upload_capability(),
  cima_cms_private.reserve_upload(text,text,text,text,int,text,text,text,text),cima_cms_private.list_review_queue(),
  cima_cms_private.review_submission(uuid,text,text),cima_cms_private.promote_gallery_photo(uuid,boolean)
  to authenticated;
revoke all on function public.cima_cms_upload_capability(),
  public.cima_cms_reserve_upload(text,text,text,text,int,text,text,text,text),public.cima_cms_list_review_queue(),
  public.cima_cms_review_submission(uuid,text,text),public.cima_cms_promote_gallery_photo(uuid,boolean)
  from public,anon,authenticated;
grant execute on function public.cima_cms_upload_capability(),
  public.cima_cms_reserve_upload(text,text,text,text,int,text,text,text,text),public.cima_cms_list_review_queue(),
  public.cima_cms_review_submission(uuid,text,text),public.cima_cms_promote_gallery_photo(uuid,boolean)
  to authenticated;
commit;
