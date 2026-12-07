begin;
-- Normalized GPX submission storage, no browser upload to the legacy public routes/GPX bucket.
-- Raw XML/files, timestamps, photos and personal metadata never enter this repository or database.
create table cima_cms_private.gpx_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  metadata jsonb not null check(jsonb_typeof(metadata)='object' and pg_column_size(metadata)<=12000),
  segments jsonb not null check(jsonb_typeof(segments)='array'),
  point_count integer not null check(point_count between 2 and 20000),
  segment_count integer not null check(segment_count between 1 and 100),
  distance_m bigint not null check(distance_m>0),
  gain_m integer,
  loss_m integer,
  status text not null check(status in ('pending','approved','rejected','withdrawn')),
  track_fingerprint text not null check(track_fingerprint~'^[a-f0-9]{64}$'),
  review_reasons text[] not null default '{}',
  share_requested boolean not null default false,
  public_id uuid unique,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index cima_gpx_account_duplicate_idx on cima_cms_private.gpx_contributions(user_id,track_fingerprint)
  where status in ('pending','approved');
create table cima_cms_private.gpx_atlas_links (
  submission_id uuid not null references cima_cms_private.gpx_contributions(id) on delete cascade,
  atlas_kind text not null,
  atlas_id text not null,
  relation_kind text not null default 'related' check(relation_kind in ('related','partially_overlaps','starts_near')),
  stage text not null default 'candidate' check(stage in ('candidate','user_confirmed','reviewed')),
  evidence_method text not null check(evidence_method in ('user_suggestion','spatial_overlap','editorial_review')),
  primary key(submission_id,atlas_kind,atlas_id,relation_kind)
);
alter table cima_cms_private.gpx_atlas_links enable row level security;

-- A projection of explicitly opted-in, approved community routes, never an Atlas identity or itinerary.
create table public.cima_community_tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null check(category in ('hike','trail','ferrata')),
  description text,
  difficulty_reported text,
  segments jsonb not null,
  point_count integer not null,
  segment_count integer not null,
  distance_m bigint not null,
  gain_m integer,
  loss_m integer,
  license text not null check(license='CC-BY-4.0'),
  is_indexable boolean not null default false check(not is_indexable),
  label text not null default 'Traccia community, non itinerario ufficiale'
    check(label='Traccia community, non itinerario ufficiale'),
  shared_at timestamptz not null default now()
);
alter table public.cima_community_tracks enable row level security;
revoke all on public.cima_community_tracks from public,anon,authenticated;
grant select on public.cima_community_tracks to anon,authenticated;
create policy cima_community_tracks_public_read on public.cima_community_tracks for select to anon,authenticated using (true);
alter table cima_cms_private.gpx_contributions add foreign key(public_id) references public.cima_community_tracks(id);


create function cima_cms_private.remove_deleted_gpx_projection() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.public_id is not null then
    delete from public.cima_community_tracks t where t.id=old.public_id;
  end if;
  return old;
end;
$$;
revoke all on function cima_cms_private.remove_deleted_gpx_projection() from public,anon,authenticated;
create trigger cima_gpx_cleanup_public_after_delete after delete on cima_cms_private.gpx_contributions
  for each row execute function cima_cms_private.remove_deleted_gpx_projection();

create index cima_gpx_contributions_author_idx on cima_cms_private.gpx_contributions(user_id,created_at desc);
create index cima_gpx_contributions_review_idx on cima_cms_private.gpx_contributions(status,created_at);
create table cima_cms_private.gpx_reviews (
  submission_id uuid primary key references cima_cms_private.gpx_contributions(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  reason text not null check(length(btrim(reason)) between 1 and 1000),
  decision text not null check(decision in ('approved','rejected')),
  at timestamptz not null default now()
);
alter table cima_cms_private.gpx_contributions enable row level security;
alter table cima_cms_private.gpx_reviews enable row level security;

-- Keep GPX eligibility independent of the unapplied generic media/Storage migration.
create function cima_cms_private.gpx_account_can_submit() returns boolean
language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from auth.users u where u.id=(select auth.uid()) and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous,false)
  );
