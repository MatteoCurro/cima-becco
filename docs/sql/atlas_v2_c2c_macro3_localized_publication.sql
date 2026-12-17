CREATE OR REPLACE FUNCTION cima_atlas_v2_private.localized_route_release_proof(p_entity uuid, p_sha text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
   'locale_index',(i.evidence#>>'{titleLocalization,source_locale_index}')::integer,
   'language',i.evidence#>>'{titleLocalization,original_language}',
   'prefix_sha256',encode(sha256(convert_to(case when b.mapping_version='route-catalog-macro3-localized-20261217' then btrim(i.evidence#>>'{titleLocalization,original_title_prefix}') else i.evidence#>>'{titleLocalization,original_title_prefix}' end,'UTF8')),'hex'),
   'original_sha256',encode(sha256(convert_to(case when b.mapping_version='route-catalog-macro3-localized-20261217' then btrim(i.evidence#>>'{titleLocalization,original_title}') else i.evidence#>>'{titleLocalization,original_title}' end,'UTF8')),'hex'),
   'localized_sha256',encode(sha256(convert_to(d.payload->>'name','UTF8')),'hex')
 )
 from cima_atlas_v2_private.import_batch_items i
 join cima_atlas_v2_private.import_batches b using(import_batch_id)
 join public.cima_atlas_entities e on e.entity_id=i.canonical_entity_id
 join cima_atlas_v2_private.entity_data d on d.entity_id=e.entity_id and d.origin='external'
 join cima_atlas_v2_private.source_documents s on s.source_id=d.origin_source_id and s.provider='camptocamp' and s.document_kind='route'
 join cima_atlas_v2_private.import_candidates c on c.source_id=s.source_id and c.family=e.kind
 where b.state='sealed' and (
 (b.import_batch_id='12474153-5801-4899-bbc5-1a464a5c036a' and b.mapping_version='route-localized-crosswalk-v1-20261215' and b.manifest_sha256='4d39c4132a8069b00af1d44c2bba9218f9014e074f0ecb427fed5e62ad37a2af')
 or (b.provider='camptocamp' and b.mapping_version='route-catalog-macro3-localized-20261217' and b.manifest_sha256='a74a918f024efa887ac51a3eae7bd75e75f7ebeea764460609ee77ae89e6d65f'
 and e.kind='itinerary' and s.rights_status='permitted' and (s.external_id,s.content_sha256) in (
 ('1467601','e715a0c14432303ea31f65d7a06d1ed95073ad8348c3f3e2b4589d8847e63904'),
 ('1467980','87fff52071f710659a40f4da67b55f3e509504732c95a9e977eb96773693039a'),
 ('1471518','6bdc21be334c470ec8c224c5244f3ba8f490d1555987fe42de77bd1a3510809b'),
 ('1788600','e54cb0a5ee3ef277619a397fc00b73d794afd7e44ed1ec24cb1d36418860eb8f'),
 ('1955684','8076fe183fb8e6e3e4d2f54a4f1359d4dbe7740a884d3d1fbf8f9a6c1184e805')
 )) )
 and i.decision='create_draft' and i.document_kind='route' and i.canonical_entity_id=p_entity
 and i.content_sha256=p_sha and s.content_sha256=p_sha and i.external_id=s.external_id
 and i.evidence->>'kind'=e.kind and i.evidence->>'source_id'=s.source_id::text and i.evidence->>'source_item_id'=c.item_id::text
 and i.evidence->'publicationAllowed'='false'::jsonb
 and i.evidence#>>'{crosswalk,crosswalk_manifest_sha256}'='c74910d377a34643761036a5cf3381463ee0564dabc1c5847cc36c7bcfeb94b6'
 and i.evidence#>>'{crosswalk,source_sha256}'=p_sha
 and i.evidence#>>'{crosswalk,geometry_gate}'='line_candidate'
 and i.evidence#>>'{crosswalk,crosswalk_status}' in ('no_strong_overlap_review','shared_segment_review')
 and i.evidence#>>'{crosswalk,source_peer_equivalent_count}'='0'
 and i.evidence#>>'{titleLocalization,method}'='localized_editorial_title'
 and i.evidence#>>'{titleLocalization,source_sha256}'=p_sha
 and i.evidence#>>'{titleLocalization,publication_status}'='private_review'
 and i.evidence#>>'{titleLocalization,target_language}'='it'
 and i.evidence#>>'{titleLocalization,original_language}' in ('fr','en','sl')
 and i.evidence#>>'{titleLocalization,source_locale_index}' ~ '^(0|[1-9][0-9]?)$'
 and jsonb_typeof(i.evidence#>'{titleLocalization,original_title_prefix}')='string'
 and jsonb_typeof(i.evidence#>'{titleLocalization,original_title}')='string'
 and length(btrim(i.evidence#>>'{titleLocalization,original_title}'))>0
 and length(d.payload->>'name') between 1 and 280 and btrim(d.payload->>'name')=d.payload->>'name'
 and e.display_name=d.payload->>'name' and d.payload->>'name'=i.evidence#>>'{titleLocalization,localized_title}'
 and c.italian_title is null
 and e.kind in ('ski_tour','alpine_route','itinerary') and e.atlas_id='c2c:route:'||s.external_id
 and d.payload->>'id'=e.atlas_id and d.payload->>'kind'=e.kind and d.payload->>'source'='camptocamp'
 and d.payload->'facts'=c.normalized_facts
 and s.territorial_scope in ('italy_geometry','italy_reference_point') and s.rights_status in ('review','permitted')
 and s.rights->>'id'='CC-BY-SA-3.0' and s.rights->>'url'='https://creativecommons.org/licenses/by-sa/3.0/'
 and c.geometry_summary->>'gate'='line_candidate'
 and d.external_fields#>>'{/geometry,source_id}'=s.source_id::text
 and d.external_fields#>>'{/geometry,content_sha256}'=p_sha
 and d.external_fields#>>'{/geometry,source_pointer}'='/geometry/geom_detail'
 and d.external_fields#>>'{/geometry,crs}'='EPSG:3857'
 and exists(select 1 from cima_atlas_v2_private.entity_source_links l where l.entity_id=e.entity_id and l.source_id=s.source_id and l.relation='identity')
 and (e.kind<>'itinerary' or (d.payload->'activities'='["hiking"]'::jsonb and c.normalized_facts->'activities'='["hiking"]'::jsonb and cima_atlas_v2_private.itinerary_track_ok(e.entity_id)));
$function$
;
revoke all on function cima_atlas_v2_private.localized_route_release_proof(uuid,text) from public,anon,authenticated;

