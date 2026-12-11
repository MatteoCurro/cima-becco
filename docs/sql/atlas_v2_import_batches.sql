-- Additive private import ledger. Existing catalog is point zero; no backfill.
-- First writer is insert-only: existing canonical content can receive evidence
-- links, never be overwritten. Later editorial updates use the revision writer.
create table cima_atlas_v2_private.import_batches(
 import_batch_id uuid primary key default gen_random_uuid(),
 provider text not null check(provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
 mapping_version text not null check(length(btrim(mapping_version)) between 1 and 80),
 manifest_sha256 text not null check(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 manifest_locator text not null check(length(btrim(manifest_locator)) between 1 and 1000),
 state text not null default 'open' check(state in ('open','sealed','undone')),
 started_at timestamptz not null default clock_timestamp(),
 sealed_at timestamptz,
 undone_at timestamptz,
 unique(provider,mapping_version,manifest_sha256)
);
create table cima_atlas_v2_private.import_batch_items(
 item_id uuid primary key default gen_random_uuid(),
 import_batch_id uuid not null references cima_atlas_v2_private.import_batches(import_batch_id) on delete restrict,
 document_kind text not null check(document_kind ~ '^[a-z][a-z0-9_-]{1,59}$'),
 external_id text not null check(length(btrim(external_id)) between 1 and 200),
 content_sha256 text not null check(content_sha256 ~ '^[a-f0-9]{64}$'),
 decision text not null check(decision in ('create_draft','link_existing','already_present','review','excluded')),
 canonical_entity_id uuid, -- historical reference retained after undo
 evidence jsonb not null default '{}' check(jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=32768),
 imported_at timestamptz not null default clock_timestamp(),
 unique(import_batch_id,document_kind,external_id,content_sha256)
);
create table cima_atlas_v2_private.import_batch_events(
 event_id bigint generated always as identity primary key,
 item_id uuid not null references cima_atlas_v2_private.import_batch_items(item_id) on delete restrict,
 table_name text not null,
 row_key jsonb not null check(jsonb_typeof(row_key)='object'),
 operation text not null check(operation='insert'),
 after_sha256 text not null check(after_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default clock_timestamp()
);
create index atlas_import_events_target on cima_atlas_v2_private.import_batch_events ((row_key->>'kind'),(row_key->>'atlas_id')) where table_name='cima_cms_private.targets';
create index atlas_import_events_item on cima_atlas_v2_private.import_batch_events(item_id,event_id);
create index atlas_import_items_entity on cima_atlas_v2_private.import_batch_items(canonical_entity_id);
create index atlas_import_items_source on cima_atlas_v2_private.import_batch_items(document_kind,external_id,content_sha256);
alter table cima_atlas_v2_private.import_batches enable row level security;
alter table cima_atlas_v2_private.import_batch_items enable row level security;
alter table cima_atlas_v2_private.import_batch_events enable row level security;
revoke all on cima_atlas_v2_private.import_batches,cima_atlas_v2_private.import_batch_items,cima_atlas_v2_private.import_batch_events from public,anon,authenticated;
create function cima_atlas_v2_private.import_row_hash(p_row jsonb) returns text
language sql immutable strict set search_path='' as $$
 select encode(sha256(convert_to(p_row::text,'UTF8')),'hex')
$$;
-- Ledger is written in the same transaction as the canonical change.
-- Context must be set by the privileged importer, not by the public CMS.
create function cima_atlas_v2_private.capture_import_insert() returns trigger
language plpgsql set search_path='' as $$
declare v_item uuid; v_row jsonb; v_key jsonb; v_decision text; v_entity uuid; v_provider text; v_col text;
begin
 if nullif(current_setting('cimabecco.import_item_id',true),'') is null then
  if tg_op='DELETE' then return old; else return new; end if;
 end if;
 v_item:=current_setting('cimabecco.import_item_id',true)::uuid;
 select i.decision,i.canonical_entity_id,b.provider into v_decision,v_entity,v_provider
 from cima_atlas_v2_private.import_batch_items i join cima_atlas_v2_private.import_batches b using(import_batch_id)
 where i.item_id=v_item and b.state='open' for share of b;
 if not found then raise exception 'invalid import context';end if;
 -- Intake-only items may write evidence, never canonical rows.
 if v_decision not in ('create_draft','link_existing') and tg_table_name not in ('source_documents','assets','itinerary_intake','import_candidates','import_text_languages') then raise exception 'archive-only item cannot change canonical catalog';end if;
 if tg_op<>'INSERT' then raise exception 'import must not overwrite or delete baseline rows'; end if;
 v_row:=to_jsonb(new);
 if tg_table_name='cima_atlas_entities' and (v_decision<>'create_draft' or v_row->>'publication_state'<>'draft' or (v_row->>'entity_id')::uuid is distinct from v_entity) then raise exception 'only new private canonical identities allowed';end if;
 if tg_table_name='entity_data' and (v_decision<>'create_draft' or (v_row->>'entity_id')::uuid is distinct from v_entity or v_row->>'origin'<>'external') then raise exception 'only new external payload allowed';end if;
 if tg_table_name='source_documents' and v_row->>'provider' is distinct from v_provider then raise exception 'provider mismatch';end if;
 if tg_table_name in ('import_candidates','import_text_languages') and (v_row->>'item_id')::uuid is distinct from v_item then raise exception 'import evidence item mismatch';end if;
 if tg_table_name='entity_source_links' and (v_row->>'entity_id')::uuid is distinct from v_entity then raise exception 'source link target mismatch';end if;
 if tg_table_name='entity_assets' and (v_decision<>'create_draft' or (v_row->>'entity_id')::uuid is distinct from v_entity) then raise exception 'asset association requires new draft';end if;
 if tg_table_name='entity_relations' and (v_entity is null or v_entity not in ((v_row->>'from_entity_id')::uuid,(v_row->>'to_entity_id')::uuid)) then raise exception 'relation endpoint mismatch';end if;
 if tg_table_name='entity_relations' and v_row#>>'{evidence,publication_state}' is distinct from 'candidate' then raise exception 'import relations must be candidate';end if;
 if tg_table_name='targets' and (v_decision<>'create_draft' or not exists(select 1 from public.cima_atlas_entities e where e.entity_id=v_entity and e.kind=v_row->>'kind' and e.atlas_id=v_row->>'atlas_id' and e.publication_state='draft')) then raise exception 'target requires new draft';end if;
 v_key:='{}';
 foreach v_col in array tg_argv loop
  if v_row->v_col is null or v_row->v_col='null'::jsonb then raise exception 'missing import primary key';end if;
  v_key:=v_key||jsonb_build_object(v_col,v_row->v_col);
 end loop;
 insert into cima_atlas_v2_private.import_batch_events(item_id,table_name,row_key,operation,after_sha256)
 values(v_item,tg_table_schema||'.'||tg_table_name,v_key,'insert',cima_atlas_v2_private.import_row_hash(v_row));
 return new;
end $$;
revoke all on function cima_atlas_v2_private.capture_import_insert(),cima_atlas_v2_private.import_row_hash(jsonb) from public,anon,authenticated;
-- The normal CMS has no context and continues untouched.
create trigger capture_batch_import after insert or update or delete on public.cima_atlas_entities for each row execute function cima_atlas_v2_private.capture_import_insert('entity_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.entity_data for each row execute function cima_atlas_v2_private.capture_import_insert('entity_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.source_documents for each row execute function cima_atlas_v2_private.capture_import_insert('source_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.assets for each row execute function cima_atlas_v2_private.capture_import_insert('asset_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.itinerary_intake for each row execute function cima_atlas_v2_private.capture_import_insert('source_id');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.entity_source_links for each row execute function cima_atlas_v2_private.capture_import_insert('entity_id','source_id','relation');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.entity_assets for each row execute function cima_atlas_v2_private.capture_import_insert('entity_id','asset_id','role');
create trigger capture_batch_import after insert or update or delete on cima_atlas_v2_private.entity_relations for each row execute function cima_atlas_v2_private.capture_import_insert('from_entity_id','to_entity_id','relation_type');
create trigger capture_batch_import after insert or update or delete on cima_cms_private.targets for each row execute function cima_atlas_v2_private.capture_import_insert('kind','atlas_id');
-- No automatic mutation of existing editorial revisions or public source aliases.
create function cima_atlas_v2_private.block_import_editorial_write() returns trigger language plpgsql set search_path='' as $$
begin
 if nullif(current_setting('cimabecco.import_item_id',true),'') is not null then raise exception 'editorial/public alias write forbidden during raw import';end if;
 -- Recheck an undone imported target after the CMS revision lock, so a save
 -- started before the undo cannot recreate an orphan editorial revision.
 if tg_table_schema='cima_cms_private' and tg_table_name='revisions' and tg_op='INSERT' then
  if not exists(select 1 from cima_cms_private.targets t where t.kind=new.kind and t.atlas_id=new.atlas_id)
  and exists(select 1 from cima_atlas_v2_private.import_batch_events ev
    join cima_atlas_v2_private.import_batch_items i using(item_id)
    join cima_atlas_v2_private.import_batches b using(import_batch_id)
    where ev.table_name='cima_cms_private.targets' and ev.row_key->>'kind'=new.kind and ev.row_key->>'atlas_id'=new.atlas_id and b.state='undone')
  then raise exception 'imported target was removed; reopen CMS' using errcode='PT409';end if;
 end if;
 if tg_op='DELETE' then return old; else return new;end if;
end $$;
revoke all on function cima_atlas_v2_private.block_import_editorial_write() from public,anon,authenticated;
create trigger block_batch_import before insert or update or delete on cima_cms_private.entries for each row execute function cima_atlas_v2_private.block_import_editorial_write();
create trigger block_batch_import before insert or update or delete on cima_cms_private.revisions for each row execute function cima_atlas_v2_private.block_import_editorial_write();
create trigger block_batch_import before insert or update or delete on public.cima_atlas_source_aliases for each row execute function cima_atlas_v2_private.block_import_editorial_write();

-- Reuse the canonical 100-itinerary pilot data contract. Never construct tracks
-- or create another identity for another version of the same Camptocamp route.
create function cima_atlas_v2_private.import_staged_itinerary(p_batch uuid,p_source uuid)
returns jsonb language plpgsql set search_path='' as $$
declare v record; b record; v_entity uuid; v_item uuid; v_decision text; v_evidence jsonb; v_entities uuid[]; v_kind text;
begin
 perform pg_advisory_xact_lock(45320261209);
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.state<>'open' or b.provider<>'camptocamp' then raise exception 'invalid import batch';end if;
 select i.*,s.external_id,s.source_url,s.content_sha256,s.rights_status,s.reconciliation_status,s.territorial_scope
 into v from cima_atlas_v2_private.itinerary_intake i join cima_atlas_v2_private.source_documents s using(source_id)
 where i.source_id=p_source and s.provider='camptocamp' and s.document_kind='route';
 if not found then raise exception 'missing verified itinerary intake';end if;
 select item_id into v_item from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and document_kind='route' and external_id=v.external_id and content_sha256=v.content_sha256;
 if found then return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);end if;
 -- All versions share one identity, including the point-zero pilot.
 select array_agg(distinct e.entity_id) into v_entities from public.cima_atlas_entities e
 where e.atlas_id='c2c:route:'||v.external_id or exists(
  select 1 from cima_atlas_v2_private.entity_source_links l
  join cima_atlas_v2_private.source_documents s using(source_id)
  where l.entity_id=e.entity_id and l.relation='identity'
  and s.provider='camptocamp' and s.document_kind='route' and s.external_id=v.external_id);
 if coalesce(cardinality(v_entities),0)>1 then v_decision:='review';
 elsif cardinality(v_entities)=1 then
  v_entity:=v_entities[1];
  select kind into v_kind from public.cima_atlas_entities where entity_id=v_entity;
  if v_kind='itinerary' and exists(select 1 from cima_atlas_v2_private.entity_source_links where entity_id=v_entity and source_id=p_source and relation in ('identity','describes')) then v_decision:='already_present';
  else v_decision:='review';end if;
 elsif v.review_state='rejected' or v.rights_status='restricted' then v_decision:='excluded';
 elsif v.activities<>array['hiking']::text[] or v.external_id !~ '^[1-9][0-9]*$'
   or v.rights_status not in ('review','permitted') or v.territorial_scope not in ('italy_geometry','italy_reference_point')
   or v.match_evidence->>'status' is distinct from 'no_strong_overlap_review'
   or coalesce(v.match_evidence->>'canonical_geometry_comparison','')<>'verified_no_equivalence'
 then v_decision:='review';
 else v_decision:='create_draft';v_entity:=p_source;end if;
 v_evidence:=jsonb_build_object('source_id',p_source,'sourceUrl',v.source_url,'crosswalk',v.match_evidence,'publicationAllowed',false);
 insert into cima_atlas_v2_private.import_batch_items(import_batch_id,document_kind,external_id,content_sha256,decision,canonical_entity_id,evidence)
 values(p_batch,'route',v.external_id,v.content_sha256,v_decision,v_entity,v_evidence) returning item_id into v_item;
 if v_decision='create_draft' then
  perform set_config('cimabecco.import_item_id',v_item::text,true);
  insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state)
   values(v_entity,'itinerary','c2c:route:'||v.external_id,v.display_name,'/itinerari/c2c-'||v.external_id||'/','draft');
  insert into cima_atlas_v2_private.entity_data(entity_id,payload,external_fields,origin,origin_source_id)
   values(v_entity,jsonb_build_object('id','c2c:route:'||v.external_id,'name',v.display_name,'kind','itinerary','activities',v.activities,'facts',v.facts,'sourceUrl',v.source_url),
    jsonb_build_object('/geometry',jsonb_build_object('source_id',p_source,'source_pointer','/geometry/geom_detail','content_sha256',v.content_sha256,'crs','EPSG:3857')),'external',p_source);
  insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence) values(v_entity,p_source,'identity',v_evidence);
  insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position) values(v_entity,v.track_asset_id,'track',0);
  insert into cima_cms_private.targets(kind,atlas_id) values('itinerary','c2c:route:'||v.external_id);
  if not cima_atlas_v2_private.itinerary_track_ok(v_entity) then raise exception 'verified private source track required';end if;
  perform set_config('cimabecco.import_item_id','',true);
 end if;
 return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);
