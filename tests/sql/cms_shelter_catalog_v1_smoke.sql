begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000e3','shelter-admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000e4','shelter-user@example.test',now(),false);
insert into public.cima_admins values ('00000000-0000-4000-8000-0000000000e3');
select cima_cms_private.seed_shelter_catalog('[{"kind":"refuge","atlas_id":"cai:987654321","slug":"fixture-rifugio","display_name":"Fixture","cai":"987654321","osm":null}]');
do $check$ begin
 begin
  perform cima_cms_private.seed_shelter_catalog('[{"kind":"bivouac","atlas_id":"osm:node:987654321","slug":"fixture-bivacco","display_name":"Collision","cai":"987654321","osm":"node/987654321"}]');
  raise exception 'reconciliation collision allowed';
 exception when unique_violation then null;end;
end $check$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e4',true);
do $check$ begin
 begin
  perform public.cima_cms_shelter_active_ids('refuge',array['cai:987654321']);
  raise exception 'ordinary user read private registry';
 exception when insufficient_privilege then null;end;
 begin
  perform public.cima_cms_save_revision('refuge','cai:987654321',null,'{"description":"unauthorized"}');
  raise exception 'ordinary user wrote';
 exception when insufficient_privilege then null;end;
end $check$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e3',true);
do $check$
declare rev uuid;
begin
 if (select count(*) from public.cima_cms_shelter_active_ids('refuge',array['cai:987654321','cai:987654322']))<>1 then raise exception 'target list mismatch';end if;
 select revision_id into rev from public.cima_cms_save_revision('refuge','cai:987654321',null,'{"description":"Fixture public","description_v1":{"version":1,"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Fixture public","marks":[{"type":"bold"}]}]}]}}}');
 if exists(select from public.cima_cms_shelter_editorial_public('refuge','cai:987654321')) then raise exception 'private draft exposed';end if;
 perform public.cima_cms_description_publication_set('refuge','cai:987654321','publish',rev,0);
end $check$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $check$ begin
 if (select description from public.cima_cms_shelter_editorial_public('refuge','cai:987654321')) is distinct from 'Fixture public' then raise exception 'published plain text missing';end if;
 if not exists(select from public.cima_cms_description_rich_public('refuge','cai:987654321')) then raise exception 'published rich text missing';end if;
 if exists(select from public.cima_cms_description_rich_public('bivouac','cai:987654321')) then raise exception 'cross-kind projection';end if;
end $check$;
rollback;