$$;
revoke all on function cima_cms_private.gpx_account_can_submit() from public,anon,authenticated;

create function cima_cms_private.gpx_capability()
returns table(eligible boolean,reason text,max_points int,max_segments int,max_payload_bytes int,photo_enabled boolean)
language sql stable security definer set search_path='' as $$
  select v,case when v then 'eligible' else 'verified_email_required' end,20000,100,1500000,false
  from (select cima_cms_private.gpx_account_can_submit() v) s;
$$;

create function cima_cms_private.validate_gpx_metadata(p_meta jsonb,p_photo_ticket uuid)
returns void language plpgsql stable security invoker set search_path='' as $$
declare v_key text; v_value jsonb; v_limit int; v_candidate jsonb; v_kind text; v_id text;
  v_relation_key text; v_seen text[]:='{}';
begin
  if p_meta is null or jsonb_typeof(p_meta)<>'object' or octet_length(p_meta::text)>12000 then
    raise exception 'expected bounded GPX metadata' using errcode='22023';
  end if;
  if p_photo_ticket is not null or (p_meta ? 'photo_point' and p_meta->'photo_point'<>'null'::jsonb) then
    raise exception 'GPX photo quarantine is not enabled' using errcode='22023';
  end if;
  if jsonb_typeof(p_meta->'title') is distinct from 'string' or
    length(btrim(p_meta->>'title')) not between 1 and 160 or
    coalesce(p_meta->>'category','') not in ('hike','trail','ferrata') or
    p_meta->>'license' is distinct from 'CC-BY-4.0' or p_meta->>'consent_version' is distinct from 'gpx-v1' then
    raise exception 'title, category and auditable license consent required' using errcode='22023';
  end if;
  if p_meta ? 'share_publicly' and jsonb_typeof(p_meta->'share_publicly')<>'boolean' then
    raise exception 'share_publicly requires a boolean' using errcode='22023';
  end if;
  for v_key,v_value in select * from jsonb_each(p_meta) loop
    if v_key in ('title','category','license','consent_version','photo_point','share_publicly') then continue; end if;
    if v_key='relation_candidates' then
      if jsonb_typeof(v_value)<>'array' or jsonb_array_length(v_value)>12 then
        raise exception 'invalid related entity list' using errcode='22023';
      end if;
      for v_candidate in select value from jsonb_array_elements(v_value) loop
        if jsonb_typeof(v_candidate)<>'object' or jsonb_typeof(v_candidate->'kind') is distinct from 'string'
          or jsonb_typeof(v_candidate->'atlas_id') is distinct from 'string' or
          (v_candidate - 'kind' - 'atlas_id')<>'{}'::jsonb then
          raise exception 'canonical relation keys required' using errcode='22023';
        end if;
        v_kind:=v_candidate->>'kind'; v_id:=v_candidate->>'atlas_id'; v_relation_key:=v_kind||':'||v_id;
        if v_kind not in ('trail','route','trekking','ferrata','summit','refuge','bivouac','settlement',
            'municipality','lake','pass','climbing_crag','climbing_sector','park') or
          not cima_cms_private.target_is_active(v_kind,v_id) or v_relation_key=any(v_seen) then
          raise exception 'unknown or duplicate Atlas relation' using errcode='22023';
        end if;
        v_seen:=array_append(v_seen,v_relation_key);
      end loop;
      continue;
    end if;
    v_limit:=case when v_key='description' then 2000 when v_key in ('region','municipality') then 100
      when v_key='difficulty' then 80 else 0 end;
    if v_limit=0 or jsonb_typeof(v_value) not in ('null','string') or
      (jsonb_typeof(v_value)='string' and length(btrim(v_value#>>'{}')) not between 1 and v_limit) then
      raise exception 'unsupported GPX metadata field: %',v_key using errcode='22023';
    end if;
  end loop;
end;
$$;

create function cima_cms_private.gpx_distance_m(p_lng1 double precision,p_lat1 double precision,
  p_lng2 double precision,p_lat2 double precision) returns double precision
language sql immutable strict security invoker set search_path='' as $$
  select 12742017.6*asin(sqrt(greatest(0,least(1,
    sin(radians((p_lat2-p_lat1)/2))^2+cos(radians(p_lat1))*cos(radians(p_lat2))*sin(radians((p_lng2-p_lng1)/2))^2
  ))));
$$;
create function cima_cms_private.measure_gpx(p_segments jsonb,p_category text)
returns table(point_count int,segment_count int,distance_m bigint,gain_m int,loss_m int,review_reasons text[])
language plpgsql immutable security invoker set search_path='' as $$
declare v_s jsonb; v_p jsonb; v_pcount int:=0; v_segments int; v_links int:=0; v_height_links int:=0;
  v_lng double precision; v_lat double precision; v_ele double precision;
  v_prev_lng double precision; v_prev_lat double precision; v_prev_ele double precision;
  v_d double precision:=0; v_gain double precision:=0; v_loss double precision:=0; v_leg double precision;
  v_end_lng double precision; v_end_lat double precision; v_big_jump boolean:=false; v_big_gap boolean:=false;
begin
  if p_segments is null or jsonb_typeof(p_segments)<>'array' or octet_length(p_segments::text)>1500000 then
    raise exception 'GPX must contain bounded normalized segments' using errcode='22023';
  end if;
  review_reasons:='{}';
  v_segments:=jsonb_array_length(p_segments);
  if v_segments not between 1 and 100 then raise exception 'invalid GPX segment count' using errcode='22023'; end if;
  for v_s in select value from jsonb_array_elements(p_segments) loop
    if jsonb_typeof(v_s)<>'array' or jsonb_array_length(v_s)<2 then
      raise exception 'each GPX segment requires at least two points' using errcode='22023';
    end if;
    v_prev_lng:=null; v_prev_lat:=null; v_prev_ele:=null;
    for v_p in select value from jsonb_array_elements(v_s) loop
      v_pcount:=v_pcount+1;
      if v_pcount>20000 or jsonb_typeof(v_p)<>'array' or jsonb_array_length(v_p) not between 2 and 3
        or jsonb_typeof(v_p->0) is distinct from 'number' or jsonb_typeof(v_p->1) is distinct from 'number'
        or coalesce(jsonb_typeof(v_p->2),'null') not in ('null','number') then
        raise exception 'invalid GPX point or point limit exceeded' using errcode='22023';
      end if;
      if (v_p->>0)::numeric not between -180 and 180 or (v_p->>1)::numeric not between -90 and 90 or
        ((v_p->>2) is not null and (v_p->>2)::numeric not between -500 and 9000) then
        raise exception 'GPX coordinate or elevation is out of bounds' using errcode='22023';
      end if;
      v_lng:=(v_p->>0)::double precision; v_lat:=(v_p->>1)::double precision; v_ele:=(v_p->>2)::double precision;
      if v_prev_lat is not null then
        v_links:=v_links+1;
        v_leg:=cima_cms_private.gpx_distance_m(v_prev_lng,v_prev_lat,v_lng,v_lat);
        if v_leg>(case when p_category='ferrata' then 600 else 1500 end) then v_big_jump:=true; end if;
        v_d:=v_d+v_leg;
        if v_ele is not null and v_prev_ele is not null then
          v_height_links:=v_height_links+1;
          v_gain:=v_gain+greatest(0,v_ele-v_prev_ele);
          v_loss:=v_loss+greatest(0,v_prev_ele-v_ele);
        end if;
      elsif v_end_lat is not null then
        if cima_cms_private.gpx_distance_m(v_end_lng,v_end_lat,v_lng,v_lat)>
            (case when p_category='ferrata' then 4000 else 8000 end) then v_big_gap:=true; end if;
      end if;
      v_prev_lng:=v_lng; v_prev_lat:=v_lat; v_prev_ele:=v_ele;
    end loop;
    v_end_lat:=v_prev_lat; v_end_lng:=v_prev_lng;
  end loop;
  if round(v_d)<1 then raise exception 'GPX track is stationary or too short' using errcode='22023'; end if;
  if v_big_jump then review_reasons:=array_append(review_reasons,'large_point_jump'); end if;
  if v_big_gap then review_reasons:=array_append(review_reasons,'large_segment_gap'); end if;
  if v_pcount<4 and v_d>500 then review_reasons:=array_append(review_reasons,'sparse_geometry'); end if;
  if p_category='ferrata' and v_d>80000 then review_reasons:=array_append(review_reasons,'ferrata_distance_review'); end if;
  return query select v_pcount,v_segments,round(v_d)::bigint,case when v_height_links=v_links then round(v_gain)::int end,
    case when v_height_links=v_links then round(v_loss)::int end,review_reasons;
end;
$$;


-- Call only after a locked ownership or moderator authorization check.
create function cima_cms_private.project_gpx(p_row cima_cms_private.gpx_contributions) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_public uuid;
begin
  if p_row.status<>'approved' or not p_row.share_requested then return null; end if;
  if p_row.public_id is not null then return p_row.public_id; end if;
  insert into public.cima_community_tracks(title,category,description,difficulty_reported,segments,point_count,segment_count,
      distance_m,gain_m,loss_m,license)
    values(p_row.metadata->>'title',p_row.metadata->>'category',p_row.metadata->>'description',p_row.metadata->>'difficulty',
      p_row.segments,p_row.point_count,p_row.segment_count,p_row.distance_m,p_row.gain_m,p_row.loss_m,p_row.metadata->>'license')
    returning id into v_public;
  update cima_cms_private.gpx_contributions g set public_id=v_public where g.id=p_row.id;
  return v_public;
end;
$$;

create function cima_cms_private.submit_gpx(p_metadata jsonb,p_segments jsonb,p_photo_ticket uuid)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid)
language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_m record; v_row cima_cms_private.gpx_contributions; v_public uuid;
begin
  if not cima_cms_private.gpx_account_can_submit() then raise exception 'verified email required' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text,989123));
  if (select count(*) from cima_cms_private.gpx_contributions g where g.user_id=v_actor and
      g.created_at>now()-interval '24 hours')>=5 or
     (select count(*) from cima_cms_private.gpx_contributions g where g.user_id=v_actor and g.status='pending')>=3 then
    raise exception 'GPX contribution limit reached' using errcode='22023';
  end if;
  perform cima_cms_private.validate_gpx_metadata(p_metadata,p_photo_ticket);
  select * into strict v_m from cima_cms_private.measure_gpx(p_segments,p_metadata->>'category');
  insert into cima_cms_private.gpx_contributions as g(user_id,metadata,segments,point_count,segment_count,
      distance_m,gain_m,loss_m,track_fingerprint,status,review_reasons,share_requested)
    values(v_actor,p_metadata-'share_publicly'-'photo_point'-'relation_candidates',p_segments,v_m.point_count,
      v_m.segment_count,v_m.distance_m,v_m.gain_m,v_m.loss_m,
      encode(sha256(convert_to(p_segments::text,'UTF8')),'hex'),
      case when cardinality(v_m.review_reasons)=0 then 'approved' else 'pending' end,v_m.review_reasons,
      coalesce((p_metadata->>'share_publicly')::boolean,false)) returning g.* into v_row;
  insert into cima_cms_private.gpx_atlas_links(submission_id,atlas_kind,atlas_id,evidence_method)
    select v_row.id,c->>'kind',c->>'atlas_id','user_suggestion'
    from jsonb_array_elements(coalesce(p_metadata->'relation_candidates','[]'::jsonb)) c;
  v_public:=cima_cms_private.project_gpx(v_row);
  return query select v_row.id,v_row.status,v_row.created_at,v_row.review_reasons,v_public;