end $$;
revoke all on function cima_atlas_v2_private.import_staged_itinerary(uuid,uuid) from public,anon,authenticated;

-- Exact source identity from the existing registry, never similarity alone.
create function cima_atlas_v2_private.import_link_known_source(p_batch uuid,p_source uuid)
returns jsonb language plpgsql set search_path='' as $$
declare s record;b record;v_entities uuid[];v_entity uuid;v_item uuid;v_decision text;
begin
 perform pg_advisory_xact_lock(45320261209);
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.state<>'open' then raise exception 'invalid import batch';end if;
 select * into s from cima_atlas_v2_private.source_documents where source_id=p_source and provider=b.provider;
 if not found then raise exception 'source missing or provider mismatch';end if;
 select item_id into v_item from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and document_kind=s.document_kind and external_id=s.external_id and content_sha256=s.content_sha256;
 if found then return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);end if;
 select array_agg(distinct l.entity_id) into v_entities from cima_atlas_v2_private.entity_source_links l
 join cima_atlas_v2_private.source_documents d using(source_id)
 where d.provider=s.provider and d.document_kind=s.document_kind and d.external_id=s.external_id and l.relation='identity';
 if s.rights_status='restricted' then v_decision:='excluded';
 elsif coalesce(cardinality(v_entities),0)<>1 or s.rights_status not in ('review','permitted') then v_decision:='review';
 else
  v_entity:=v_entities[1];
  if exists(select 1 from cima_atlas_v2_private.entity_source_links where entity_id=v_entity and source_id=p_source and relation in ('identity','describes')) then v_decision:='already_present';
  else v_decision:='link_existing';end if;
 end if;
 insert into cima_atlas_v2_private.import_batch_items(import_batch_id,document_kind,external_id,content_sha256,decision,canonical_entity_id,evidence)
 values(p_batch,s.document_kind,s.external_id,s.content_sha256,v_decision,v_entity,jsonb_build_object('source_id',p_source,'method','exact_existing_source_identity','publicationAllowed',false)) returning item_id into v_item;
 if v_decision='link_existing' then
  perform set_config('cimabecco.import_item_id',v_item::text,true);
  insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence)
  values(v_entity,p_source,'describes',jsonb_build_object('method','exact_existing_source_identity','publication_state','candidate','import_batch_id',p_batch));
  perform set_config('cimabecco.import_item_id','',true);
 end if;
 return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);
