-- Isolated PostgreSQL fixture only: use a throwaway database with 0000.. fixture migrations.
begin;
insert into auth.users(id,email,email_confirmed_at)
values ('00000000-0000-4000-8000-000000000701','owner@example.test',now()),
       ('00000000-0000-4000-8000-000000000702','reader@example.test',now());
insert into public.cima_admins(user_id) values ('00000000-0000-4000-8000-000000000701');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name)
values ('gym','it-gym-9811','palestra-fixture','Palestra fixture'),
       ('cai','org:cai:sezione:9811','cai-fixture','CAI fixture');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000701',true);

do $$
declare first_id uuid; second_id uuid; closed_id uuid; version int; seen text;
begin
  select revision_id into first_id from public.cima_cms_save_revision('gym','it-gym-9811',null,
    '{"description":"Bozza descrizione","website_url":"https://gym.example.test/","contact_phone":"+39 0123456","contact_email":"private@example.test"}');
  if first_id is null or exists(select 1 from public.cima_cms_org_contacts_public('gym','it-gym-9811')) then
    raise exception 'draft leaked or was not saved'; end if;
  perform public.cima_cms_description_publication_set('gym','it-gym-9811','publish',first_id,0);
  if exists(select 1 from public.cima_cms_org_contacts_public('gym','it-gym-9811')) then raise exception 'description published contacts'; end if;
  select publication_version into version from public.cima_cms_org_contacts_publication_set('gym','it-gym-9811','publish',first_id,0);
  if version<>1 then raise exception 'initial publication mismatch'; end if;
  select revision_id into second_id from public.cima_cms_save_revision('gym','it-gym-9811',first_id,
    '{"description":"Non pubblicata","website_url":"https://new.example.test/"}');
  select website_url into seen from public.cima_cms_org_contacts_public('gym','it-gym-9811');
  if seen is distinct from 'https://gym.example.test/' then raise exception 'new draft overwrote public contact'; end if;
  begin
    perform public.cima_cms_org_contacts_publication_set('gym','it-gym-9811','withdraw',first_id,1);
    raise exception 'stale revision accepted';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.cima_cms_org_contacts_publication_set('gym','it-gym-9811','withdraw',second_id,0);
    raise exception 'stale publication version accepted';
  exception when sqlstate 'PT409' then null;
  end;
  select revision_id into closed_id from public.cima_cms_save_revision('cai','org:cai:sezione:9811',null,
    '{"website_url":"https://cai.example.test"}');
  perform public.cima_cms_org_contacts_publication_set('cai','org:cai:sezione:9811','publish',closed_id,0);
  perform public.cima_cms_org_contacts_publication_set('cai','org:cai:sezione:9811','withdraw',closed_id,1);
end $$;

set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$
declare payload jsonb;
begin
  select to_jsonb(p) into payload from public.cima_cms_org_contacts_public('gym','it-gym-9811') p;
  if payload is distinct from '{"website_url":"https://gym.example.test/","contact_phone":"+39 0123456"}'::jsonb then
    raise exception 'incorrect public projection: %',payload; end if;
  if exists(select 1 from public.cima_cms_org_contacts_public('cai','org:cai:sezione:9811')) then
    raise exception 'withdrawal did not restore no-overlay state'; end if;
  if has_function_privilege(current_user,'public.cima_cms_org_contacts_publication_get(text,text)','execute')
    or has_function_privilege(current_user,'public.cima_cms_org_contacts_publication_set(text,text,text,uuid,integer)','execute')
    or has_table_privilege(current_user,(select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='cima_cms_private' and c.relname='organization_contact_publications'),'select') then
    raise exception 'anon has write/private permissions'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000702',true);
do $$ begin
  begin
    perform public.cima_cms_org_contacts_publication_set('gym','it-gym-9811','withdraw',null,1);
    raise exception 'unassigned authenticated account could mutate';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
update public.cima_org_targets set active=false where kind='gym' and atlas_id='it-gym-9811';
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists(select 1 from public.cima_cms_org_contacts_public('gym','it-gym-9811')) then
    raise exception 'inactive contact continued public'; end if;
  if exists(select 1 from public.cima_cms_org_contacts_public('cai','org:cai:sezione:9811')) then
    raise exception 'other target became visible'; end if;
end $$;
rollback;