end;
$$;

create function cima_cms_private.gpx_my_submissions()
returns table(id uuid,title text,category text,status text,created_at timestamptz,reviewed_at timestamptz,review_reasons text[],public_id uuid)
language sql stable security definer set search_path='' as $$
  select g.id,g.metadata->>'title',g.metadata->>'category',g.status,g.created_at,g.reviewed_at,g.review_reasons,g.public_id
    from cima_cms_private.gpx_contributions g where g.user_id=(select auth.uid())
    and cima_cms_private.gpx_account_can_submit()
    order by g.created_at desc,g.id limit 100;
$$;

create function cima_cms_private.gpx_review_queue()
returns table(id uuid,title text,category text,point_count int,segment_count int,distance_m bigint,created_at timestamptz,review_reasons text[])
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select g.id,g.metadata->>'title',g.metadata->>'category',g.point_count,g.segment_count,g.distance_m,g.created_at,g.review_reasons
    from cima_cms_private.gpx_contributions g where g.status='pending' order by g.created_at,g.id limit 100;
end;
$$;

create function cima_cms_private.gpx_review_detail(p_submission_id uuid)
returns table(id uuid,metadata jsonb,segments jsonb,point_count int,segment_count int,distance_m bigint,gain_m int,
  loss_m int,status text,created_at timestamptz,review_reasons text[])
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select g.id,g.metadata,g.segments,g.point_count,g.segment_count,g.distance_m,g.gain_m,g.loss_m,g.status,g.created_at,g.review_reasons
    from cima_cms_private.gpx_contributions g where g.id=p_submission_id;
