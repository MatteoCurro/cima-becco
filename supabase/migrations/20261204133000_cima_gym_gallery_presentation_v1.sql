-- Presentation only, requires #271 organization registry and administered role.
create schema cima_gallery_private;
revoke all on schema cima_gallery_private from public, anon, authenticated;

create table cima_gallery_private.inventory (
  atlas_id text not null,
  media_id text not null check (media_id ~ '^[a-z0-9]+(-[a-z0-9]+)*[.](webp|jpe?g|png)$'),
  base_order integer not null check (base_order >= 0),
  asset_sha256 text not null check (asset_sha256 ~ '^[0-9a-f]{64}$'),
  active boolean not null default true,
  primary key (atlas_id, media_id)
);
create table cima_gallery_private.revisions (
  revision bigint generated always as identity primary key,
  atlas_id text not null,
  cover_id text,
  ordered_ids text[] not null,
  hidden_ids text[] not null,
  restored_from bigint references cima_gallery_private.revisions,
  actor_id uuid references auth.users on delete set null,
  saved_at timestamptz not null default now()
);
create index on cima_gallery_private.revisions(atlas_id,revision desc);
alter table cima_gallery_private.inventory enable row level security;
alter table cima_gallery_private.revisions enable row level security;

-- Return only the effective data already public in the UI. No actors or earlier revisions.
create function public.cima_gym_gallery_public(p_atlas_id text default null)
returns table(atlas_id text, revision text, cover_id text, ordered_ids text[], hidden_ids text[])
language sql stable security definer set search_path = '' as $$
  select t.atlas_id,r.revision::text,r.cover_id,r.ordered_ids,r.hidden_ids
  from public.cima_org_targets t
  cross join lateral (
    select a.revision,a.cover_id,a.ordered_ids,a.hidden_ids from cima_gallery_private.revisions a
    where a.atlas_id=t.atlas_id order by a.revision desc limit 1
  ) r
  where t.kind='gym' and t.active and (p_atlas_id is null or t.atlas_id=p_atlas_id)
  order by t.atlas_id limit 501
$$;

create function cima_gallery_private.require_admin(p_atlas_id text)
returns void language plpgsql stable security invoker set search_path='' as $$
begin
  if not cima_org_private.is_admin() then
    raise exception 'administrator required' using errcode='42501';
  end if;
  if not exists(select 1 from public.cima_org_targets t where t.kind='gym' and t.atlas_id=p_atlas_id and t.active) then
    raise exception 'active gym not found' using errcode='22023';
  end if;
end
$$;

create function public.cima_gym_gallery_admin_get(p_atlas_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform cima_gallery_private.require_admin(p_atlas_id);
  return jsonb_build_object(
    'inventory', coalesce((select jsonb_agg(i.media_id order by i.base_order,i.media_id)
      from cima_gallery_private.inventory i where i.atlas_id=p_atlas_id and i.active), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(to_jsonb(r) - 'revision_number' order by r.revision_number desc)
      from (select v.revision::text revision,v.revision revision_number,v.cover_id,v.ordered_ids,v.hidden_ids,v.saved_at
            from cima_gallery_private.revisions v where v.atlas_id=p_atlas_id order by v.revision desc limit 20) r),'[]'::jsonb)
  );
end
$$;

create function public.cima_gym_gallery_admin_save(
  p_atlas_id text, p_expected_revision text, p_cover_id text,
  p_ordered_ids text[], p_hidden_ids text[], p_restore_revision text default null
)
returns text language plpgsql security definer set search_path='' as $$
declare v_current bigint; v_restore cima_gallery_private.revisions; v_new bigint;
begin
  perform cima_gallery_private.require_admin(p_atlas_id);
  -- Serialize edits per stable gym even before its first revision.
  perform 1 from public.cima_org_targets t
    where t.kind='gym' and t.atlas_id=p_atlas_id and t.active for update;
  if not found then raise exception 'active gym not found' using errcode='22023'; end if;
  select max(r.revision) into v_current from cima_gallery_private.revisions r where r.atlas_id=p_atlas_id;
  if v_current::text is distinct from p_expected_revision then
    -- Stale input is permanent until reloaded, not a serialization failure that PostgREST retries.
    raise exception 'gallery revision conflict' using errcode='PT409';
  end if;
  if p_restore_revision is not null then
    select r.* into v_restore from cima_gallery_private.revisions r
      where r.atlas_id=p_atlas_id and r.revision::text=p_restore_revision;
    if not found then raise exception 'revision not found' using errcode='22023'; end if;
    p_cover_id := v_restore.cover_id;
    p_ordered_ids := array(select old.id from unnest(v_restore.ordered_ids) with ordinality old(id,ord)
      where exists(select 1 from cima_gallery_private.inventory i where i.atlas_id=p_atlas_id and i.media_id=old.id and i.active)
      order by old.ord);
    p_hidden_ids := array(select old.id from unnest(v_restore.hidden_ids) old(id)
      where exists(select 1 from cima_gallery_private.inventory i where i.atlas_id=p_atlas_id and i.media_id=old.id and i.active));
    if p_cover_id is not null and not exists(select 1 from cima_gallery_private.inventory i
      where i.atlas_id=p_atlas_id and i.media_id=p_cover_id and i.active) then p_cover_id := null; end if;
  end if;
  if p_ordered_ids is null or p_hidden_ids is null
    or cardinality(p_ordered_ids)>128 or cardinality(p_hidden_ids)>128
    or (select count(distinct val) from unnest(p_ordered_ids) a(val)) <> cardinality(p_ordered_ids)
    or (select count(distinct val) from unnest(p_hidden_ids) a(val)) <> cardinality(p_hidden_ids)
    or p_cover_id = any(p_hidden_ids)
    or exists(select 1 from unnest(p_ordered_ids || p_hidden_ids ||
        case when p_cover_id is not null then array[p_cover_id] else array[]::text[] end) a(val)
       where not exists(select 1 from cima_gallery_private.inventory i where i.atlas_id=p_atlas_id and i.media_id=a.val and i.active))
  then raise exception 'invalid gym photo selection' using errcode='22023'; end if;
  insert into cima_gallery_private.revisions(atlas_id,cover_id,ordered_ids,hidden_ids,restored_from,actor_id)
  values(p_atlas_id,p_cover_id,p_ordered_ids,p_hidden_ids,v_restore.revision,auth.uid())
  returning revision into v_new;
  return v_new::text;
end
$$;

revoke all on function public.cima_gym_gallery_public(text),
  public.cima_gym_gallery_admin_get(text),
  public.cima_gym_gallery_admin_save(text,text,text,text[],text[],text) from public, anon, authenticated;
grant execute on function public.cima_gym_gallery_public(text) to anon,authenticated;
grant execute on function public.cima_gym_gallery_admin_get(text),
  public.cima_gym_gallery_admin_save(text,text,text,text[],text[],text) to authenticated;
