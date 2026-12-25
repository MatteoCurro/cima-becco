-- Explicit, per-activity profile consent; anonymous counts remain independent.
begin;
alter table public.atlas_completed_ticks add column if not exists profile_public boolean not null default false;
alter table public.climbing_route_ticks add column if not exists profile_public boolean not null default false;

create or replace function public.cima_set_profile_activity(p_kind text,p_id text,p_visible boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if auth.uid() is null or p_visible is null then raise exception 'authentication required'; end if;
  if p_kind in ('trail','ferrata') then
    update public.atlas_completed_ticks set profile_public=p_visible where user_id=auth.uid() and entity_kind=p_kind and entity_id=p_id;
  elsif p_kind='climbing_route' then
    update public.climbing_route_ticks set profile_public=p_visible where user_id=auth.uid() and route_id=p_id;
  else raise exception 'invalid kind'; end if;
  get diagnostics n = row_count;
  return n=1;
end $$;
revoke all on function public.cima_set_profile_activity(text,text,boolean) from public,anon;
grant execute on function public.cima_set_profile_activity(text,text,boolean) to authenticated;

create or replace function public.cima_my_profile_activity()
returns table(kind text, entity_id text) language sql stable security definer set search_path='' as $$
  select t.entity_kind,t.entity_id from public.atlas_completed_ticks t where t.user_id=auth.uid() and t.profile_public
  union all select 'climbing_route'::text,t.route_id from public.climbing_route_ticks t where t.user_id=auth.uid() and t.profile_public
$$;
revoke all on function public.cima_my_profile_activity() from public,anon;
grant execute on function public.cima_my_profile_activity() to authenticated;

create or replace function public.cima_profile_activity(p_user uuid)
returns table(kind text, entity_id text, completed_at date)
language plpgsql volatile security definer set search_path='' as $$
begin
  perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
  if not exists (select 1 from public.cima_public_profiles p where p.user_id=p_user and p.is_public) then return; end if;
  return query select x.kind,x.entity_id,(x.completed_at at time zone 'Europe/Rome')::date from (
    select t.entity_kind as kind,t.entity_id,t.completed_at from public.atlas_completed_ticks t where t.user_id=p_user and t.profile_public
    union all
    select 'climbing_route'::text,t.route_id,t.climbed_at from public.climbing_route_ticks t where t.user_id=p_user and t.profile_public
  ) x order by x.completed_at desc,x.kind,x.entity_id limit 100;
end $$;
revoke all on function public.cima_profile_activity(uuid) from public,anon,authenticated;
grant execute on function public.cima_profile_activity(uuid) to anon,authenticated;

-- Latest publication wins, including withdrawal. Same authorization and feature
-- gates as the individual organization board, with bounded keyset pagination.
create or replace function public.cima_org_public_index(p_type text,p_before timestamptz default null,p_before_id uuid default null,p_limit integer default 50)
returns table(id uuid,kind text,slug text,organization text,title text,body text,published_at timestamptz,location_municipality text,location_name text,fee_minor integer,fee_currency text,places_available integer,sessions jsonb)
language plpgsql volatile security definer set search_path='' as $$
begin
  perform set_config('response.headers','[{"Cache-Control":"no-store"}]',true);
  if p_type not in ('news','course') or not exists(select 1 from cima_cms_private.org_board_publication_settings s where s.singleton and s.enabled) then return; end if;
  return query
    select b.id,b.kind,t.slug,t.display_name,b.title,b.body,b.published_at,b.location_municipality,b.location_name,b.fee_minor,b.fee_currency,b.places_available,b.sessions
    from (select distinct on (h.draft_id) h.* from cima_cms_private.org_board_publications h order by h.draft_id,h.publication_generation desc) b
    join public.cima_org_targets t on (t.kind,t.atlas_id)=(b.kind,b.atlas_id) and t.active
    join public.cima_org_assignments a on (a.id,a.kind,a.atlas_id)=(b.assignment_id,b.kind,b.atlas_id)
    join auth.users u on u.id=a.user_id
    where b.published_revision is not null and b.post_type=p_type
      and (a.role='manager' or (a.role='editor' and exists(select 1 from cima_cms_private.org_board_publication_settings s where s.singleton and s.editor_enabled)))
      and a.revoked_at is null and a.valid_from<=clock_timestamp() and (a.valid_until is null or clock_timestamp()<a.valid_until)
      and u.email_confirmed_at is not null and not u.is_anonymous
      and (p_before is null or (p_before_id is not null and (b.published_at,b.id)<(p_before,p_before_id)))
    order by b.published_at desc,b.id desc limit least(greatest(coalesce(p_limit,50),1),100);
end $$;
revoke all on function public.cima_org_public_index(text,timestamptz,uuid,integer) from public,anon,authenticated;
grant execute on function public.cima_org_public_index(text,timestamptz,uuid,integer) to anon,authenticated;
commit;