end;
$$;

create function cima_cms_private.review_gpx(p_submission_id uuid,p_decision text,p_reason text)
returns table(id uuid,status text,reviewed_at timestamptz,public_id uuid)
language plpgsql security definer set search_path='' as $$
declare v_row cima_cms_private.gpx_contributions; v_public uuid;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or p_reason is null
      or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'review decision and reason required' using errcode='22023';
  end if;
  select g.* into v_row from cima_cms_private.gpx_contributions g where g.id=p_submission_id for update;
  if not found or v_row.status<>'pending' then raise exception 'GPX submission not pending' using errcode='22023'; end if;
  insert into cima_cms_private.gpx_reviews(submission_id,reviewer_id,reason,decision)
    values(p_submission_id,auth.uid(),btrim(p_reason),p_decision);
  update cima_cms_private.gpx_contributions g set status=p_decision,reviewed_at=now()
    where g.id=p_submission_id returning g.* into v_row;
  v_public:=cima_cms_private.project_gpx(v_row);
  return query select v_row.id,v_row.status,v_row.reviewed_at,v_public;
end;
$$;

create function public.cima_gpx_contribution_capability()
returns table(eligible boolean,reason text,max_points int,max_segments int,max_payload_bytes int,photo_enabled boolean)
language sql stable security invoker set search_path='' as $$ select * from cima_cms_private.gpx_capability(); $$;
create function public.cima_gpx_submit(p_metadata jsonb,p_segments jsonb,p_photo_ticket uuid default null)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.submit_gpx(p_metadata,p_segments,p_photo_ticket);
$$;
create function public.cima_gpx_list_my_submissions()
returns table(id uuid,title text,category text,status text,created_at timestamptz,reviewed_at timestamptz,review_reasons text[],public_id uuid)
language sql stable security invoker set search_path='' as $$ select * from cima_cms_private.gpx_my_submissions(); $$;
create function public.cima_gpx_list_review_queue()
returns table(id uuid,title text,category text,point_count int,segment_count int,distance_m bigint,created_at timestamptz,review_reasons text[])
language sql stable security invoker set search_path='' as $$ select * from cima_cms_private.gpx_review_queue(); $$;
create function public.cima_gpx_review_detail(p_submission_id uuid)
returns table(id uuid,metadata jsonb,segments jsonb,point_count int,segment_count int,distance_m bigint,gain_m int,
  loss_m int,status text,created_at timestamptz,review_reasons text[]) language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.gpx_review_detail(p_submission_id);
