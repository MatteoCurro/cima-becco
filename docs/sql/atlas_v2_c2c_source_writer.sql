-- Macro 1: a single private source writer. Raw documents, geometry and media
-- remain in the private content-addressed archive. This is not a public catalog.
create table cima_atlas_v2_private.import_candidates(
 item_id uuid primary key references cima_atlas_v2_private.import_batch_items(item_id) on delete restrict,
 source_id uuid not null references cima_atlas_v2_private.source_documents(source_id) on delete restrict,
 family text not null check(family in ('itinerary','alpine_route','ski_tour','ferrata','summit','pass','lake','refuge','bivouac','climbing_crag','climbing_route_review','gym','alpine_or_sport_review','ski_alpine_mixed_review','mixed_route_review','route_review','waypoint_review','excluded_bike')),
 italian_title text check(length(btrim(italian_title)) between 1 and 280),
 normalized_facts jsonb not null default '{}' check(jsonb_typeof(normalized_facts)='object' and octet_length(normalized_facts::text)<=8192),
 latitude double precision check(latitude between -90 and 90),
 longitude double precision check(longitude between -180 and 180),
 archive_metadata jsonb not null check(jsonb_typeof(archive_metadata)='object' and archive_metadata->>'verified'='true' and archive_metadata->>'bucket'='atlas-tracks-private' and archive_metadata->>'encoding'='gzip' and coalesce(archive_metadata->>'stored_sha256','') ~ '^[a-f0-9]{64}$' and coalesce((archive_metadata->>'stored_bytes')::bigint,0)>0 and coalesce((archive_metadata->>'bytes')::bigint,0)>0),
 geometry_summary jsonb not null default '{}' check(jsonb_typeof(geometry_summary)='object' and octet_length(geometry_summary::text)<=2048),
 source_relations jsonb not null default '{}' check(jsonb_typeof(source_relations)='object' and octet_length(source_relations::text)<=16384),
 check((latitude is null)=(longitude is null))
);
create index atlas_import_candidates_source on cima_atlas_v2_private.import_candidates(source_id);
create index atlas_import_candidates_family on cima_atlas_v2_private.import_candidates(family);
alter table cima_atlas_v2_private.import_candidates enable row level security;
revoke all on cima_atlas_v2_private.import_candidates from public,anon,authenticated;
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.import_candidates for each row execute function cima_atlas_v2_private.capture_import_insert('item_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.import_text_languages for each row execute function cima_atlas_v2_private.capture_import_insert('item_id','field_key');

-- Each batch has a deterministic manifest, and each item is immutable.
-- Retry returns the first successful result; a sealed or undone batch cannot
-- accept new rows. Source identities are independent of canonical classification.
create function cima_atlas_v2_private.begin_c2c_import_batch(p_mapping text,p_hash text,p_locator text)
returns uuid language plpgsql set search_path='' as $$
declare b uuid;v_state text;v_locator text;
begin
 insert into cima_atlas_v2_private.import_batches(provider,mapping_version,manifest_sha256,manifest_locator)
 values('camptocamp',p_mapping,p_hash,p_locator) on conflict(provider,mapping_version,manifest_sha256) do nothing;
 select import_batch_id,state,manifest_locator into b,v_state,v_locator from cima_atlas_v2_private.import_batches
 where provider='camptocamp' and mapping_version=p_mapping and manifest_sha256=p_hash;
 if v_locator is distinct from p_locator or v_state='undone' then raise exception 'batch identity conflict or undone';end if;
 return b;
end $$;

create function cima_atlas_v2_private.ingest_c2c_source(p_batch uuid,p_doc jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare b record;v_source uuid;v_item uuid;v_sha text;v_id text;v_kind text;v_key text;v_scope text;v_rights jsonb;v_family text;v_decision text;v_field record;v_loc text;v_known record;v_name text;v_archive jsonb;
begin
 if jsonb_typeof(p_doc) is distinct from 'object' or octet_length(p_doc::text)>65536 then raise exception 'invalid normalized source';end if;
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.provider<>'camptocamp' then raise exception 'invalid batch';end if;
 v_sha:=p_doc->>'sha256';v_id:=p_doc->>'external_id';v_kind:=p_doc->>'document_kind';v_scope:=p_doc->>'scope';v_family:=p_doc->>'family';v_rights:=p_doc->'rights';
 if v_sha is null or v_sha !~ '^[a-f0-9]{64}$' or v_id is null or v_id !~ '^[1-9][0-9]*$'
 or v_kind is null or v_kind not in ('route','waypoint') or v_scope is null or length(v_scope)>100
 or jsonb_typeof(v_rights) is distinct from 'object' or v_rights->>'id' is distinct from 'CC-BY-SA-3.0' then raise exception 'invalid source identity or rights';end if;
 if (v_kind='route' and v_family in ('summit','pass','lake','refuge','bivouac','climbing_crag','gym','waypoint_review')) or
 (v_kind='waypoint' and v_family not in ('summit','pass','lake','refuge','bivouac','climbing_crag','gym','waypoint_review'))
 then raise exception 'source classification mismatch';end if;
 select item_id into v_item from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and document_kind=v_kind and external_id=v_id and content_sha256=v_sha;
 if found then return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);end if;
 if b.state<>'open' then raise exception 'batch closed';end if;
 -- Receiver verifies archive bytes independently before this transaction.
 v_key:='atlas/source/sha256/'||left(v_sha,2)||'/'||v_sha||'.gz';
 v_loc:='supabase://atlas-tracks-private/'||v_key;
 if not exists(select 1 from storage.objects o join storage.buckets bk on bk.id=o.bucket_id
 where o.bucket_id='atlas-tracks-private' and o.name=v_key and not bk.public)
 then raise exception 'verified private source archive required';end if;
 v_archive:=p_doc->'archive_metadata';
 -- Existing pilot assets already have verified compressed checksums. No
 -- unverified metadata fallback is allowed for previously unseen archives.
 if v_archive is null then
  select metadata into v_archive from cima_atlas_v2_private.assets
  where storage_key=v_key and sha256=v_sha and asset_kind='geometry' and metadata->>'verified'='true';
 end if;
 if v_archive is null then raise exception 'verified compressed archive metadata required';end if;
 if v_archive->>'stored_sha256' is null or not exists(select 1 from storage.objects where bucket_id='atlas-tracks-private' and name=v_key and (metadata->>'size')::bigint=(v_archive->>'stored_bytes')::bigint) then raise exception 'compressed archive size mismatch';end if;
 v_decision:=case when v_family='excluded_bike' then 'excluded' else 'review' end;
 insert into cima_atlas_v2_private.import_batch_items(import_batch_id,document_kind,external_id,content_sha256,decision,evidence)
 values(p_batch,v_kind,v_id,v_sha,v_decision,jsonb_build_object('family',v_family,'scope',v_scope,'publicationAllowed',false,'stage','source_intake')) returning item_id into v_item;
 perform set_config('cimabecco.import_item_id',v_item::text,true);
 insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status)
 values('camptocamp',v_kind,v_id,p_doc->>'version',v_sha,'https://api.camptocamp.org/'||case when v_kind='route' then 'routes/' else 'waypoints/' end||v_id,v_loc,(p_doc->>'retrieved_at')::timestamptz,v_scope,'review',v_rights,'held')
 on conflict(provider,document_kind,external_id,content_sha256) do nothing;
 select source_id,archive_locator into v_known from cima_atlas_v2_private.source_documents where provider='camptocamp' and document_kind=v_kind and external_id=v_id and content_sha256=v_sha;
 if not found or v_known.archive_locator is distinct from v_loc then raise exception 'source archive identity conflict';end if;
 v_source:=v_known.source_id;
 -- Do not use a foreign name as an Italian editorial title.
 v_name:=nullif(btrim(p_doc->>'italian_title'),'');
 if v_name is not null and p_doc#>>'{languages,title,original_language}' is distinct from 'it' then raise exception 'italian title provenance required';end if;
 insert into cima_atlas_v2_private.import_candidates(item_id,source_id,family,italian_title,normalized_facts,latitude,longitude,archive_metadata,geometry_summary,source_relations)
 values(v_item,v_source,v_family,v_name,coalesce(p_doc->'facts','{}'),(p_doc->>'latitude')::double precision,(p_doc->>'longitude')::double precision,v_archive,coalesce(p_doc->'geometry','{}'),coalesce(p_doc->'relations','{}'));
 for v_field in select key,value from jsonb_each(coalesce(p_doc->'languages','{}')) loop
  insert into cima_atlas_v2_private.import_text_languages(item_id,source_id,field_key,source_locale_index,original_language,state)
  values(v_item,v_source,v_field.key,(v_field.value->>'source_locale_index')::integer,v_field.value->>'original_language',v_field.value->>'status');
 end loop;
 perform set_config('cimabecco.import_item_id','',true);
 return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);
