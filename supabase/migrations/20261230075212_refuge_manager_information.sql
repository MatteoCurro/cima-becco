begin;
-- Public declarations stay separate from the source-backed atlas record.
create table public.cima_refuge_manager_information (
  kind text not null default 'refuge' check (kind='refuge'),
  atlas_id text primary key,
  description text check (description is null or char_length(description)<=4000),
  opening text check (opening is null or char_length(opening)<=500),
  phone text check (phone is null or phone ~ '^\+?[0-9 ()/.-]{3,40}$'),
  email text check (email is null or (char_length(email)<=254 and email ~* '^[^[:space:]@<>]+@[^[:space:]@<>]+\.[^[:space:]@<>]+$')),
  website text check (website is null or (char_length(website)<=500 and website ~* '^https://[^[:space:]<>]+$')),
  booking_url text check (booking_url is null or (char_length(booking_url)<=500 and booking_url ~* '^https://[^[:space:]<>]+$')),
  assignment_id uuid not null references public.cima_org_assignments(id) on delete cascade,
  updated_by uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  foreign key(kind,atlas_id) references public.cima_org_targets(kind,atlas_id)
);
alter table public.cima_refuge_manager_information enable row level security;
revoke all on public.cima_refuge_manager_information from public,anon,authenticated;
grant select(kind,atlas_id,description,opening,phone,email,website,booking_url,updated_at) on public.cima_refuge_manager_information to anon,authenticated;
create policy refuge_information_read on public.cima_refuge_manager_information for select to anon,authenticated
 using (cima_refuge_policy_private.refuge_service_assignment(assignment_id,atlas_id,null));

create function cima_org_private.set_refuge_information(p_atlas_id text,p_expected_updated_at timestamptz,
 p_description text,p_opening text,p_phone text,p_email text,p_website text,p_booking_url text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_assignment uuid; v_previous public.cima_refuge_manager_information; v_updated timestamptz;
begin
  if v_user is null or not exists(select 1 from auth.users u where u.id=v_user
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then
    raise exception 'verified account required' using errcode='42501'; end if;
  perform 1 from public.cima_org_targets t where t.kind='refuge' and t.atlas_id=p_atlas_id and t.active for update;
  select a.id into v_assignment from public.cima_org_assignments a
    where a.user_id=v_user and a.kind='refuge' and a.atlas_id=p_atlas_id
    and cima_refuge_policy_private.refuge_service_assignment(a.id,a.atlas_id,v_user)
    order by case a.role when 'manager' then 0 else 1 end,a.id limit 1;
  if v_assignment is null then raise exception 'active assignment required' using errcode='42501'; end if;
  select * into v_previous from public.cima_refuge_manager_information where atlas_id=p_atlas_id for update;
  if found and cima_refuge_policy_private.refuge_service_assignment(v_previous.assignment_id,p_atlas_id,null)
    and v_previous.updated_at is distinct from p_expected_updated_at then
    raise exception 'information changed' using errcode='PT409';
  end if;
  if not found and p_expected_updated_at is not null then raise exception 'information changed' using errcode='PT409'; end if;
  insert into public.cima_refuge_manager_information(atlas_id,description,opening,phone,email,website,booking_url,assignment_id,updated_by,updated_at)
    values(p_atlas_id,nullif(btrim(p_description),''),nullif(btrim(p_opening),''),nullif(btrim(p_phone),''),nullif(btrim(p_email),''),nullif(btrim(p_website),''),nullif(btrim(p_booking_url),''),v_assignment,v_user,clock_timestamp())
    on conflict(atlas_id) do update set description=excluded.description,opening=excluded.opening,phone=excluded.phone,
      email=excluded.email,website=excluded.website,booking_url=excluded.booking_url,assignment_id=excluded.assignment_id,
      updated_by=excluded.updated_by,updated_at=excluded.updated_at
    returning updated_at into v_updated;
  return v_updated;
end $$;
revoke all on function cima_org_private.set_refuge_information(text,timestamptz,text,text,text,text,text,text) from public,anon;
grant execute on function cima_org_private.set_refuge_information(text,timestamptz,text,text,text,text,text,text) to authenticated;
create function public.cima_org_set_refuge_information(p_atlas_id text,p_expected_updated_at timestamptz,
 p_description text,p_opening text,p_phone text,p_email text,p_website text,p_booking_url text)
returns timestamptz language sql security invoker set search_path='' as $$
 select cima_org_private.set_refuge_information(p_atlas_id,p_expected_updated_at,p_description,p_opening,p_phone,p_email,p_website,p_booking_url);
$$;
revoke all on function public.cima_org_set_refuge_information(text,timestamptz,text,text,text,text,text,text) from public,anon;
grant execute on function public.cima_org_set_refuge_information(text,timestamptz,text,text,text,text,text,text) to authenticated;
commit;
