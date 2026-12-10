begin;
do $$
declare p record;b uuid;pr uuid;r jsonb;doc jsonb;v_item uuid;v_entity uuid;v_source uuid;
begin
 select * into p from cima_atlas_v2_private.source_documents where provider='camptocamp' order by external_id limit 1;
 b:=cima_atlas_v2_private.begin_c2c_import_batch('cms-identity-test',repeat('8',64),'transaction:test');
 doc:=jsonb_build_object('sha256',p.content_sha256,'external_id','999999999994','document_kind','route','scope','italy_geometry','family','itinerary','rights',p.rights,'version','test','retrieved_at',p.retrieved_at,'italian_title','TEST italiano','facts',jsonb_build_object('activities',jsonb_build_array('hiking')),'geometry',jsonb_build_object('gate','line_candidate','points',100),'languages',jsonb_build_object('title',jsonb_build_object('source_locale_index',0,'original_language','it','status','italian_available')));
 r:=cima_atlas_v2_private.ingest_c2c_source(b,doc);v_item:=(r->>'item_id')::uuid;
 select source_id into v_source from cima_atlas_v2_private.import_candidates where item_id=v_item;
 perform cima_atlas_v2_private.seal_c2c_import_batch(b,1);
 pr:=cima_atlas_v2_private.begin_c2c_import_batch('cms-identity-promotion-test',repeat('9',64),'transaction:test');
 r:=cima_atlas_v2_private.promote_c2c_candidate(pr,v_item,'itinerary',null,'{"status":"verified_no_equivalence","catalog_checked":true}');
 if r->>'decision'<>'create_draft' then raise exception 'itinerary draft failed: %',r;end if;
 v_entity:=(r->>'canonical_entity_id')::uuid;
 if v_entity<>v_source or not cima_atlas_v2_private.itinerary_track_ok(v_source) then raise exception 'CMS source identity not compatible';end if;
 if not exists(select 1 from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.assets a on a.asset_id=i.track_asset_id where i.source_id=v_source and a.metadata->>'stored_sha256' ~ '^[a-f0-9]{64}$') then raise exception 'compressed archive checksum missing';end if;
 perform cima_atlas_v2_private.seal_c2c_import_batch(pr,1);
 perform cima_atlas_v2_private.undo_import_batch(pr,true);
end $$;
set constraints all immediate;
rollback;