end $$;
revoke all on function cima_atlas_v2_private.import_link_known_source(uuid,uuid) from public,anon,authenticated;

-- Compensate only known insertions, never rewrite the existing baseline.
-- The exact PK predicates use the table's types and indexes; row hashes
-- detect later edits. Archived source/asset/intake rows are retained.
create function cima_atlas_v2_private.import_event_predicate(p_table text,p_key jsonb)
returns text language plpgsql stable set search_path='' as $$
declare v_keys text[];v_col text;v_pred text:='';v_type text;
begin
 v_keys:=case p_table
 when 'public.cima_atlas_entities' then array['entity_id']
 when 'cima_atlas_v2_private.entity_data' then array['entity_id']
 when 'cima_atlas_v2_private.entity_source_links' then array['entity_id','source_id','relation']
 when 'cima_atlas_v2_private.entity_assets' then array['entity_id','asset_id','role']
 when 'cima_atlas_v2_private.entity_relations' then array['from_entity_id','to_entity_id','relation_type']
 when 'cima_cms_private.targets' then array['kind','atlas_id']
 else null end;
 if v_keys is null or (select count(*) from jsonb_object_keys(p_key))<>cardinality(v_keys) then raise exception 'unsupported undo row';end if;
 foreach v_col in array v_keys loop
  if p_key->>v_col is null then raise exception 'missing undo key';end if;
  v_type:=case when v_col in ('entity_id','source_id','asset_id','from_entity_id','to_entity_id') then 'uuid' else 'text' end;
  v_pred:=v_pred||case when v_pred='' then '' else ' and ' end||format('t.%I=($1->>%L)::%s',v_col,v_col,v_type);
 end loop;
 return v_pred;
