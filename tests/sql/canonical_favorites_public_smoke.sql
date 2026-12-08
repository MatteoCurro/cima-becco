begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('00000000-0000-4000-8000-0000000000e3','favorite-pub-a@example.test',now(),false),
 ('00000000-0000-4000-8000-0000000000e4','favorite-pub-b@example.test',now(),false);
insert into public.cima_public_profiles(user_id,is_public) values('00000000-0000-4000-8000-0000000000e3',true);
insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path) values
('00000000-0000-4000-8000-000000000011','person','person:fixture-a','Alpinista A','/alpinisti/a/'),
('00000000-0000-4000-8000-000000000012','person','person:fixture-b','Alpinista B','/alpinisti/b/');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e3',true);
insert into public.saved_items(user_id,kind,slug) values
(auth.uid(),'entity','00000000-0000-4000-8000-000000000011'),
(auth.uid(),'entity','00000000-0000-4000-8000-000000000012');
do $$ begin
 if exists(select from public.cima_public_canonical_favorites(auth.uid())) then raise exception 'Private favorite leaked';end if;
end $$;
update public.saved_items set is_shared=true where slug='00000000-0000-4000-8000-000000000011';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000e4',true);
do $$ declare n int;begin
 update public.saved_items set is_shared=true where slug='00000000-0000-4000-8000-000000000012';
 get diagnostics n=row_count;if n<>0 then raise exception 'Cross-account visibility update';end if;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 if (select count(*) from public.cima_public_canonical_favorites('00000000-0000-4000-8000-0000000000e3'))<>1 then raise exception 'Expected exactly one shared favorite';end if;
end $$;
reset role;
update public.cima_public_profiles set is_public=false where user_id='00000000-0000-4000-8000-0000000000e3';
set local role anon;
do $$ begin
 if exists(select from public.cima_public_canonical_favorites('00000000-0000-4000-8000-0000000000e3')) then raise exception 'Private profile favorite leaked';end if;
end $$;
rollback;
