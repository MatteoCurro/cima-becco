begin;
insert into auth.users(id,email,email_confirmed_at) values
('00000000-0000-4000-8000-0000000000c3','canon-a@invalid.example',now()),
('00000000-0000-4000-8000-0000000000d4','canon-b@invalid.example',now());
insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path) values
('00000000-0000-4000-8000-000000000011','trail','osm-hiking-123','Sentiero prova','/route/osm-hiking-123/'),
('00000000-0000-4000-8000-000000000012','person','person:fixture','Alpinista prova','/alpinisti/prova/');
insert into public.cima_atlas_saved_aliases values ('route','osm-hiking-123','00000000-0000-4000-8000-000000000011');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000c3',true);
insert into public.saved_items(user_id,kind,slug) values
('00000000-0000-4000-8000-0000000000c3','route','osm-hiking-123'),
('00000000-0000-4000-8000-0000000000c3','route','unknown-legacy'),
('00000000-0000-4000-8000-0000000000c3','entity','00000000-0000-4000-8000-000000000012');
do $$ declare denied boolean:=false; begin
 if (select count(*) from public.saved_items where canonical_id is not null)<>2 then raise exception 'Canonical mapping failed'; end if;
 if (select count(*) from public.saved_items where canonical_id is null)<>1 then raise exception 'Unresolved legacy lost'; end if;
 begin
  insert into public.saved_items(user_id,kind,slug) values(auth.uid(),'entity','00000000-0000-4000-8000-000000000011');
 exception when unique_violation then denied:=true; end;
 if not denied then raise exception 'Duplicate canonical favorite accepted'; end if;
 denied:=false;
 begin
  insert into public.saved_items(user_id,kind,slug) values(auth.uid(),'entity','00000000-0000-4000-8000-000000000099');
 exception when foreign_key_violation then denied:=true; end;
 if not denied then raise exception 'Unknown canonical entity accepted'; end if;
 denied:=false;
 begin
  insert into public.saved_items(user_id,kind,slug) values('00000000-0000-4000-8000-0000000000d4','entity','00000000-0000-4000-8000-000000000012');
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Cross-account insert accepted'; end if;
 denied:=false;
 begin
  insert into public.cima_atlas_entities(kind,atlas_id,display_name,path) values('person','fake-person','Fake','/alpinisti/fake/');
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'User can forge registry'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000d4',true);
do $$ begin if exists(select from public.saved_items) then raise exception 'Other account can read private favorites'; end if; end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
do $$ declare denied boolean:=false; begin
 if (select count(*) from public.cima_atlas_entities)<>2 then raise exception 'Public registry not readable'; end if;
 begin perform * from public.saved_items; exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Anonymous favorites read'; end if;
end $$;
rollback;
