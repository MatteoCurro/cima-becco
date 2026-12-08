begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000e1','rich-admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000e2','rich-normal@example.test',now(),false);
insert into public.cima_admins values ('00000000-0000-4000-8000-0000000000e1');
insert into public.cima_org_targets(kind,atlas_id,slug,display_name) values ('gym','it-gym-900010','rich-test','Fixture Gym');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e2',true);
do $$ begin
  begin
    perform public.cima_cms_save_revision('gym','it-gym-900010',null,'{"description":"unauthorized"}');
    raise exception 'ordinary user wrote a revision';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e1',true);
do $test$
declare v1 uuid;v2 uuid;v3 uuid; doc jsonb:='{"version":1,"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Prova","marks":[{"type":"bold"}]}]}]}}';
begin
  begin
    perform public.cima_cms_save_revision('gym','it-gym-900010',null,jsonb_build_object('description','diverso','description_v1',doc));
    raise exception 'mismatched plain projection accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.cima_cms_save_revision('gym','it-gym-900010',null,'{"description":"Prova","description_v1":{"version":1,"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Prova","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}]}}}');
    raise exception 'unsafe link accepted';
  exception when invalid_parameter_value then null; end;
  select revision_id into v1 from public.cima_cms_save_revision('gym','it-gym-900010',null,jsonb_build_object('description','Prova','description_v1',doc));
  if exists(select from public.cima_cms_description_rich_public('gym','it-gym-900010')) then raise exception 'draft leaked'; end if;
  perform public.cima_cms_description_publication_set('gym','it-gym-900010','publish',v1,0);
  if (select description_v1 from public.cima_cms_description_rich_public('gym','it-gym-900010')) is distinct from doc then raise exception 'rich projection wrong'; end if;
  select revision_id into v2 from public.cima_cms_save_revision('gym','it-gym-900010',v1,'{"description":"private draft"}');
  if (select description_v1 from public.cima_cms_description_rich_public('gym','it-gym-900010')) is distinct from doc then raise exception 'draft changed public content'; end if;
  select revision_id into v3 from public.cima_cms_restore_revision('gym','it-gym-900010',v2,v1);
  if (select content->'description_v1' from public.cima_cms_get_entry('gym','it-gym-900010')) is distinct from doc then raise exception 'restore lost rich content'; end if;
  perform public.cima_cms_description_publication_set('gym','it-gym-900010','withdraw',v3,1);
  if exists(select from public.cima_cms_description_rich_public('gym','it-gym-900010')) then raise exception 'withdraw failed'; end if;
end $test$;
do $test$
declare v1 uuid;
begin
  select revision_id into v1 from public.cima_cms_save_revision('refuge','osm:way:200336118',null,
   '{"description":"Rifugio","description_v1":{"version":1,"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Rifugio","marks":[{"type":"italic"}]}]}]}}}');
  perform public.cima_cms_description_publication_set('refuge','osm:way:200336118','publish',v1,0);
end $test$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $check$ begin
 if (select description_v1#>>'{body,content,0,content,0,text}' from public.cima_cms_description_rich_public('refuge','osm:way:200336118')) is distinct from 'Rifugio' then
   raise exception 'anonymous published document unavailable';
 end if;
 if exists(select from public.cima_cms_description_rich_public('bivouac','osm:way:200336118')) then raise exception 'cross-kind projection'; end if;
 if exists(select from public.cima_cms_description_rich_public('gym','it-gym-900010')) then raise exception 'withdrawn document leaked'; end if;
 begin
  perform public.cima_cms_get_entry('gym','it-gym-900010');
  raise exception 'anon got private data';
 exception when insufficient_privilege then null; end;
end $check$;
reset role;
update cima_cms_private.targets set active=false where (kind,atlas_id)=('refuge','osm:way:200336118');
set local role anon;
do $check$ begin
 if exists(select from public.cima_cms_description_rich_public('refuge','osm:way:200336118')) then raise exception 'inactive record exposed'; end if;
end $check$;
rollback;