end $$;
create function cima_atlas_v2_private.undo_import_batch(p_batch uuid,p_apply boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare b record;v record;v_hash text;v_pred text;v_count integer:=0;v_conflicts jsonb:='[]';v_archives integer:=0;
begin
 perform pg_advisory_xact_lock(45320261209);
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.state<>'sealed' then raise exception 'only sealed import batch can be undone';end if;
 -- Use the same revision advisory lock as the editor; lock ordered by
 -- identity to prevent inconsistent lock ordering across import batches.
 for v in select distinct e.kind,e.atlas_id from cima_atlas_v2_private.import_batch_items i
 join public.cima_atlas_entities e on e.entity_id=i.canonical_entity_id
 where i.import_batch_id=p_batch and i.decision='create_draft' order by e.kind,e.atlas_id loop
  perform pg_advisory_xact_lock(hashtextextended(v.kind||':'||v.atlas_id,5491));
 end loop;
 -- Later revisions, publications and dependencies are not removed.
 if exists(select 1 from cima_atlas_v2_private.import_batch_items i
 join public.cima_atlas_entities e on e.entity_id=i.canonical_entity_id
 where i.import_batch_id=p_batch and i.decision='create_draft' and
 (e.publication_state<>'draft' or exists(select 1 from cima_cms_private.revisions r where r.kind=e.kind and r.atlas_id=e.atlas_id)
 or exists(select 1 from cima_atlas_v2_private.publication_queue q where q.entity_id=e.entity_id)
 or exists(select 1 from cima_atlas_v2_private.import_batch_items j join cima_atlas_v2_private.import_batches jb on jb.import_batch_id=j.import_batch_id where j.import_batch_id<>p_batch and jb.state<>'undone' and j.canonical_entity_id=e.entity_id and j.imported_at>i.imported_at)))
 then v_conflicts:=v_conflicts||jsonb_build_array('later revision, publication or import');end if;
 if exists(
 with created as (select canonical_entity_id as id from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and decision='create_draft'),
 recorded as (select ev.table_name,ev.row_key from cima_atlas_v2_private.import_batch_events ev join cima_atlas_v2_private.import_batch_items i using(item_id) where i.import_batch_id=p_batch)
 select 1 from cima_atlas_v2_private.entity_relations r where (r.from_entity_id in (select id from created) or r.to_entity_id in (select id from created))
 and not exists(select 1 from recorded x where x.table_name='cima_atlas_v2_private.entity_relations' and x.row_key=jsonb_build_object('from_entity_id',r.from_entity_id,'to_entity_id',r.to_entity_id,'relation_type',r.relation_type))
 union all select 1 from cima_atlas_v2_private.entity_source_links l where l.entity_id in (select id from created)
 and not exists(select 1 from recorded x where x.table_name='cima_atlas_v2_private.entity_source_links' and x.row_key=jsonb_build_object('entity_id',l.entity_id,'source_id',l.source_id,'relation',l.relation))
 union all select 1 from cima_atlas_v2_private.entity_assets a where a.entity_id in (select id from created)
 and not exists(select 1 from recorded x where x.table_name='cima_atlas_v2_private.entity_assets' and x.row_key=jsonb_build_object('entity_id',a.entity_id,'asset_id',a.asset_id,'role',a.role))
 union all select 1 from public.cima_atlas_source_aliases a where a.entity_id in (select id from created)
 ) then v_conflicts:=v_conflicts||jsonb_build_array('later relationship, source, asset or alias');end if;
 for v in select ev.* from cima_atlas_v2_private.import_batch_events ev join cima_atlas_v2_private.import_batch_items i using(item_id) where i.import_batch_id=p_batch order by ev.event_id desc loop
  if v.table_name in ('cima_atlas_v2_private.source_documents','cima_atlas_v2_private.assets','cima_atlas_v2_private.itinerary_intake','cima_atlas_v2_private.import_candidates','cima_atlas_v2_private.import_text_languages') then v_archives:=v_archives+1;continue;end if;
  v_pred:=cima_atlas_v2_private.import_event_predicate(v.table_name,v.row_key);
  execute format('select cima_atlas_v2_private.import_row_hash(to_jsonb(t)) from %s t where %s for update',v.table_name,v_pred) into v_hash using v.row_key;
  if v_hash is distinct from v.after_sha256 then
   v_conflicts:=v_conflicts||jsonb_build_array(jsonb_build_object('event_id',v.event_id,'table',v.table_name,'reason','row changed or missing'));
  else v_count:=v_count+1;end if;
 end loop;
 if p_apply and jsonb_array_length(v_conflicts)>0 then raise exception 'import undo has conflicts; preview required';end if;
 if p_apply then
  -- Delete in reverse dependency order; restrictive FKs fail the entire
  -- transaction if a subsequent operation depends on one of these rows.
  for v in select ev.* from cima_atlas_v2_private.import_batch_events ev join cima_atlas_v2_private.import_batch_items i using(item_id) where i.import_batch_id=p_batch order by ev.event_id desc loop
   if v.table_name in ('cima_atlas_v2_private.source_documents','cima_atlas_v2_private.assets','cima_atlas_v2_private.itinerary_intake','cima_atlas_v2_private.import_candidates','cima_atlas_v2_private.import_text_languages') then continue;end if;
   v_pred:=cima_atlas_v2_private.import_event_predicate(v.table_name,v.row_key);
   execute format('delete from %s t where %s',v.table_name,v_pred) using v.row_key;
  end loop;
  update cima_atlas_v2_private.import_batches set state='undone',undone_at=clock_timestamp() where import_batch_id=p_batch;
 end if;
 return jsonb_build_object('batch',p_batch,'applied',p_apply,'removable_rows',v_count,'retained_archive_rows',v_archives,'conflicts',v_conflicts);
end $$;
revoke all on function cima_atlas_v2_private.import_event_predicate(text,jsonb),cima_atlas_v2_private.undo_import_batch(uuid,boolean) from public,anon,authenticated;
