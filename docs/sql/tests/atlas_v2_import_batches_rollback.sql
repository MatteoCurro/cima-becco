-- Fixture uses a verified pilot archive solely in a rolled-back test transaction.
begin;
do $$
declare b uuid;p record;s uuid;n uuid;r jsonb;e uuid;cnt bigint;
begin
 select count(*) into cnt from public.cima_atlas_entities;
 select d.*,i.track_asset_id,i.activities,i.facts into p from cima_atlas_v2_private.source_documents d join cima_atlas_v2_private.itinerary_intake i using(source_id) where d.provider='camptocamp' order by d.external_id limit 1;
 insert into cima_atlas_v2_private.import_batches(provider,mapping_version,manifest_sha256,manifest_locator) values('camptocamp','test-only',repeat('1',64),'transaction:test') returning import_batch_id into b;
 r:=cima_atlas_v2_private.import_staged_itinerary(b,p.source_id);
 if r->>'decision'<>'already_present' then raise exception 'baseline duplicate handling failed';end if;
 insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status)
 values('camptocamp','route','999999999999','1',p.content_sha256,'https://api.camptocamp.org/routes/999999999999',p.archive_locator,now(),p.territorial_scope,'review',p.rights,'held') returning source_id into n;
 insert into cima_atlas_v2_private.itinerary_intake(source_id,track_asset_id,display_name,activities,facts,match_evidence) values(n,p.track_asset_id,'TEST synthetic private route',p.activities,p.facts,jsonb_build_object('status','no_strong_overlap_review','canonical_geometry_comparison','verified_no_equivalence'));
 r:=cima_atlas_v2_private.import_staged_itinerary(b,n);
 if r->>'decision'<>'create_draft' or not cima_atlas_v2_private.itinerary_track_ok(n) then raise exception 'new canonical itinerary failed';end if;
 if (select count(*) from cima_atlas_v2_private.import_batch_events where item_id=(r->>'item_id')::uuid)<>5 then raise exception 'missing create journal';end if;
 if r is distinct from cima_atlas_v2_private.import_staged_itinerary(b,n) then raise exception 'retry not idempotent';end if;
 insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status)
 values('camptocamp','route',p.external_id,'test-version',repeat('a',64),p.source_url,p.archive_locator,now(),p.territorial_scope,'review',p.rights,'held') returning source_id into s;
 r:=cima_atlas_v2_private.import_link_known_source(b,s); e:=(r->>'canonical_entity_id')::uuid;
 if r->>'decision'<>'link_existing' then raise exception 'known-source reconciliation failed';end if;
 perform set_config('cimabecco.import_item_id',r->>'item_id',true);
 begin
  update public.cima_atlas_entities set display_name='TEST should fail' where entity_id=e;
  raise exception 'baseline overwrite unexpectedly allowed';
 exception when others then if sqlerrm<>'import must not overwrite or delete baseline rows' then raise;end if;end;
 perform set_config('cimabecco.import_item_id','',true);
 update cima_atlas_v2_private.import_batches set state='sealed',sealed_at=clock_timestamp() where import_batch_id=b;
 r:=cima_atlas_v2_private.undo_import_batch(b,false);
 if r->>'removable_rows'<>'6' or r->'conflicts'<>'[]'::jsonb then raise exception 'undo preview failed: %',r;end if;
 insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(n,e,'related_to','{}');
 if jsonb_array_length(cima_atlas_v2_private.undo_import_batch(b,false)->'conflicts')=0 then raise exception 'later dependency not detected';end if;
 begin
  perform cima_atlas_v2_private.undo_import_batch(b,true);
  raise exception 'undo with dependency unexpectedly allowed';
 exception when others then if sqlerrm<>'import undo has conflicts; preview required' then raise;end if;end;
 delete from cima_atlas_v2_private.entity_relations where from_entity_id=n and to_entity_id=e and relation_type='related_to';
 r:=cima_atlas_v2_private.undo_import_batch(b,true);
 if exists(select 1 from public.cima_atlas_entities where entity_id=n) or exists(select 1 from cima_atlas_v2_private.entity_source_links where source_id=s) then raise exception 'undo failed';end if;
 if (select count(*) from public.cima_atlas_entities)<>cnt then raise exception 'baseline count changed';end if;
 if not exists(select 1 from cima_atlas_v2_private.source_documents where source_id=n) or not exists(select 1 from cima_atlas_v2_private.import_batches where import_batch_id=b and state='undone') then raise exception 'archive or audit lost';end if;
end $$;
set constraints all immediate;
rollback;
