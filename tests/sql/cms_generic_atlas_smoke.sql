begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000e3','atlas-admin@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000e4','atlas-user@example.test',now(),false);
insert into public.cima_admins values ('00000000-0000-4000-8000-0000000000e3');
insert into public.cima_atlas_entities(kind,atlas_id,display_name,path) values('summit','summit:fixture','Cima prova','/cime/prova/');
select cima_cms_private.seed_generic_editorial_targets();
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e4',true);
do $$ begin
 begin perform public.cima_cms_atlas_active_targets('[{"kind":"summit","id":"summit:fixture"}]');raise exception 'ordinary user read private capability';exception when insufficient_privilege then null;end;
 begin perform public.cima_cms_save_revision('summit','summit:fixture',null,'{"description":"unauthorized"}');raise exception 'ordinary user wrote';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e3',true);
do $$ declare rev uuid;nextrev uuid;begin
 if (select count(*) from public.cima_cms_atlas_active_targets('[{"kind":"summit","id":"summit:fixture"},{"kind":"lake","id":"missing"}]'))<>1 then raise exception 'Registry target mismatch';end if;
 select revision_id into rev from public.cima_cms_save_revision('summit','summit:fixture',null,'{"description":"Nota prova","description_v1":{"version":1,"body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Nota prova","marks":[{"type":"bold"}]}]}]}}}');
 if exists(select from public.cima_cms_atlas_published_note('/cime/prova/')) then raise exception 'Draft exposed';end if;
 perform public.cima_cms_description_publication_set('summit','summit:fixture','publish',rev,0);
 if (select description from public.cima_cms_atlas_published_note('/cime/prova/')) is distinct from 'Nota prova' then raise exception 'Publication missing';end if;
 select revision_id into nextrev from public.cima_cms_save_revision('summit','summit:fixture',rev,'{"description":"Seconda bozza"}');
 if (select description from public.cima_cms_atlas_published_note('/cime/prova/')) is distinct from 'Nota prova' then raise exception 'Unpublished revision exposed';end if;
 perform public.cima_cms_description_publication_set('summit','summit:fixture','withdraw',nextrev,1);
 if exists(select from public.cima_cms_atlas_published_note('/cime/prova/')) then raise exception 'Withdrawal failed';end if;
 select revision_id into nextrev from public.cima_cms_restore_revision('summit','summit:fixture',nextrev,rev);
 perform public.cima_cms_description_publication_set('summit','summit:fixture','publish',nextrev,2);
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if (select description from public.cima_cms_atlas_published_note('/cime/prova/')) is distinct from 'Nota prova' then raise exception 'Public restored note missing';end if;
 if exists(select from public.cima_cms_atlas_published_note('/laghi/prova/')) then raise exception 'Cross path leak';end if;
end $$;
rollback;
