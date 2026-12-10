begin;
do $$
declare p record;b uuid;r jsonb;doc jsonb;item uuid;cnt bigint;
begin
 select count(*) into cnt from public.cima_atlas_entities;
 select * into p from cima_atlas_v2_private.source_documents where provider='camptocamp' order by external_id limit 1;
 b:=cima_atlas_v2_private.begin_c2c_import_batch('source-writer-test',repeat('2',64),'transaction:test');
 if b is distinct from cima_atlas_v2_private.begin_c2c_import_batch('source-writer-test',repeat('2',64),'transaction:test') then raise exception 'batch retry failed';end if;
 doc:=jsonb_build_object('sha256',p.content_sha256,'external_id','999999999998','document_kind','route','scope',p.territorial_scope,'family','ski_tour','rights',p.rights,'version','test','retrieved_at',p.retrieved_at,'italian_title','TEST italiano','facts',jsonb_build_object('height_diff_up',1200),'geometry',jsonb_build_object('gate','line_candidate'),'languages',jsonb_build_object('title',jsonb_build_object('source_locale_index',0,'original_language','it','status','italian_available'),'description',jsonb_build_object('source_locale_index',1,'original_language','fr','status','translation_pending')));
 r:=cima_atlas_v2_private.ingest_c2c_source(b,doc);item:=(r->>'item_id')::uuid;
 if r->>'decision'<>'review' or not exists(select 1 from cima_atlas_v2_private.import_candidates where item_id=item and family='ski_tour') then raise exception 'candidate intake failed';end if;
 if (select count(*) from cima_atlas_v2_private.import_batch_events where item_id=item)<>4 then raise exception 'source/candidate/language journal missing';end if;
 if r is distinct from cima_atlas_v2_private.ingest_c2c_source(b,doc) then raise exception 'retry failed';end if;
 begin
  perform cima_atlas_v2_private.seal_c2c_import_batch(b,2);
  raise exception 'partial seal allowed';
 exception when others then if sqlerrm<>'incomplete batch: 1 of 2' then raise;end if;end;
 r:=cima_atlas_v2_private.seal_c2c_import_batch(b,1);
 if r->>'state'<>'sealed' then raise exception 'seal failed';end if;
 if (select count(*) from public.cima_atlas_entities)<>cnt then raise exception 'source intake modified canonical catalog';end if;
 if (cima_atlas_v2_private.undo_import_batch(b,false)->>'retained_archive_rows')::int<>4 then raise exception 'archive undo preview wrong';end if;
 perform cima_atlas_v2_private.undo_import_batch(b,true);
 if not exists(select 1 from cima_atlas_v2_private.import_candidates where item_id=item) then raise exception 'immutable audit removed';end if;
end $$;
rollback;