$$;
create function public.cima_gpx_review(p_submission_id uuid,p_decision text,p_reason text)
returns table(id uuid,status text,reviewed_at timestamptz,public_id uuid) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.review_gpx(p_submission_id,p_decision,p_reason);
$$;

create function cima_cms_private.set_gpx_visibility(p_submission_id uuid,p_share_publicly boolean,p_withdraw boolean)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid) language plpgsql security definer set search_path='' as $$
declare v_row cima_cms_private.gpx_contributions; v_public uuid; v_previous uuid; v_actor uuid:=auth.uid();
begin
  if v_actor is null or p_share_publicly is null or p_withdraw is null or (p_share_publicly and p_withdraw) then
    raise exception 'record owner required' using errcode='42501';
  end if;
  select g.* into v_row from cima_cms_private.gpx_contributions g
    where g.id=p_submission_id and g.user_id=v_actor for update;
  if not found then raise exception 'record owner required' using errcode='42501'; end if;
  if v_row.status in ('withdrawn','rejected') then raise exception 'not an active track' using errcode='22023'; end if;
  if p_share_publicly and (not cima_cms_private.gpx_account_can_submit() or v_row.status<>'approved') then
    raise exception 'approved track and verified account required' using errcode='42501';
  end if;
  v_previous:=v_row.public_id;
  update cima_cms_private.gpx_contributions g set
    share_requested=p_share_publicly,
    public_id=case when p_share_publicly then g.public_id else null end,
    status=case when p_withdraw then 'withdrawn' else g.status end
    where g.id=p_submission_id returning g.* into v_row;
  if not p_share_publicly then
    delete from public.cima_community_tracks t where t.id=v_previous;
  else
    v_public:=cima_cms_private.project_gpx(v_row);
  end if;
  return query select v_row.id,v_row.status,v_row.created_at,v_row.review_reasons,v_public;
