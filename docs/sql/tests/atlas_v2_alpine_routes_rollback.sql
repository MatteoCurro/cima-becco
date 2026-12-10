begin;
do $$
declare v uuid:=gen_random_uuid(); s uuid; a uuid;
begin
 select entity_id into s from public.cima_atlas_entities where kind='summit' limit 1;
 select entity_id into a from public.cima_atlas_entities where kind='first_ascent' limit 1;
 if s is null or a is null then raise exception 'test needs existing summit and ascent';end if;
 insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state)
 values(v,'alpine_route','cimabecco:test-alpine-route','TEST private alpine route','/vie-alpinistiche/test-transaction/','draft');
 insert into cima_atlas_v2_private.entity_data(entity_id,payload,origin,authored_at) values(v,jsonb_build_object('name','TEST private alpine route'),'manual',now());
 insert into cima_cms_private.targets(kind,atlas_id) values('alpine_route','cimabecco:test-alpine-route');
 begin
  update public.cima_atlas_entities set publication_state='published' where entity_id=v;
  raise exception 'unreviewed alpine publication allowed';
 exception when check_violation then null;end;
 begin
  insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v,s,'destination_summit','{}');
  raise exception 'unverified destination allowed';
 exception when others then if sqlerrm<>'alpine destination requires documented summit and verified destination' then raise;end if;end;
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v,s,'destination_summit','{"destination_verified":true,"method":"synthetic_transaction_test"}');
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(a,v,'ascension_via','{"method":"synthetic_transaction_test"}');
 begin
  insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v,s,'nearby_settlement','{}');
  raise exception 'nearby relation allowed';
 exception when others then if sqlerrm<>'use autonomous alpine route, explicit ascent event and no nearby settlement relation' then raise;end if;end;
end $$;
rollback;
