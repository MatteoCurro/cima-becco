begin;
do $$
declare admin_id uuid; site jsonb; sector jsonb; route jsonb; person jsonb; ascent jsonb; summit_id uuid; d jsonb; v record;
begin
 select user_id into admin_id from public.cima_admins limit 1;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 site:=public.cima_atlas_v2_create_draft('climbing_crag','Rollback QA crag 453',null,'Test editor rollback only',45.1,11.1,null);
 sector:=public.cima_atlas_v2_create_draft('climbing_sector','Rollback QA sector 453',(site->>'entity_id')::uuid,'Test editor rollback only',null,null,null);
 route:=public.cima_atlas_v2_create_draft('climbing_route','Rollback QA route 453',(sector->>'entity_id')::uuid,'Test editor rollback only',null,null,'6a');
 person:=public.cima_atlas_v2_create_draft('person','Rollback QA alpinista 453',null,'Test editor rollback only',null,null,null);
 ascent:=public.cima_atlas_v2_create_draft('first_ascent','Rollback QA ascensione 453',null,'Test editor rollback only',null,null,null);
 select entity_id into summit_id from public.cima_atlas_entities where kind='summit' limit 1;
 perform public.cima_atlas_v2_relation_add((person->>'entity_id')::uuid,(ascent->>'entity_id')::uuid,'participant_in','Source test rollback');
 perform public.cima_atlas_v2_relation_add((ascent->>'entity_id')::uuid,summit_id,'ascension_of','Source test rollback');
 d:=public.cima_atlas_v2_read_candidate('climbing_route',route->>'atlas_id');
 if d is null or d->>'publication_state'<>'draft' or d#>>'{source,origin}'<>'manual' then raise exception 'draft source failed';end if;
 if jsonb_array_length(public.cima_atlas_v2_climbing_scope((route->>'entity_id')::uuid))<>3 then raise exception 'hierarchy failed';end if;
 select * into v from cima_cms_private.write_revision('person',person->>'atlas_id',null,'{"description":"Rollback test"}',null);
 if v.revision_no<>1 then raise exception 'save failed';end if;
 select * into v from cima_cms_private.write_revision('climbing_route',route->>'atlas_id',null,'{"description":"Rollback test"}',null);
 begin insert into cima_cms_private.description_publication(kind,atlas_id,publication_version,published_revision_id) values('climbing_route',route->>'atlas_id',1,v.revision_id);raise exception 'public draft escaped';exception when check_violation then null;end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 begin perform public.cima_atlas_v2_draft_page('',0);raise exception 'unauthorized read';exception when insufficient_privilege then null;end;
 begin perform public.cima_atlas_v2_create_draft('person','Blocked test',null,'Test editor rollback only',null,null,null);raise exception 'unauthorized write';exception when insufficient_privilege then null;end;
end $$;
set local role anon;
do $$begin if exists(select 1 from public.cima_atlas_entities where publication_state='draft') then raise exception 'anonymous draft leak';end if;end$$;
reset role;
rollback;
