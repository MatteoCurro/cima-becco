-- CANDIDATE. Apply only to isolated DB until seed/backfill and client cutover are verified.
-- One canonical registry projection of the published static catalog. No CMS write
-- permissions are derived from membership. The existing saved_items is the writer.
begin;
create table public.cima_atlas_entities(
  entity_id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('trail','summit','ferrata','refuge','bivouac','settlement','municipality','climbing_crag','climbing_sector','climbing_route','gym','cai','lake','pass','trekking','person','first_ascent')),
  atlas_id text not null check(atlas_id ~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]{1,199}$'),
  display_name text not null check(length(btrim(display_name)) between 1 and 280),
  path text not null unique check(path ~ '^/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)+/$'),
  unique(kind,atlas_id)
);
alter table public.cima_atlas_entities enable row level security;
revoke all on public.cima_atlas_entities from public,anon,authenticated;
grant select on public.cima_atlas_entities to anon,authenticated;
create policy cima_atlas_entities_read on public.cima_atlas_entities for select to anon,authenticated using(true);

create table public.cima_atlas_source_aliases(
  alias text primary key check(alias ~ '^[a-z][a-z0-9_.-]{0,40}:[A-Za-z0-9][A-Za-z0-9_.:/-]{0,199}$'),
  entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict
);
create index cima_atlas_source_alias_entity_idx on public.cima_atlas_source_aliases(entity_id);
alter table public.cima_atlas_source_aliases enable row level security;
revoke all on public.cima_atlas_source_aliases from public,anon,authenticated;

-- Only verified legacy keys. Do not equate any arbitrary slug with an entity.
create table public.cima_atlas_saved_aliases(
  legacy_kind text not null check(legacy_kind in ('route','place')),
  legacy_slug text not null check(length(legacy_slug) between 1 and 160),
  entity_id uuid not null references public.cima_atlas_entities(entity_id) on delete restrict,
  primary key(legacy_kind,legacy_slug)
);
create index cima_atlas_saved_alias_entity_idx on public.cima_atlas_saved_aliases(entity_id);
alter table public.cima_atlas_saved_aliases enable row level security;
revoke all on public.cima_atlas_saved_aliases from public,anon,authenticated;
grant select on public.cima_atlas_saved_aliases to authenticated;
create policy cima_atlas_saved_alias_read on public.cima_atlas_saved_aliases for select to authenticated using(true);

-- Existing clients keep their route/place keys. New clients use kind=entity,
-- slug=canonical UUID. The canonical ID is filled by the trigger, never by client.
alter table public.saved_items drop constraint saved_items_kind_check;
alter table public.saved_items add constraint saved_items_kind_check check(kind in ('route','place','entity'));
alter table public.saved_items add column canonical_id uuid references public.cima_atlas_entities(entity_id) on delete restrict;
alter table public.saved_items add column is_shared boolean not null default false;
alter table public.saved_items add constraint saved_items_share_entity_only check(kind='entity' or not is_shared);
grant update(is_shared) on public.saved_items to authenticated;
create policy saved_items_entity_share_own on public.saved_items for update to authenticated
using ((select auth.uid())=user_id and kind='entity')
with check ((select auth.uid())=user_id and kind='entity');
alter table public.saved_items add constraint saved_items_entity_required check(kind<>'entity' or canonical_id is not null);
create index saved_items_canonical_fk_idx on public.saved_items(canonical_id) where canonical_id is not null;
create function public.cima_saved_canonicalize() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.kind='entity' then
    if new.slug !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid canonical favorite key' using errcode='22023';
    end if;
    select entity_id into new.canonical_id from public.cima_atlas_entities where entity_id=new.slug::uuid;
    if new.canonical_id is null then raise exception 'Unknown canonical entity' using errcode='23503'; end if;
  else
    select entity_id into new.canonical_id from public.cima_atlas_saved_aliases
      where legacy_kind=new.kind and legacy_slug=new.slug;
  end if;
  return new;
end $$;
revoke all on function public.cima_saved_canonicalize() from public,anon,authenticated;
create trigger saved_items_canonicalize before insert or update of kind,slug on public.saved_items
for each row execute function public.cima_saved_canonicalize();

-- Existing rows remain untouched until the canonical seed is loaded.
-- A duplicate is a reconciliation blocker, never silently delete a bookmark.
create unique index saved_items_user_canonical_unique on public.saved_items(user_id,canonical_id) where canonical_id is not null;
commit;
