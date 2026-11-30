-- Default visibility for newly confirmed Cima Becco accounts.
-- Existing privacy decisions remain unchanged. No saved routes, GPX, ticks, or email are exposed.
alter table public.cima_public_profiles alter column is_public set default true;

create or replace function app_private.publish_confirmed_cimabecco_profile()
returns trigger language plpgsql security definer set search_path=''
as $$
declare nickname text;
begin
  if new.email_confirmed_at is null then return new; end if;
  select username into nickname from public.profiles where id=new.id;
  if nickname is null then return new; end if;
  insert into public.cima_public_profiles(user_id,display_name,bio,is_public,show_saved_routes)
     values (new.id,nickname,'',true,false)
  on conflict(user_id) do nothing; -- NEVER undo an existing private preference
  return new;
end;
$$;
revoke all on function app_private.publish_confirmed_cimabecco_profile() from public,anon,authenticated;

create trigger cima_publish_confirmed_profile
after insert or update of email_confirmed_at on auth.users
for each row
when (new.email_confirmed_at is not null)
execute function app_private.publish_confirmed_cimabecco_profile();

comment on column public.cima_public_profiles.is_public is
 'New confirmed accounts public by default; existing choices immutable by signup; user can set false anytime. Profile only; personal activity always private.';
