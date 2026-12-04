begin;
create schema cima_cms_private;
revoke all on schema cima_cms_private from public,anon,authenticated;
grant usage on schema cima_cms_private to authenticated;

-- Identity keys come from canonical Atlas snapshots, never from editable display slugs.
-- For CAI and gyms, cima_org_targets remains authoritative: this table only supplies optional static-cover metadata.
create table cima_cms_private.targets (
  kind text not null check (kind in ('cai','gym','trail','route','trekking','ferrata','summit','refuge','bivouac',
    'settlement','municipality','lake','pass','person','climbing_crag','climbing_sector','climbing_route',
    'park','waterfall','water_point','viewpoint','valley')),
  atlas_id text not null check (length(atlas_id) between 1 and 200 and atlas_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]*$'),
  active boolean not null default true,
  has_approved_static_principal boolean,
  primary key (kind,atlas_id)
);
create table cima_cms_private.revisions (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  atlas_id text not null,
  revision_no integer not null check (revision_no>0),
  parent_revision_id uuid,
  restored_from_id uuid,
  content jsonb not null check (jsonb_typeof(content)='object' and pg_column_size(content)<=16384),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind,atlas_id,id),
  unique (kind,atlas_id,revision_no),
  foreign key (kind,atlas_id,parent_revision_id) references cima_cms_private.revisions(kind,atlas_id,id),
  foreign key (kind,atlas_id,restored_from_id) references cima_cms_private.revisions(kind,atlas_id,id)
);
create table cima_cms_private.entries (
  kind text not null,
  atlas_id text not null,
  revision_id uuid not null,
  primary key (kind,atlas_id),
  foreign key (kind,atlas_id,revision_id) references cima_cms_private.revisions(kind,atlas_id,id)
);
alter table cima_cms_private.targets enable row level security;
alter table cima_cms_private.revisions enable row level security;
alter table cima_cms_private.entries enable row level security;

create function cima_cms_private.target_is_active(p_kind text,p_atlas_id text) returns boolean
language sql stable security invoker set search_path='' as $$
  select case when p_kind in ('cai','gym') then exists (
    select 1 from public.cima_org_targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
  ) else exists (
    select 1 from cima_cms_private.targets t where (t.kind,t.atlas_id)=(p_kind,p_atlas_id) and t.active
  ) end;
$$;

create function cima_cms_private.validate_content(p_kind text,p_content jsonb) returns void
language plpgsql immutable security invoker set search_path='' as $$
declare v_key text; v_value jsonb; v_text text; v_max int;
begin
  if p_content is null or jsonb_typeof(p_content)<>'object' or pg_column_size(p_content)>16384 then
    raise exception 'expected bounded content object' using errcode='22023';
  end if;
  for v_key,v_value in select * from jsonb_each(p_content) loop
    v_max:=case when v_key='description' then 2000
      when v_key='opening_hours_note' and p_kind='gym' then 1500
      when v_key='website_url' and p_kind in ('gym','cai') then 1000
      when v_key='contact_email' and p_kind in ('gym','cai') then 254
      when v_key='contact_phone' and p_kind in ('gym','cai') then 40 else 0 end;
    if v_max=0 or jsonb_typeof(v_value) not in ('string','null') then
      raise exception 'unsupported CMS field/value: %',v_key using errcode='22023';
    end if;
    if jsonb_typeof(v_value)='null' then continue; end if;
    v_text:=v_value #>> '{}';
    if length(btrim(v_text)) not between 1 and v_max
      or (v_key='website_url' and v_text !~ '^https://[^[:space:]@]+$')
      or (v_key='contact_email' and v_text !~ '^[^@[:space:]]+@[^@[:space:]]+$')
      or (v_key='contact_phone' and v_text !~ '^[+0-9(). -]{5,40}$') then
      raise exception 'invalid CMS field: %',v_key using errcode='22023';
    end if;
  end loop;
end;
$$;

create function cima_cms_private.get_entry(p_kind text,p_atlas_id text)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select e.kind,e.atlas_id,r.id,r.revision_no,r.content,r.created_at
    from cima_cms_private.entries e join cima_cms_private.revisions r
      on (r.kind,r.atlas_id,r.id)=(e.kind,e.atlas_id,e.revision_id)
    where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
end;
$$;

