-- Macro 1, common canonical writer. The source-only batch is immutable and
-- separated from the reconciliation batch. It cannot itself create a sheet.
create function cima_atlas_v2_private.promote_c2c_candidate(
 p_batch uuid,p_item uuid,p_kind text,p_match uuid,p_crosswalk jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare b record;c record;v_entities uuid[];v_entity uuid;v_item uuid;v_decision text;
 v_atlas text;v_path text;v_prefix text;v_parent uuid;v_parent_path text;v_asset uuid;v_geometry jsonb;v_evidence jsonb;
 v_payload jsonb;v_activities text[];v_kind text;
begin
 perform pg_advisory_xact_lock(45320261209);
 select * into b from cima_atlas_v2_private.import_batches where import_batch_id=p_batch for update;
 if not found or b.provider<>'camptocamp' then raise exception 'invalid reconciliation batch';end if;
 select x.*,s.provider,s.document_kind,s.external_id,s.content_sha256,s.source_url,s.archive_locator,s.rights_status,s.territorial_scope
 into c from cima_atlas_v2_private.import_candidates x
 join cima_atlas_v2_private.import_batch_items i using(item_id)
 join cima_atlas_v2_private.import_batches sb using(import_batch_id)
 join cima_atlas_v2_private.source_documents s using(source_id)
 where x.item_id=p_item and sb.state='sealed' and sb.provider='camptocamp'
 and i.decision='review' and sb.import_batch_id<>p_batch;
 if not found then raise exception 'sealed source candidate required';end if;
 if jsonb_typeof(p_crosswalk) is distinct from 'object' or octet_length(p_crosswalk::text)>8192 then raise exception 'invalid crosswalk evidence';end if;
 select item_id into v_item from cima_atlas_v2_private.import_batch_items where import_batch_id=p_batch and document_kind=c.document_kind and external_id=c.external_id and content_sha256=c.content_sha256;
 if found then return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);end if;
 if b.state<>'open' then raise exception 'reconciliation batch closed';end if;
 if p_kind not in ('itinerary','alpine_route','ski_tour','ferrata','summit','pass','lake','refuge','bivouac','climbing_crag','climbing_route','gym') or p_kind is null then raise exception 'unsupported canonical family';end if;
 if c.family is distinct from p_kind and not (
  (c.family in ('climbing_route_review','alpine_or_sport_review') and p_kind in ('climbing_route','alpine_route')) or
  (c.family='ski_alpine_mixed_review' and p_kind in ('ski_tour','alpine_route')) or
  (c.family='mixed_route_review' and p_kind in ('ferrata','alpine_route')))
 then raise exception 'incompatible source family';end if;
 if c.family is distinct from p_kind and p_crosswalk->>'classification_verified' is distinct from 'true'
 then raise exception 'mixed classification requires verification';end if;
 v_atlas:='c2c:'||c.document_kind||':'||c.external_id;
 -- Identity registry (including older versions and the original pilot) takes
 -- precedence over geometric/name candidates. Multiple identities are a conflict.
 select array_agg(distinct e.entity_id) into v_entities from public.cima_atlas_entities e
 where e.atlas_id=v_atlas or exists(
  select 1 from cima_atlas_v2_private.entity_source_links l
  join cima_atlas_v2_private.source_documents s using(source_id)
  where l.entity_id=e.entity_id and l.relation='identity'
  and s.provider=c.provider and s.document_kind=c.document_kind and s.external_id=c.external_id);
 if c.rights_status not in ('review','permitted') then v_decision:='excluded';
 elsif c.territorial_scope not in ('italy_geometry','italy_reference_point') then v_decision:='review';
 elsif coalesce(cardinality(v_entities),0)>1 then v_decision:='review';
 elsif cardinality(v_entities)=1 then
  v_entity:=v_entities[1];
  select kind into v_kind from public.cima_atlas_entities where entity_id=v_entity;
  if (v_kind<>p_kind and not (p_kind='itinerary' and v_kind='trail')) or (p_match is not null and p_match<>v_entity) then v_decision:='review';v_entity:=null;
  elsif exists(select 1 from cima_atlas_v2_private.entity_source_links where entity_id=v_entity and source_id=c.source_id and relation in ('identity','describes')) then v_decision:='already_present';
  else v_decision:='link_existing';end if;
 elsif p_match is not null then
  -- A match supplied by the trusted reconciliation process must be proven,
  -- not an arbitrary nearest entity. Its kind is checked against the live DB.
  select kind into v_kind from public.cima_atlas_entities where entity_id=p_match;
  if (v_kind=p_kind or (p_kind='itinerary' and v_kind='trail' and p_crosswalk->>'complete_route_verified'='true')) and p_crosswalk->>'status'='verified_equivalence' and p_crosswalk->>'canonical_entity_id'=p_match::text and length(coalesce(p_crosswalk->>'method',''))>0
  then v_entity:=p_match;v_decision:='link_existing';
  else v_decision:='review';end if;
 elsif p_crosswalk->>'status' is distinct from 'verified_no_equivalence' or p_crosswalk->>'catalog_checked' is distinct from 'true'
  or c.italian_title is null then v_decision:='review';
 elsif p_kind='itinerary' and c.normalized_facts->'activities' is distinct from '["hiking"]'::jsonb then v_decision:='review';
 elsif p_kind in ('itinerary','ski_tour','ferrata') and (c.geometry_summary->>'gate' is distinct from 'line_candidate' or coalesce((c.geometry_summary->>'points')::int,0)<8) then v_decision:='review';
 elsif p_kind in ('summit','pass','lake','refuge','bivouac','climbing_crag','gym') and (c.latitude is null or c.longitude is null) then v_decision:='review';
 else
  v_decision:='create_draft';v_entity:=case when p_kind='itinerary' then c.source_id else gen_random_uuid() end;
  if p_kind='climbing_route' then
   if p_crosswalk->>'parent_verified' is distinct from 'true' or p_crosswalk->>'parent_entity_id' is null then v_decision:='review';v_entity:=null;
   else
    v_parent:=(p_crosswalk->>'parent_entity_id')::uuid;
    select regexp_replace(path,'^(/falesie/[^/]+/).*$','\1') into v_parent_path from public.cima_atlas_entities where entity_id=v_parent and kind in ('climbing_crag','climbing_sector');
    if v_parent_path is null or v_parent_path !~ '^/falesie/[^/]+/$' then v_decision:='review';v_entity:=null;end if;
   end if;
  end if;
 end if;
 v_evidence:=jsonb_build_object('source_id',c.source_id,'source_item_id',p_item,'crosswalk',p_crosswalk,'kind',p_kind,'publicationAllowed',false);
 insert into cima_atlas_v2_private.import_batch_items(import_batch_id,document_kind,external_id,content_sha256,decision,canonical_entity_id,evidence)
 values(p_batch,c.document_kind,c.external_id,c.content_sha256,v_decision,v_entity,v_evidence) returning item_id into v_item;
 if v_decision in ('create_draft','link_existing') then
  perform set_config('cimabecco.import_item_id',v_item::text,true);
  if v_decision='create_draft' then
   v_prefix:=case p_kind when 'itinerary' then '/itinerari/' when 'alpine_route' then '/vie-alpinistiche/' when 'ski_tour' then '/sci-alpinismo/' when 'ferrata' then '/ferrate/' when 'summit' then '/cime/' when 'pass' then '/passi/' when 'lake' then '/laghi/' when 'refuge' then '/rifugi/' when 'bivouac' then '/bivacchi/' when 'climbing_crag' then '/falesie/' when 'gym' then '/palestre/' else v_parent_path||'vie/' end;
   v_path:=v_prefix||'c2c-'||c.external_id||'/';
   v_payload:=jsonb_build_object('id',v_atlas,'name',c.italian_title,'kind',case p_kind when 'climbing_crag' then 'site' when 'climbing_route' then 'route' else p_kind end,'facts',c.normalized_facts,'sourceUrl',c.source_url,'source','camptocamp');
   if c.latitude is not null then v_payload:=v_payload||jsonb_build_object('lat',c.latitude,'lon',c.longitude,'point',jsonb_build_object('lat',c.latitude,'lon',c.longitude));end if;
   if p_kind='itinerary' then
    -- Reuse the canonical itinerary deferred geometry contract. Activities
    -- remain source-reported; hiking-only is required by the existing pilot.
    select array_agg(value) into v_activities from jsonb_array_elements_text(coalesce(c.normalized_facts->'activities','[]')) a(value);
    if v_activities is distinct from array['hiking']::text[] then raise exception 'itinerary classification must be hiking-only';end if;
    v_payload:=v_payload||jsonb_build_object('activities',v_activities);
   end if;
   if c.geometry_summary->>'gate'='line_candidate' and c.document_kind='route' then
    v_geometry:=c.archive_metadata||jsonb_build_object('bucket','atlas-tracks-private','verified',true,'source_pointer','/geometry/geom_detail','geometry_gate','line_candidate','point_count',(c.geometry_summary->>'points')::int,'crs','EPSG:3857');
    if not exists(select 1 from storage.objects o join storage.buckets bk on bk.id=o.bucket_id where o.bucket_id='atlas-tracks-private' and not bk.public and 'supabase://'||o.bucket_id||'/'||o.name=c.archive_locator) then raise exception 'source archive missing';end if;
    insert into cima_atlas_v2_private.assets(storage_key,asset_kind,sha256,metadata)
    values(substring(c.archive_locator from length('supabase://atlas-tracks-private/')+1),'geometry',c.content_sha256,v_geometry)
    on conflict(storage_key) do nothing;
    select asset_id into v_asset from cima_atlas_v2_private.assets where storage_key=substring(c.archive_locator from length('supabase://atlas-tracks-private/')+1) and sha256=c.content_sha256 and asset_kind='geometry' and metadata->>'verified'='true' and metadata->>'geometry_gate'='line_candidate' and metadata->>'stored_sha256'=c.archive_metadata->>'stored_sha256';
    if not found then raise exception 'verified asset conflict';end if;
    v_geometry:=jsonb_build_object('/geometry',jsonb_build_object('source_id',c.source_id,'source_pointer','/geometry/geom_detail','content_sha256',c.content_sha256,'crs','EPSG:3857'));
   else v_geometry:='{}';end if;
   if p_kind='itinerary' then
    if v_asset is null then raise exception 'verified track required';end if;
    insert into cima_atlas_v2_private.itinerary_intake(source_id,track_asset_id,display_name,activities,facts,match_evidence)
    values(c.source_id,v_asset,c.italian_title,v_activities,c.normalized_facts,p_crosswalk||jsonb_build_object('status','no_strong_overlap_review','canonical_geometry_comparison','verified_no_equivalence')) on conflict(source_id) do nothing;
   end if;
   insert into public.cima_atlas_entities(entity_id,kind,atlas_id,display_name,path,publication_state) values(v_entity,p_kind,v_atlas,c.italian_title,v_path,'draft');
   insert into cima_atlas_v2_private.entity_data(entity_id,payload,external_fields,origin,origin_source_id) values(v_entity,v_payload,v_geometry,'external',c.source_id);
   insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence) values(v_entity,c.source_id,'identity',v_evidence);
   if v_asset is not null then insert into cima_atlas_v2_private.entity_assets(entity_id,asset_id,role,position) values(v_entity,v_asset,'track',0);end if;
   insert into cima_cms_private.targets(kind,atlas_id) values(p_kind,v_atlas);
   if v_parent is not null then insert into cima_atlas_v2_private.entity_relations(from_entity_id,to_entity_id,relation_type,evidence) values(v_entity,v_parent,'part_of',jsonb_build_object('publication_state','candidate','method','verified_source_parent','source_id',c.source_id));end if;
   if p_kind='itinerary' and not cima_atlas_v2_private.itinerary_track_ok(v_entity) then raise exception 'canonical track verification failed';end if;
  else
   insert into cima_atlas_v2_private.entity_source_links(entity_id,source_id,relation,evidence) values(v_entity,c.source_id,case when coalesce(cardinality(v_entities),0)=0 then 'identity' else 'describes' end,v_evidence||jsonb_build_object('publication_state','candidate')) on conflict do nothing;
  end if;
  perform set_config('cimabecco.import_item_id','',true);
 end if;
 return (select to_jsonb(i) from cima_atlas_v2_private.import_batch_items i where item_id=v_item);
end $$;
revoke all on function cima_atlas_v2_private.promote_c2c_candidate(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
