begin;
-- Draft-only extension of the board from #271. Requires its existing posts
-- and the approved gym inventory from #339. Never bootstraps either.
alter table public.cima_org_posts
  add column course_environment text,
  add column location_country_code text,
  add column location_municipality text,
  add column location_admin_area text,
  add column location_street_address text,
  add column places_available integer,
  add column hero_media_id text,
  add constraint cima_org_board_private_trial check (status <> 'published'),
  add constraint cima_org_board_no_legacy_hero check (
    hero_url is null and hero_source_url is null and hero_credit is null and hero_license is null
    and (hero_alt is null or hero_media_id is not null)
  ),
  add constraint cima_org_board_hero_gym_only check (hero_media_id is null or kind = 'gym'),
  add constraint cima_org_board_hero_asset_fk foreign key (atlas_id, hero_media_id)
    references cima_gallery_private.inventory(atlas_id, media_id),
  add constraint cima_org_course_environment_v1 check (course_environment in ('indoor','ambiente')),
  add constraint cima_org_course_place_v1 check (
    (location_country_code is null and location_municipality is null
      and location_admin_area is null and location_street_address is null)
    or (
      location_country_code is not null and location_country_code ~ '^[A-Z]{2}$'
      and location_municipality is not null and length(btrim(location_municipality)) between 1 and 150
      and (location_admin_area is null or length(btrim(location_admin_area)) between 1 and 100)
      and (location_street_address is null or length(btrim(location_street_address)) between 1 and 300)
    )
  ),
  add constraint cima_org_course_places_available_v1 check (
    places_available is null or (places_available between 0 and 100000
      and (capacity is null or places_available <= capacity))
  ),
  add constraint cima_org_course_extended_fields_only_v1 check (
    post_type = 'course' or (course_environment is null and location_country_code is null
      and location_municipality is null and location_admin_area is null and location_street_address is null
      and places_available is null)
  );

-- Staff do not get SELECT or write access to the private inventory. The same
-- legacy target RLS handles access to the post; this trigger handles only media.
-- Selection at save is not permission to display; a future projection must
-- resolve/recheck the current approved inventory and media terms.
create function cima_org_private.guard_board_hero_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.hero_media_id is null then return new; end if;
  if not cima_org_private.can_edit(new.kind,new.atlas_id) then
    raise exception 'scoped assignment required' using errcode='42501';
  end if;
  if new.kind <> 'gym' or not exists (
    select 1 from cima_gallery_private.inventory i
      where i.atlas_id=new.atlas_id and i.media_id=new.hero_media_id and i.active
      for share of i
  ) then raise exception 'eligible hero asset required' using errcode='22023'; end if;
  return new;
end;
$$;
revoke all on function cima_org_private.guard_board_hero_media() from public,anon,authenticated;
create trigger cima_org_board_guard_hero_media
  before insert or update
  on public.cima_org_posts for each row execute function cima_org_private.guard_board_hero_media();

grant insert (course_environment,location_country_code,location_municipality,location_admin_area,
  location_street_address,places_available,hero_media_id),
  update (course_environment,location_country_code,location_municipality,location_admin_area,
  location_street_address,places_available,hero_media_id) on public.cima_org_posts to authenticated;
commit;