create function cima_cms_private.list_revisions(p_kind text,p_atlas_id text)
returns table(id uuid,revision_no integer,parent_revision_id uuid,restored_from_id uuid,content jsonb,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  return query select r.id,r.revision_no,r.parent_revision_id,r.restored_from_id,r.content,r.created_at
    from cima_cms_private.revisions r where (r.kind,r.atlas_id)=(p_kind,p_atlas_id)
    order by r.revision_no desc limit 200;
end;
$$;

create function cima_cms_private.write_revision(p_kind text,p_atlas_id text,p_expected_revision_id uuid,
    p_payload jsonb,p_restore_id uuid)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare v_current_id uuid; v_prev_no integer; v_revision cima_cms_private.revisions; v_payload jsonb:=p_payload;
begin
  if not cima_org_private.is_admin() then raise exception 'administrator required' using errcode='42501'; end if;
  if not cima_cms_private.target_is_active(p_kind,p_atlas_id) then
    raise exception 'no active canonical CMS target' using errcode='22023';
  end if;
  -- Serializes even the first INSERT, and keeps restore/save on one optimistic chain.
  perform pg_advisory_xact_lock(hashtextextended(p_kind||':'||p_atlas_id,5491));
  select e.revision_id,r.revision_no into v_current_id,v_prev_no from cima_cms_private.entries e
    join cima_cms_private.revisions r on (r.kind,r.atlas_id,r.id)=(e.kind,e.atlas_id,e.revision_id)
    where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
  if p_expected_revision_id is distinct from v_current_id then
    -- Stale input is permanent until reloaded, not a serialization failure that PostgREST retries.
    raise exception 'stale editorial revision; reload before saving' using errcode='PT409';
  end if;
  if p_restore_id is not null then
    select r.content into v_payload from cima_cms_private.revisions r
      where (r.kind,r.atlas_id,r.id)=(p_kind,p_atlas_id,p_restore_id);
    if not found then raise exception 'revision does not belong to this record' using errcode='22023'; end if;
  end if;
  perform cima_cms_private.validate_content(p_kind,v_payload);
  insert into cima_cms_private.revisions(kind,atlas_id,revision_no,parent_revision_id,restored_from_id,content,created_by)
    values(p_kind,p_atlas_id,coalesce(v_prev_no,0)+1,v_current_id,p_restore_id,v_payload,auth.uid())
    returning * into v_revision;
  if v_current_id is null then
    insert into cima_cms_private.entries(kind,atlas_id,revision_id) values(p_kind,p_atlas_id,v_revision.id);
  else
    update cima_cms_private.entries e set revision_id=v_revision.id where (e.kind,e.atlas_id)=(p_kind,p_atlas_id);
  end if;
  return query select v_revision.kind,v_revision.atlas_id,v_revision.id,v_revision.revision_no,
    v_revision.content,v_revision.created_at;
end;
$$;

create function public.cima_cms_get_entry(p_kind text,p_atlas_id text)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.get_entry(p_kind,p_atlas_id);
$$;
create function public.cima_cms_list_revisions(p_kind text,p_atlas_id text)
returns table(id uuid,revision_no integer,parent_revision_id uuid,restored_from_id uuid,content jsonb,created_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from cima_cms_private.list_revisions(p_kind,p_atlas_id);
$$;
create function public.cima_cms_save_revision(p_kind text,p_atlas_id text,p_expected_revision_id uuid,p_content jsonb)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language sql security invoker set search_path='' as $$
  select * from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected_revision_id,p_content,null);
$$;
create function public.cima_cms_restore_revision(p_kind text,p_atlas_id text,p_expected_revision_id uuid,p_revision_id uuid)
returns table(kind text,atlas_id text,revision_id uuid,revision_no integer,content jsonb,updated_at timestamptz)
language sql security invoker set search_path='' as $$
  select * from cima_cms_private.write_revision(p_kind,p_atlas_id,p_expected_revision_id,null,p_revision_id);
$$;
revoke all on all functions in schema cima_cms_private from public,anon,authenticated;
grant execute on function cima_cms_private.get_entry(text,text),cima_cms_private.list_revisions(text,text),
  cima_cms_private.write_revision(text,text,uuid,jsonb,uuid) to authenticated;
revoke all on function public.cima_cms_get_entry(text,text),public.cima_cms_list_revisions(text,text),
  public.cima_cms_save_revision(text,text,uuid,jsonb),public.cima_cms_restore_revision(text,text,uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.cima_cms_get_entry(text,text),public.cima_cms_list_revisions(text,text),
  public.cima_cms_save_revision(text,text,uuid,jsonb),public.cima_cms_restore_revision(text,text,uuid,uuid)
  to authenticated;
commit;
