begin;
-- Public community tracks only. Apply after the dynamic permalink and separate sitemap routes work in staging.
alter table cima_cms_private.gpx_contributions add column stable_public_id uuid not null default gen_random_uuid();
update cima_cms_private.gpx_contributions g set stable_public_id=g.public_id where g.public_id is not null;
alter table cima_cms_private.gpx_contributions add unique(stable_public_id);
alter table cima_cms_private.gpx_contributions add check(public_id is null or public_id=stable_public_id);

alter table public.cima_community_tracks drop constraint cima_community_tracks_is_indexable_check;
alter table public.cima_community_tracks alter column is_indexable set default true;
update public.cima_community_tracks set is_indexable=true;
alter table public.cima_community_tracks add constraint cima_community_tracks_active_public_index_check check(is_indexable);
create index cima_community_tracks_sitemap_cursor on public.cima_community_tracks(shared_at,id);

create or replace function cima_cms_private.project_gpx(p_row cima_cms_private.gpx_contributions) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_public uuid;
begin
  if p_row.status<>'approved' or not p_row.share_requested then return null; end if;
  if p_row.public_id is not null then return p_row.public_id; end if;
  insert into public.cima_community_tracks(id,title,category,description,difficulty_reported,segments,point_count,segment_count,
      distance_m,gain_m,loss_m,license)
    values(p_row.stable_public_id,p_row.metadata->>'title',p_row.metadata->>'category',
      p_row.metadata->>'description',p_row.metadata->>'difficulty',p_row.segments,p_row.point_count,p_row.segment_count,
      p_row.distance_m,p_row.gain_m,p_row.loss_m,p_row.metadata->>'license')
    returning id into v_public;
  update cima_cms_private.gpx_contributions g set public_id=v_public where g.id=p_row.id;
  return v_public;
end;
$$;
revoke all on function cima_cms_private.project_gpx(cima_cms_private.gpx_contributions) from public,anon,authenticated;

create function public.cima_gpx_get_public_track(p_public_id uuid)
returns table(id uuid,canonical_path text,title text,category text,description text,difficulty_reported text,
  segments jsonb,point_count integer,segment_count integer,distance_m bigint,gain_m integer,loss_m integer,
  license text,is_indexable boolean,label text,shared_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select t.id,'/community/tracce/'||t.id::text||'/',t.title,t.category,t.description,t.difficulty_reported,t.segments,
    t.point_count,t.segment_count,t.distance_m,t.gain_m,t.loss_m,t.license,t.is_indexable,t.label,t.shared_at
  from public.cima_community_tracks t where t.id=p_public_id and t.is_indexable;
$$;

create function public.cima_community_sitemap(
  p_after_shared_at timestamptz default null,p_after_id uuid default null,p_limit integer default 500
)
returns table(id uuid,canonical_path text,shared_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
begin
  if (p_after_id is null)<>(p_after_shared_at is null) then
    raise exception 'sitemap cursor requires both shared_at and id' using errcode='22023';
  end if;
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'sitemap page size must be 1..1000' using errcode='22023';
  end if;
  return query select t.id,'/community/tracce/'||t.id::text||'/',t.shared_at from public.cima_community_tracks t
    where t.is_indexable and (p_after_id is null or (t.shared_at,t.id)>(p_after_shared_at,p_after_id))
    order by t.shared_at,t.id limit p_limit;
end;
$$;

revoke all on function public.cima_gpx_get_public_track(uuid),public.cima_community_sitemap(timestamptz,uuid,integer)
  from public,anon,authenticated;
grant execute on function public.cima_gpx_get_public_track(uuid),public.cima_community_sitemap(timestamptz,uuid,integer)
  to anon,authenticated;
commit;
