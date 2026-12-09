begin;
do $$
declare adm uuid; src uuid; d jsonb; v_atlas text; n integer;
begin
 select user_id into adm from public.cima_admins limit 1;perform set_config('request.jwt.claim.sub',adm::text,true);
 if (select count(*) from public.cima_atlas_entities where kind='itinerary' and publication_state='draft')<>100 then raise exception 'wrong pilot count';end if;
 if (select count(*) from public.cima_atlas_entities where kind='itinerary' and cima_atlas_v2_private.itinerary_track_ok(entity_id))<>100 then raise exception 'wrong verified track count';end if;
 select entity_id,atlas_id into src,v_atlas from public.cima_atlas_entities where kind='itinerary' order by atlas_id limit 1;
 d:=public.cima_atlas_v2_itinerary_intake_detail(src);
 n:=public.cima_atlas_v2_itinerary_intake_save(src,(d->>'head')::int,'{"title":"Rollback test","description":"","editorial_note":"test"}');
 if public.cima_atlas_v2_itinerary_intake_detail(src)#>>'{patch,description}' is distinct from '' then raise exception 'explicit blank lost';end if;
 if not exists(select 1 from cima_cms_private.revisions where kind='itinerary' and atlas_id=v_atlas and revision_no=n) then raise exception 'shared revision missing';end if;
 begin perform public.cima_atlas_v2_itinerary_intake_save(src,n-1,'{}');raise exception 'stale revision accepted';exception when serialization_failure then null;end;
 begin insert into public.cima_atlas_entities(kind,atlas_id,display_name,path,publication_state) values('itinerary','test-no-track','Rollback invalid','/itinerari/test-no-track/','draft');set constraints all immediate;raise exception 'trackless identity accepted';exception when check_violation then null;end;
 begin delete from cima_atlas_v2_private.entity_assets where entity_id=src and role='track';set constraints all immediate;raise exception 'track removal accepted';exception when check_violation then null;end;
 begin update public.cima_atlas_entities set publication_state='published' where entity_id=src;raise exception 'premature publication';exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 begin perform public.cima_atlas_v2_itinerary_intake_save(src,n,'{}');raise exception 'nonadmin write accepted';exception when insufficient_privilege then null;end;
end $$;
set constraints all immediate;
set local role anon;
do $$begin if exists(select 1 from public.cima_atlas_entities where kind='itinerary') then raise exception 'anonymous itinerary leak';end if;end$$;
reset role;
rollback;