end $$;

-- Every document must have a successful journal record before sealing.
create function cima_atlas_v2_private.seal_c2c_import_batch(p_batch uuid,p_expected integer)
returns jsonb language plpgsql set search_path='' as $$
declare b record;n integer;v_counts jsonb;
begin
 if p_expected is null or p_expected not between 1 and 6000 then raise exception 'invalid batch size';end if;
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.provider<>'camptocamp' or b.state='undone' then raise exception 'invalid batch';end if;
 select count(*) into n from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch;
 if n<>p_expected then raise exception 'incomplete batch: % of %',n,p_expected;end if;
 if b.state='open' then update cima_atlas_v2_private.import_batches set state='sealed',sealed_at=clock_timestamp() where import_batch_id=p_batch;end if;
 select jsonb_object_agg(q.decision,q.n) into v_counts from (select decision,count(*) n from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch group by decision) q;
 return jsonb_build_object('batch',p_batch,'count',n,'state','sealed','decisions',v_counts);
end $$;
revoke all on function cima_atlas_v2_private.begin_c2c_import_batch(text,text,text),cima_atlas_v2_private.ingest_c2c_source(uuid,jsonb),cima_atlas_v2_private.seal_c2c_import_batch(uuid,integer) from public,anon,authenticated;
 and coalesce((archive_metadata->>'stored_bytes')::bigint,0)>0 and coalesce((archive_metadata->>'bytes')::bigint,0)>0),
 geometry_summary jsonb not null default '{}' check(jsonb_typeof(geometry_summary)='object' and octet_length(geometry_summary::text)<=2048),
 source_relations jsonb not null default '{}' check(jsonb_typeof(source_relations)='object' and octet_length(source_relations::text)<=16384),
 check((latitude is null)=(longitude is null))
);
create index atlas_import_candidates_source on cima_atlas_v2_private.import_candidates(source_id);
create index atlas_import_candidates_family on cima_atlas_v2_private.import_candidates(family);
alter table cima_atlas_v2_private.import_candidates enable row level security;
revoke all on cima_atlas_v2_private.import_candidates from public,anon,authenticated;
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.import_candidates for each row execute function cima_atlas_v2_private.capture_import_insert('item_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.import_text_languages for each row execute function cima_atlas_v2_private.capture_import_insert('item_id','field_key');

-- Each batch has a deterministic manifest, and each item is immutable.
-- Retry returns the first successful result; a sealed or undone batch cannot
-- accept new rows. Source identities are independent of canonical classification.
create function cima_atlas_v2_private.begin_c2c_import_batch(p_mapping text,p_hash text,p_locator text)
returns uuid language plpgsql set search_path='' as $$
declare b uuid;v_state text;v_locator text;
begin
 insert into cima_atlas_v2_private.import_batches(provider,mapping_version,manifest_sha256,manifest_locator)
 values('camptocamp',p_mapping,p_hash,p_locator) on conflict(provider,mapping_version,manifest_sha256) do nothing;
 select import_batch_id,state,manifest_locator into b,v_state,v_locator from cima_atlas_v2_private.import_batches
 where provider='camptocamp' and mapping_version=p_mapping and manifest_sha256=p_hash;
 if v_locator is distinct from p_locator or v_state='undone' then raise exception 'batch identity conflict or undone';end if;
 return b;
end $$;

create function cima_atlas_v2_private.ingest_c2c_source(p_batch uuid,p_doc jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare b record;v_source uuid;v_item uuid;v_sha text;v_id text;v_kind text;v_key text;v_scope text;v_rights jsonb;v_family text;v_decision text;v_field record;v_loc text;v_known record;v_name text;
begin
 if jsonb_typeof(p_doc) is distinct from 'object' or octet_length(p_doc::text)>65536 then raise exception 'invalid normalized source';end if;
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.provider<>'camptocamp' then raise exception 'invalid batch';end if;
 v_sha:=p_doc->>'sha256';v_id:=p_doc->>'external_id';v_kind:=p_doc->>'document_kind';v_scope:=p_doc->>'scope';v_family:=p_doc->>'family';v_rights:=p_doc->'rights';
 if v_sha is null or v_sha !~ '^[a-f0-9]{64}$' or v_id is null or v_id !~ '^[1-9][0-9]*$'
 or v_kind is null or v_kind not in ('route','waypoint') or v_scope is null or length(v_scope)>100
 or jsonb_typeof(v_rights) is distinct from 'object' or v_rights->>'id' is distinct from 'CC-BY-SA-3.0' then raise exception 'invalid source identity or rights';end if;
 if (v_kind='route' and v_family in ('summit','pass','lake','refuge','bivouac','climbing_crag','gym','waypoint_review')) or
 (v_kind='waypoint' and v_family not in ('summit','pass','lake','refuge','bivouac','climbing_crag','gym','waypoint_review'))
 then raise exception 'source classification mismatch';end if;
 select item_id into v_item from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and document_kind=v_kind and external_id=v_id and content_sha256=v_sha;
 if found then return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);end if;
 if b.state<>'open' then raise exception 'batch closed';end if;
 -- Receiver verifies archive bytes independently before this transaction.
 v_key:='atlas/source/sha256/'||left(v_sha,2)||'/'||v_sha||'.gz';
 v_loc:='supabase://atlas-tracks-private/'||v_key;
 if not exists(select 1 from storage.objects o join storage.buckets bk on bk.id=o.bucket_id
 where o.bucket_id='atlas-tracks-private' and o.name=v_key and not bk.public)
 then raise exception 'verified private source archive required';end if;
 v_decision:=case when v_family='excluded_bike' then 'excluded' else 'review' end;
 insert into cima_atlas_v2_private.import_batch_items(import_batch_id,document_kind,external_id,content_sha256,decision,evidence)
 values(p_batch,v_kind,v_id,v_sha,v_decision,jsonb_build_object('family',v_family,'scope',v_scope,'publicationAllowed',false,'stage','source_intake')) returning item_id into v_item;
 perform set_config('cimabecco.import_item_id',v_item::text,true);
 insert into cima_atlas_v2_private.source_documents(provider,document_kind,external_id,source_version,content_sha256,source_url,archive_locator,retrieved_at,territorial_scope,rights_status,rights,reconciliation_status)
 values('camptocamp',v_kind,v_id,p_doc->>'version',v_sha,'https://api.camptocamp.org/'||case when v_kind='route' then 'routes/' else 'waypoints/' end||v_id,v_loc,(p_doc->>'retrieved_at')::timestamptz,v_scope,'review',v_rights,'held')
 on conflict(provider,document_kind,external_id,content_sha256) do nothing;
 select source_id,archive_locator into v_known from cima_atlas_v2_private.source_documents where provider='camptocamp' and document_kind=v_kind and external_id=v_id and content_sha256=v_sha;
 if not found or v_known.archive_locator is distinct from v_loc then raise exception 'source archive identity conflict';end if;
 v_source:=v_known.source_id;
 -- Do not use a foreign name as an Italian editorial title.
 v_name:=nullif(btrim(p_doc->>'italian_title'),'');
 if v_name is not null and p_doc#>>'{languages,title,original_language}' is distinct from 'it' then raise exception 'italian title provenance required';end if;
 insert into cima_atlas_v2_private.import_candidates(item_id,source_id,family,italian_title,normalized_facts,latitude,longitude,geometry_summary,source_relations)
 values(v_item,v_source,v_family,v_name,coalesce(p_doc->'facts','{}'),(p_doc->>'latitude')::double precision,(p_doc->>'longitude')::double precision,coalesce(p_doc->'geometry','{}'),coalesce(p_doc->'relations','{}'));
 for v_field in select key,value from jsonb_each(coalesce(p_doc->'languages','{}')) loop
  insert into cima_atlas_v2_private.import_text_languages(item_id,source_id,field_key,source_locale_index,original_language,state)
  values(v_item,v_source,v_field.key,(v_field.value->>'source_locale_index')::integer,v_field.value->>'original_language',v_field.value->>'status');
 end loop;
 perform set_config('cimabecco.import_item_id','',true);
 return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);
end $$;

-- Every document must have a successful journal record before sealing.
create function cima_atlas_v2_private.seal_c2c_import_batch(p_batch uuid,p_expected integer)
returns jsonb language plpgsql set search_path='' as $$
declare b record;n integer;v_counts jsonb;
begin
 if p_expected is null or p_expected not between 1 and 6000 then raise exception 'invalid batch size';end if;
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.provider<>'camptocamp' or b.state='undone' then raise exception 'invalid batch';end if;
 select count(*) into n from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch;
 if n<>p_expected then raise exception 'incomplete batch: % of %',n,p_expected;end if;
 if b.state='open' then update cima_atlas_v2_private.import_batches set state='sealed',sealed_at=clock_timestamp() where import_batch_id=p_batch;end if;
 select jsonb_object_agg(q.decision,q.n) into v_counts from (select decision,count(*) n from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch group by decision) q;
 return jsonb_build_object('batch',p_batch,'count',n,'state','sealed','decisions',v_counts);
end $$;
revoke all on function cima_atlas_v2_private.begin_c2c_import_batch(text,text,text),cima_atlas_v2_private.ingest_c2c_source(uuid,jsonb),cima_atlas_v2_private.seal_c2c_import_batch(uuid,integer) from public,anon,authenticated;