end;
$$;

create function public.cima_gpx_set_visibility(p_submission_id uuid,p_share_publicly boolean)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.set_gpx_visibility(p_submission_id,p_share_publicly,false);
$$;
create function public.cima_gpx_withdraw(p_submission_id uuid)
returns table(id uuid,status text,created_at timestamptz,review_reasons text[],public_id uuid) language sql security invoker set search_path='' as $$
  select * from cima_cms_private.set_gpx_visibility(p_submission_id,false,true);
$$;

revoke all on function cima_cms_private.validate_gpx_metadata(jsonb,uuid), cima_cms_private.measure_gpx(jsonb,text),
  cima_cms_private.gpx_distance_m(double precision,double precision,double precision,double precision),
  cima_cms_private.project_gpx(cima_cms_private.gpx_contributions),
  cima_cms_private.gpx_capability(),cima_cms_private.submit_gpx(jsonb,jsonb,uuid),cima_cms_private.gpx_my_submissions(),
  cima_cms_private.gpx_review_queue(),cima_cms_private.gpx_review_detail(uuid),cima_cms_private.review_gpx(uuid,text,text),
  cima_cms_private.set_gpx_visibility(uuid,boolean,boolean)
  from public,anon,authenticated;
grant execute on function cima_cms_private.gpx_capability(),cima_cms_private.submit_gpx(jsonb,jsonb,uuid),
  cima_cms_private.gpx_my_submissions(),cima_cms_private.gpx_review_queue(),cima_cms_private.gpx_review_detail(uuid),
  cima_cms_private.review_gpx(uuid,text,text),cima_cms_private.set_gpx_visibility(uuid,boolean,boolean) to authenticated;
revoke all on function public.cima_gpx_contribution_capability(),public.cima_gpx_submit(jsonb,jsonb,uuid),
  public.cima_gpx_list_my_submissions(),public.cima_gpx_list_review_queue(),public.cima_gpx_review_detail(uuid),
  public.cima_gpx_review(uuid,text,text),public.cima_gpx_set_visibility(uuid,boolean),public.cima_gpx_withdraw(uuid) from public,anon,authenticated;
grant execute on function public.cima_gpx_contribution_capability(),public.cima_gpx_submit(jsonb,jsonb,uuid),
  public.cima_gpx_list_my_submissions(),public.cima_gpx_list_review_queue(),public.cima_gpx_review_detail(uuid),
  public.cima_gpx_review(uuid,text,text),public.cima_gpx_set_visibility(uuid,boolean),public.cima_gpx_withdraw(uuid) to authenticated;
commit;
