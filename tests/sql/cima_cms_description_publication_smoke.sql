begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000d1','description-admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000d2','description-manager@example.test',now(),false);
insert into public.cima_admins values ('00000000-0000-4000-8000-0000000000d1');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values
 ('gym','it-gym-900008','description-fixture-gym','Fixture Gym'),
 ('cai','org:cai:sezione:pilot-900009','description-fixture-cai','Fixture CAI');
insert into public.cima_org_assignments(kind,atlas_id,user_id,role) values
 ('gym','it-gym-900008','00000000-0000-4000-8000-0000000000d2','manager');
set local role anon;
do $$ begin
  if exists(select from public.cima_cms_description_public('gym','it-gym-900008')) then raise exception 'default is not private'; end if;
  begin
    perform public.cima_cms_description_publication_get('gym','it-gym-900008');
    raise exception 'anonymous publication state read succeeded';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d2',true);
do $$ begin
  begin
    perform public.cima_cms_description_publication_set('gym','it-gym-900008','publish',null,0);
    raise exception 'scoped manager got publishing privileges';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d1',true);
do $test$
declare v1 uuid;v2 uuid;v3 uuid;cai1 uuid; observed record; exposed jsonb;
begin
  select * into observed from public.cima_cms_description_publication_get('gym','it-gym-900008');
  if observed.publication_version <>0 or observed.published_revision_id is not null then raise exception 'initial publication state'; end if;
  select revision_id into v1 from public.cima_cms_save_revision('gym','it-gym-900008',null,'{"description":"original editorial","contact_email":"private@example.test"}');
  if exists(select from public.cima_cms_description_public('gym','it-gym-900008')) then raise exception 'draft leaked'; end if;
  select * into observed from public.cima_cms_description_publication_set('gym','it-gym-900008','publish',v1,0);
  if observed.publication_version<>1 or observed.published_revision_id is distinct from v1 then raise exception 'publish receipt stale'; end if;
  select to_jsonb(projected) into exposed from (select * from public.cima_cms_description_public('gym','it-gym-900008')) projected;
  if exposed is distinct from '{"description":"original editorial"}'::jsonb then raise exception 'public fields do not match allowlist'; end if;
  select revision_id into v2 from public.cima_cms_save_revision('gym','it-gym-900008',v1,'{"description":"private draft"}');
  if (select description from public.cima_cms_description_public('gym','it-gym-900008')) is distinct from 'original editorial' then raise exception 'draft replaced publication'; end if;
  begin
    perform public.cima_cms_description_publication_set('gym','it-gym-900008','withdraw',v1,1);
    raise exception 'stale draft could withdraw';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.cima_cms_description_publication_set('gym','it-gym-900008','publish',v2,0);
    raise exception 'stale publication version could publish';
  exception when sqlstate 'PT409' then null; end;
  perform public.cima_cms_description_publication_set('gym','it-gym-900008','publish',v2,1);
  select revision_id into v3 from public.cima_cms_restore_revision('gym','it-gym-900008',v2,v1);
  if (select description from public.cima_cms_description_public('gym','it-gym-900008')) is distinct from 'private draft' then raise exception 'restore overwrote publication'; end if;
  select revision_id into cai1 from public.cima_cms_save_revision('cai','org:cai:sezione:pilot-900009',null,'{"description":"CAI public"}');
  perform public.cima_cms_description_publication_set('cai','org:cai:sezione:pilot-900009','publish',cai1,0);
  begin
    perform public.cima_cms_description_publication_set('gym','it-gym-900008','publish',cai1,2);
    raise exception 'cross-target revision published';
  exception when sqlstate 'PT409' then null; end;
  select * into observed from public.cima_cms_description_publication_set('gym','it-gym-900008','withdraw',v3,2);
  if observed.publication_version<>3 or observed.published_revision_id is not null then raise exception 'withdraw receipt wrong'; end if;
  if exists(select from public.cima_cms_description_public('gym','it-gym-900008')) then raise exception 'withdraw did not hide'; end if;
  if (select count(*) from public.cima_cms_list_revisions('gym','it-gym-900008'))<>3 then raise exception 'publication modified draft history'; end if;
end
$test$;
reset role;
set local role anon;
do $$ begin
  if (select description from public.cima_cms_description_public('cai','org:cai:sezione:pilot-900009')) is distinct from 'CAI public'
   or exists(select from public.cima_cms_description_public('gym','it-gym-900008'))
   or exists(select from public.cima_cms_description_public('gym','org:cai:sezione:pilot-900009')) then raise exception 'anonymous scoped output'; end if;
end $$;
reset role;
update public.cima_org_targets set active=false where kind='cai' and atlas_id='org:cai:sezione:pilot-900009';
do $$ begin
  if exists(select from public.cima_cms_description_public('cai','org:cai:sezione:pilot-900009')) then raise exception 'inactive record exposed'; end if;
  if (select count(*) from cima_cms_private.description_publication_log where kind='gym' and atlas_id='it-gym-900008')<>3 then
    raise exception 'audit missing or added on stale failure';
  end if;
end $$;
rollback;
